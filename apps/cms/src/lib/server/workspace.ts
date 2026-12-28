import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import {
	createPageSchema,
	defaultDatabaseSchema,
	type DuplicatePageInput,
	type MovePageInput,
	updatePageSchema,
	type Page,
	type PageSummary
} from '#lib/schemas.js';
import { iconFileKey, MAX_ICON_BYTES } from '#lib/page-icon.js';
import { extractDocText, fold } from '#lib/search-text.js';
import { byteLength } from './http';
import { place, type Placement, type Sibling, type Slot } from './placement.js';
import { planRowCopyWithRemap, planSchemaWrite, refreshAfterSchemaWrite, type SchemaPlan } from './rows.js';

// D1 limits a row to 2,000,000 bytes (https://developers.cloudflare.com/d1/platform/limits/). Leave headroom for
// the other columns. Images never live here: they go to R2.
export const MAX_DOC_BYTES = 1_500_000;

export type PageDb = {
	id: string;
	user_id: string;
	parent_id: string | null;
	kind: 'doc' | 'project';
	title: string;
	icon: string | null;
	cover_key: string | null;
	content: string | null;
	schema: string | null;
	position: number;
	favorite: number;
	trashed_at: number | null;
	created_at: number;
	updated_at: number;
	/** 1 when the page is locked (see lockedCol). Only present on rows read through PAGE_WITH_LOCK. */
	locked?: number;
	/** 1 when the page is a protected system project (e.g. Website). */
	is_system?: number;
	system_key?: string | null;
	project_key?: string | null;
	search_title?: string;
	search_body?: string;
};

const db = () => env.DB;
const now = () => Date.now();

// ---------------------------------------------------------------------------------------------------- page lock
// A page is locked when its settings (page_settings.settings, JSON) say `"locked": true`. The lock is enforced HERE, in the
// functions every route goes through, so no route can forget it: writes to a locked page are refused with 423.

export const LOCKED_MESSAGE = 'This page is locked. Unlock it to make changes.';
const LOCKED_PARENT_MESSAGE = 'The page this would go into is locked. Unlock it to add pages to it.';
export const SYSTEM_PROJECT_DELETE_MESSAGE = 'The Website system project cannot be deleted.';

/** SQL: 1 when the settings JSON in `col` has "locked": true, else 0. A damaged settings row counts as unlocked and never throws. */
export const lockedCol = (col: string): string => `COALESCE(CASE WHEN json_valid(${col}) THEN json_extract(${col}, '$.locked') = 1 END, 0)`;

/** SQL condition: the page whose id is `idExpr` (owned by `userExpr`) is NOT locked. Repeated inside UPDATEs so a lock set a moment ago still wins. */
export const notLockedSql = (idExpr: string, userExpr: string): string =>
	`NOT EXISTS (SELECT 1 FROM page_settings ls WHERE ls.page_id = ${idExpr} AND ls.user_id = ${userExpr} AND ${lockedCol('ls.settings')} = 1)`;

/** A page row together with its lock flag (one query, no second round trip). */
const PAGE_WITH_LOCK = `SELECT p.*, ${lockedCol('s.settings')} AS locked FROM pages p LEFT JOIN page_settings s ON s.page_id = p.id AND s.user_id = p.user_id`;

/** 423 Locked. */
export function lockedError(message: string = LOCKED_MESSAGE): never {
	error(423, message);
}

const toPage = ({ user_id: _u, locked, search_title: _st, search_body: _sb, ...r }: PageDb): Page => ({
	...r,
	locked: locked === 1,
	is_system: r.is_system === 1,
	favorite: r.favorite === 1,
	content: r.content ? JSON.parse(r.content) : null,
	schema: r.schema ? JSON.parse(r.schema) : null
});

// ---------------------------------------------------------------------------------------------------- pages

export async function listPages(userId: string): Promise<PageSummary[]> {
	const { results } = await db()
		.prepare(
			`SELECT p.id, p.parent_id, p.kind, p.title, p.icon, p.position, p.favorite, p.updated_at,
			        p.is_system, p.system_key, ${lockedCol('s.settings')} AS locked
			   FROM pages p LEFT JOIN page_settings s ON s.page_id = p.id AND s.user_id = p.user_id
			  WHERE p.user_id = ? AND p.trashed_at IS NULL ORDER BY p.position, p.created_at`
		)
		.bind(userId)
		.all<Omit<PageSummary, 'favorite' | 'locked' | 'is_system'> & { favorite: number; locked: number; is_system?: number }>();
	return results.map((r) => ({ ...r, favorite: r.favorite === 1, locked: r.locked === 1, is_system: r.is_system === 1 }));
}

/** Top-level items of the trash: pages trashed directly (not merely because an ancestor was). */
export async function listTrash(userId: string): Promise<(PageSummary & { trashed_at: number })[]> {
	const { results } = await db()
		.prepare(
			`SELECT p.id, p.parent_id, p.kind, p.title, p.icon, p.position, p.favorite, p.updated_at, p.trashed_at
			   FROM pages p
			  WHERE p.user_id = ?1 AND p.trashed_at IS NOT NULL
			    AND NOT EXISTS (SELECT 1 FROM pages q WHERE q.id = p.parent_id AND q.user_id = ?1 AND q.trashed_at = p.trashed_at)
			  ORDER BY p.trashed_at DESC`
		)
		.bind(userId)
		.all<Omit<PageSummary, 'favorite'> & { favorite: number; trashed_at: number }>();
	return results.map((r) => ({ ...r, favorite: r.favorite === 1 }));
}

export async function loadPage(userId: string, id: string): Promise<PageDb> {
	const row = await db().prepare(`${PAGE_WITH_LOCK} WHERE p.id = ? AND p.user_id = ?`).bind(id, userId).first<PageDb>();
	if (!row) error(404, 'page not found');
	return row;
}

export async function getPage(userId: string, id: string): Promise<Page> {
	return toPage(await loadPage(userId, id));
}

/** The new parent of a page must be a live page (document or project) the user owns, and must not be locked. */
async function assertParent(userId: string, parentId: string): Promise<void> {
	const p = await db()
		.prepare(`SELECT p.kind, p.trashed_at, ${lockedCol('s.settings')} AS locked FROM pages p LEFT JOIN page_settings s ON s.page_id = p.id AND s.user_id = p.user_id WHERE p.id = ? AND p.user_id = ?`)
		.bind(parentId, userId)
		.first<{ kind: string; trashed_at: number | null; locked: number }>();
	if (!p) error(400, 'parent page not found');
	if (p.trashed_at !== null) error(400, 'parent page is in the trash');
	if (p.locked === 1) lockedError(LOCKED_PARENT_MESSAGE);
}

async function isDescendant(userId: string, ancestorId: string, candidateId: string): Promise<boolean> {
	const hit = await db()
		.prepare(
			`WITH RECURSIVE sub(id) AS (
			   SELECT id FROM pages WHERE id = ?1 AND user_id = ?3
			   UNION ALL
			   SELECT p.id FROM pages p JOIN sub s ON p.parent_id = s.id WHERE p.user_id = ?3
			 ) SELECT 1 AS hit FROM sub WHERE id = ?2`
		)
		.bind(ancestorId, candidateId, userId)
		.first();
	return hit !== null;
}

export async function createPage(userId: string, input: z.infer<typeof createPageSchema>): Promise<Page> {
	if (input.kind === 'doc' && !input.parent_id) {
		error(400, 'Every page must belong to a project.');
	}
	if (input.parent_id) await assertParent(userId, input.parent_id);
	if (input.icon) await assertIconFile(userId, input.icon);
	const id = crypto.randomUUID();
	const t = now();
	const parent = input.parent_id ?? null;
	const content = input.kind === 'doc' ? JSON.stringify({ type: 'doc', content: [{ type: 'paragraph' }] }) : null;
	const schema = input.kind === 'project' ? JSON.stringify(defaultDatabaseSchema()) : null;
	await db()
		.prepare(
			`INSERT INTO pages (id, user_id, parent_id, kind, title, search_title, icon, content, schema, position, created_at, updated_at)
			 VALUES (?1, ?2, ?3, ?4, ?5, ?10, ?6, ?7, ?8,
			   (SELECT COALESCE(MAX(position), 0) + 1 FROM pages WHERE user_id = ?2 AND parent_id IS ?3), ?9, ?9)`
		)
		.bind(id, userId, parent, input.kind, input.title ?? '', input.icon ?? null, content, schema, t, fold(input.title ?? ''))
		.run();
	return getPage(userId, id);
}

export async function updatePage(userId: string, id: string, patch: z.infer<typeof updatePageSchema>): Promise<Page> {
	const cur = await loadPage(userId, id);
	if (cur.trashed_at !== null) error(409, 'page is in the trash');
	if (cur.is_system === 1 && Object.entries(patch).some(([k, v]) => k !== 'favorite' && v !== undefined)) {
		error(403, 'The Website system project cannot be modified.');
	}
	// A locked page can still be (un)favorited; everything else about it is frozen until it is unlocked.
	if (cur.locked === 1 && Object.entries(patch).some(([k, v]) => k !== 'favorite' && v !== undefined)) lockedError();

	const sets: string[] = [];
	const vals: unknown[] = [];
	const set = (col: string, v: unknown) => {
		sets.push(`${col} = ?`);
		vals.push(v);
	};

	if (patch.title !== undefined) {
		set('title', patch.title);
		set('search_title', fold(patch.title));
	}
	if (patch.icon !== undefined) {
		if (patch.icon !== null) await assertIconFile(userId, patch.icon);
		set('icon', patch.icon);
	}
	if (patch.favorite !== undefined) set('favorite', patch.favorite ? 1 : 0);
	if (patch.position !== undefined) set('position', patch.position);
	if (patch.cover_key !== undefined) {
		if (patch.cover_key !== null) await assertOwnsFile(userId, patch.cover_key);
		set('cover_key', patch.cover_key);
	}
	if (patch.content !== undefined) {
		if (cur.kind !== 'doc') error(400, 'only documents have content');
		const json = JSON.stringify(patch.content);
		if (byteLength(json) > MAX_DOC_BYTES) error(413, 'document too large');
		set('content', json);
		set('search_body', fold(extractDocText(patch.content)));
	}
	let schemaPlan: SchemaPlan | null = null;
	if (patch.schema !== undefined) {
		if (cur.kind !== 'project') error(400, 'only projects have a schema');
		// The rules a schema cannot check itself (title kept, relation targets, values of removed properties) live in rows.ts.
		schemaPlan = await planSchemaWrite(userId, id, cur.schema, patch.schema);
		set('schema', JSON.stringify(patch.schema));
	}
	if (patch.parent_id !== undefined) {
		if (patch.parent_id !== null) {
			if (patch.parent_id === id || (await isDescendant(userId, id, patch.parent_id))) error(400, 'cannot move a page into itself');
			await assertParent(userId, patch.parent_id);
		}
		set('parent_id', patch.parent_id);
	}

	if (sets.length === 0) return toPage(cur);
	set('updated_at', now());
	const update = db()
		.prepare(`UPDATE pages SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`)
		.bind(...vals, id, userId);
	// Removing a property removes its values from every row IN THE SAME BATCH (all or nothing).
	if (schemaPlan && schemaPlan.statements.length > 0) await db().batch([update, ...schemaPlan.statements]);
	else await update.run();
	if (schemaPlan && patch.schema) await refreshAfterSchemaWrite(userId, id, patch.schema, schemaPlan);
	return getPage(userId, id);
}

export async function trashPage(userId: string, id: string): Promise<void> {
	const cur = await loadPage(userId, id);
	if (cur.trashed_at !== null) return;
	if (cur.is_system === 1) error(403, SYSTEM_PROJECT_DELETE_MESSAGE);
	try {
		const sysHit = await db()
			.prepare(
				`WITH RECURSIVE sub(id, is_system) AS (
				   SELECT id, is_system FROM pages WHERE id = ?1 AND user_id = ?2
				   UNION ALL
				   SELECT p.id, p.is_system FROM pages p JOIN sub s ON p.parent_id = s.id WHERE p.user_id = ?2
				 ) SELECT 1 AS hit FROM sub WHERE is_system = 1 LIMIT 1`
			)
			.bind(id, userId)
			.first<{ hit: number }>();
		if (sysHit?.hit === 1) error(403, SYSTEM_PROJECT_DELETE_MESSAGE);
	} catch (err) {
		const msg = err instanceof Error ? err.message : '';
		if (!/no such column/i.test(msg)) throw err;
	}
	if (cur.locked === 1) lockedError();
	const t = now();
	await db()
		.prepare(
			`WITH RECURSIVE sub(id) AS (
			   SELECT id FROM pages WHERE id = ?1 AND user_id = ?2
			   UNION ALL
			   SELECT p.id FROM pages p JOIN sub s ON p.parent_id = s.id WHERE p.user_id = ?2
			 ) UPDATE pages SET trashed_at = ?3, updated_at = ?3 WHERE user_id = ?2 AND trashed_at IS NULL AND id IN (SELECT id FROM sub)`
		)
		.bind(id, userId, t)
		.run();
}

export async function restorePage(userId: string, id: string): Promise<Page> {
	const cur = await loadPage(userId, id);
	if (cur.trashed_at === null) return toPage(cur);
	// Restore everything trashed by the same action (same timestamp); detach if the parent is still trashed.
	const parentTrashed =
		cur.parent_id !== null &&
		(await db().prepare('SELECT 1 AS t FROM pages WHERE id = ? AND user_id = ? AND trashed_at IS NOT NULL').bind(cur.parent_id, userId).first()) !== null;
	await db().batch([
		db()
			.prepare(
				`WITH RECURSIVE sub(id) AS (
				   SELECT id FROM pages WHERE id = ?1 AND user_id = ?2
				   UNION ALL
				   SELECT p.id FROM pages p JOIN sub s ON p.parent_id = s.id WHERE p.user_id = ?2
				 ) UPDATE pages SET trashed_at = NULL, updated_at = ?4 WHERE user_id = ?2 AND trashed_at = ?3 AND id IN (SELECT id FROM sub)`
			)
			.bind(id, userId, cur.trashed_at, now()),
		...(parentTrashed ? [db().prepare('UPDATE pages SET parent_id = NULL WHERE id = ? AND user_id = ?').bind(id, userId)] : [])
	]);
	return getPage(userId, id);
}

/** Permanently deletes a trashed page and everything under it (rows cascade). */
export async function deletePermanently(userId: string, id: string): Promise<void> {
	const cur = await loadPage(userId, id);
	if (cur.is_system === 1) error(403, SYSTEM_PROJECT_DELETE_MESSAGE);
	if (cur.locked === 1) lockedError();
	if (cur.trashed_at === null) error(409, 'move the page to the trash first');
	await db().prepare(`DELETE FROM pages WHERE id = ? AND user_id = ? AND is_system = 0 AND ${notLockedSql('pages.id', 'pages.user_id')}`).bind(id, userId).run();
}

export async function emptyTrash(userId: string): Promise<number> {
	const r = await db().prepare('DELETE FROM pages WHERE user_id = ? AND trashed_at IS NOT NULL AND is_system = 0').bind(userId).run();
	return r.meta.changes ?? 0;
}

// ---------------------------------------------------------------------------------------------------- tree: move & duplicate

/** All children (live and trashed) of `parentId` in display order, without `exclude`; `live` = the ones not in the trash. */
async function siblingsOf(userId: string, parentId: string | null, exclude: string | null): Promise<{ all: Sibling[]; live: Set<string> }> {
	const { results } = await db()
		.prepare('SELECT id, position, trashed_at FROM pages WHERE user_id = ? AND parent_id IS ? ORDER BY position, created_at')
		.bind(userId, parentId)
		.all<{ id: string; position: number; trashed_at: number | null }>();
	const kept = results.filter((r) => r.id !== exclude);
	return { all: kept.map(({ id, position }) => ({ id, position })), live: new Set(kept.filter((r) => r.trashed_at === null).map((r) => r.id)) };
}

/** UPDATEs that rewrite sibling positions in one statement per 500 pages (set-based: one statement, not one per page). */
function renumberStatements(userId: string, parentId: string | null, renumber: Placement['renumber']): D1PreparedStatement[] {
	const out: D1PreparedStatement[] = [];
	for (let i = 0; i < renumber.length; i += 500) {
		const pairs = renumber.slice(i, i + 500).map((s) => [s.id, s.position]);
		out.push(
			db()
				.prepare(
					`WITH ord(id, pos) AS (SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?1))
					 UPDATE pages SET position = (SELECT pos FROM ord WHERE ord.id = pages.id)
					  WHERE user_id = ?2 AND parent_id IS ?3 AND id IN (SELECT id FROM ord)`
				)
				.bind(JSON.stringify(pairs), userId, parentId)
		);
	}
	return out;
}

/**
 * Moves a page under `parent_id` (null = top level) at the requested place among its new siblings, and renumbers the
 * siblings only if the gaps have run out. The checks are repeated inside the UPDATE itself (the new parent must still
 * be a live document, and must not lie inside the moved page), so a concurrent change cannot slip a cycle in.
 * Organising pages is not editing them: `updated_at` (which drives "recently edited") is left alone.
 */
export async function movePage(userId: string, id: string, input: MovePageInput): Promise<Page> {
	const cur = await loadPage(userId, id);
	if (cur.trashed_at !== null) error(409, 'page is in the trash');
	if (cur.is_system === 1) error(403, 'The Website system project cannot be moved.');
	if (cur.locked === 1) lockedError();
	const parentId = input.parent_id;
	if (parentId !== null) {
		if (parentId === id || (await isDescendant(userId, id, parentId))) error(400, 'cannot move a page into itself');
		await assertParent(userId, parentId);
	}

	const slot: Slot =
		input.before_id !== undefined
			? { before: input.before_id }
			: input.after_id !== undefined
				? { after: input.after_id }
				: input.index !== undefined
					? { index: input.index }
					: { end: true };
	const siblings = await siblingsOf(userId, parentId, id);
	const placement = place(siblings.all, siblings.live, slot);
	if (!placement) error(400, 'before_id / after_id must be another page under the new parent');

	const results = await db().batch([
		...renumberStatements(userId, parentId, placement.renumber),
		db()
			.prepare(
				`UPDATE pages SET parent_id = ?3, position = ?4
				  WHERE id = ?1 AND user_id = ?2 AND trashed_at IS NULL AND ${notLockedSql('?1', '?2')}
				    AND (?3 IS NULL OR (EXISTS (SELECT 1 FROM pages t WHERE t.id = ?3 AND t.user_id = ?2 AND t.kind = 'doc' AND t.trashed_at IS NULL) AND ${notLockedSql('?3', '?2')}))
				    AND (?3 IS NULL OR ?3 NOT IN (
				      WITH RECURSIVE sub(id) AS (
				        SELECT id FROM pages WHERE id = ?1 AND user_id = ?2
				        UNION ALL
				        SELECT p.id FROM pages p JOIN sub s ON p.parent_id = s.id WHERE p.user_id = ?2
				      ) SELECT id FROM sub))`
			)
			.bind(id, userId, parentId, placement.position)
	]);
	if ((results[results.length - 1]?.meta.changes ?? 0) !== 1) error(409, 'the page changed while it was being moved; try again');
	return getPage(userId, id);
}

// One duplicate copies at most this much (a copy is a single D1 transaction).
export const MAX_DUPLICATE_PAGES = 500;
const MAX_DUPLICATE_ROWS = 20_000;
const MAX_DUPLICATE_BYTES = 64_000_000;
const COPY_SUFFIX = ' (copy)';

/** "Title (copy)", never longer than a title may be. */
export function copyTitle(title: string): string {
	let base = (title === '' ? 'Untitled' : title).slice(0, 300 - COPY_SUFFIX.length);
	if (/[\uD800-\uDBFF]$/.test(base)) base = base.slice(0, -1); // do not cut an emoji in half
	return base + COPY_SUFFIX;
}

const PAGE_COLUMNS = 'id, user_id, parent_id, kind, title, search_title, icon, cover_key, content, schema, search_body, position, favorite, trashed_at, created_at, updated_at';
// [old id, new id, new parent id] triples as JSON -> a joinable table of the pages being copied.
const MAPPING = `(SELECT json_extract(value, '$[0]') AS old_id, json_extract(value, '$[1]') AS new_id, json_extract(value, '$[2]') AS new_parent FROM json_each(?1))`;
// A random version-4 UUID, the same shape as crypto.randomUUID() (row ids are validated as UUIDs by the API).
const SQL_UUID = `lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))`;

/**
 * Copies a document or database (and, by default, everything under it) as one atomic batch, placed right after the
 * original. Everything is copied inside SQLite with INSERT ... SELECT, so no document is parsed or held in memory, the
 * search columns (`search_title`, `search_body`, `db_rows.search_text`) come along, and a failure leaves no partial
 * copy. The copy gets fresh ids, "(copy)" on the title (descendants keep theirs), is not a favorite, and shares the
 * original's cover image (the same R2 object). Database rows are copied with fresh ids (icon, cover and body included);
 * property and option ids inside the schema stay as they are, and relations between copied databases (or inside one) are
 * pointed at the copies.
 */
export async function duplicatePage(userId: string, id: string, input: DuplicatePageInput): Promise<Page> {
	const src = await loadPage(userId, id);
	if (src.trashed_at !== null) error(409, 'page is in the trash');
	if (src.is_system === 1) error(403, 'The Website system project cannot be duplicated.');
	// Copying a locked page is fine (the copy is not locked), but the copy lands next to the original: a new sub-page of its parent.
	if (src.parent_id !== null) await assertParent(userId, src.parent_id);

	const { results: tree } = await db()
		.prepare(
			`WITH RECURSIVE sub(id, parent_id, kind) AS (
			   SELECT id, parent_id, kind FROM pages WHERE id = ?1 AND user_id = ?2 AND trashed_at IS NULL
			   UNION ALL
			   SELECT p.id, p.parent_id, p.kind FROM pages p JOIN sub s ON p.parent_id = s.id
			    WHERE p.user_id = ?2 AND p.trashed_at IS NULL AND ?3 = 1
			 ) SELECT id, parent_id, kind FROM sub LIMIT ?4`
		)
		.bind(id, userId, input.include_children ? 1 : 0, MAX_DUPLICATE_PAGES + 1)
		.all<{ id: string; parent_id: string | null; kind: 'doc' | 'project' }>();
	if (tree.length === 0) error(409, 'page is in the trash');
	if (tree.length > MAX_DUPLICATE_PAGES) {
		error(422, `too many pages to copy at once (more than ${MAX_DUPLICATE_PAGES}); duplicate it without its sub-pages instead`);
	}

	const ids = JSON.stringify(tree.map((p) => p.id));
	const [pageStats, rowStats] = await db().batch<{ n: number; bytes: number }>([
		db()
			.prepare(
				`SELECT COUNT(*) AS n, COALESCE(SUM(COALESCE(length(CAST(content AS BLOB)), 0) + COALESCE(length(CAST(schema AS BLOB)), 0)), 0) AS bytes
				   FROM pages WHERE user_id = ?1 AND id IN (SELECT value FROM json_each(?2))`
			)
			.bind(userId, ids),
		db()
			.prepare(
				`SELECT COUNT(*) AS n, COALESCE(SUM(length(CAST(props AS BLOB)) + COALESCE(length(CAST(content AS BLOB)), 0)), 0) AS bytes
				   FROM db_rows WHERE user_id = ?1 AND page_id IN (SELECT value FROM json_each(?2))`
			)
			.bind(userId, ids)
	]);
	const rowCount = rowStats?.results[0]?.n ?? 0;
	const bytes = (pageStats?.results[0]?.bytes ?? 0) + (rowStats?.results[0]?.bytes ?? 0);
	if (rowCount > MAX_DUPLICATE_ROWS || bytes > MAX_DUPLICATE_BYTES) error(422, 'too much data to copy at once; duplicate it in smaller parts');

	// Fresh ids for the whole subtree; the root lands right after the original among its siblings.
	const newId = new Map(tree.map((p) => [p.id, crypto.randomUUID()]));
	const rootId = newId.get(id)!;
	const siblings = await siblingsOf(userId, src.parent_id, null);
	const placement = place(siblings.all, siblings.live, { after: id });
	if (!placement) error(409, 'the page changed while it was being copied; try again');
	const title = copyTitle(src.title);
	const t = now();

	const descendants = tree.filter((p) => p.id !== id).map((p) => [p.id, newId.get(p.id)!, newId.get(p.parent_id!) ?? null]);
	const mapAll = JSON.stringify(tree.map((p) => [p.id, newId.get(p.id)!, null]));
	// Rows are copied inside SQLite with fresh ids. Only when a copied database has a relation to a copied database (itself
	// included) are the new row ids chosen here instead, so the relation values can be pointed at the copies (rows.ts).
	const rowCopy = tree.some((p) => p.kind === 'project') ? await planRowCopyWithRemap(userId, tree, newId) : null;

	await db().batch([
		...renumberStatements(userId, src.parent_id, placement.renumber),
		db()
			.prepare(
				`INSERT INTO pages (${PAGE_COLUMNS})
				 SELECT ?1, user_id, parent_id, kind, ?3, ?4, icon, cover_key, content, schema, search_body, ?5, 0, NULL, ?6, ?6
				   FROM pages WHERE id = ?2 AND user_id = ?7 AND trashed_at IS NULL`
			)
			.bind(rootId, id, title, fold(title), placement.position, t, userId),
		...(descendants.length
			? [
					db()
						.prepare(
							`INSERT INTO pages (${PAGE_COLUMNS})
							 SELECT m.new_id, p.user_id, m.new_parent, p.kind, p.title, p.search_title, p.icon, p.cover_key, p.content, p.schema, p.search_body, p.position, 0, NULL, ?3, ?3
							   FROM pages p JOIN ${MAPPING} m ON m.old_id = p.id
							  WHERE p.user_id = ?2 AND p.trashed_at IS NULL`
						)
						.bind(JSON.stringify(descendants), userId, t)
				]
			: []),
		...(tree.some((p) => p.kind === 'project')
			? (rowCopy ?? [
					db()
						.prepare(
							`INSERT INTO db_rows (id, user_id, page_id, props, content, position, created_at, updated_at, search_text, icon, cover)
							 SELECT ${SQL_UUID}, r.user_id, m.new_id, r.props, r.content, r.position, r.created_at, r.updated_at, r.search_text, r.icon, r.cover
							   FROM db_rows r JOIN ${MAPPING} m ON m.old_id = r.page_id
							  WHERE r.user_id = ?2`
						)
						.bind(mapAll, userId)
				])
			: [])
	]);

	// Appearance settings (page_settings) travel with the copy, except the lock: a copy is always unlocked. Best effort:
	// never fail a finished copy because of them.
	try {
		await db()
			.prepare(
				`INSERT INTO page_settings (page_id, user_id, settings, updated_at)
				 SELECT m.new_id, s.user_id, CASE WHEN json_valid(s.settings) THEN json_remove(s.settings, '$.locked') ELSE '{}' END, ?3
				   FROM page_settings s JOIN ${MAPPING} m ON m.old_id = s.page_id WHERE s.user_id = ?2`
			)
			.bind(mapAll, userId, t)
			.run();
	} catch {
		/* table missing or settings unreadable: the copy simply has default appearance */
	}

	return getPage(userId, rootId);
}

// ---------------------------------------------------------------------------------------------------- rows
// The row logic (list / get / create / update / delete, duplicate, bulk, search text) lives in ./rows.ts.
/**
 * @deprecated Kept so existing callers keep working: the rows of a database WITH their bodies. New code: `listRows` (light,
 * no bodies) or `listRowsFull` from './rows.js'.
 */
export { listRowsFull as listRows } from './rows.js';

// ---------------------------------------------------------------------------------------------------- files

export async function assertOwnsFile(userId: string, key: string): Promise<void> {
	const f = await db().prepare('SELECT 1 AS ok FROM files WHERE key = ? AND user_id = ?').bind(key, userId).first();
	if (!f) error(400, 'unknown file');
}

/**
 * An icon that is an uploaded image (`file:<key>`) must be the user's own file (same rule as a cover), an image, and at
 * most MAX_ICON_BYTES (2 MB, judged by the size recorded when it was uploaded). Emoji need no check; the shape of the
 * string itself was validated by iconSchema.
 */
export async function assertIconFile(userId: string, icon: string): Promise<void> {
	const key = iconFileKey(icon);
	if (key === null) return;
	const f = await db().prepare('SELECT content_type, size FROM files WHERE key = ? AND user_id = ?').bind(key, userId).first<{ content_type: string; size: number }>();
	if (!f) error(400, 'unknown file');
	if (!f.content_type.startsWith('image/')) error(400, 'an icon must be an image');
	if (f.size > MAX_ICON_BYTES) error(413, 'the icon image is too large (max 2 MB)');
}
