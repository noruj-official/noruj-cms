import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { LIMITS, type Property, type RowFull, type RowSummary } from '#lib/db/types.js';
import { iconFileKey } from '#lib/page-icon.js';
import { COVER_PRESETS } from '#lib/page-settings.js';
import type { BulkRowsInput, CreateRowInput, DatabaseSchema, UpdateRowInput } from '#lib/schemas.js';
import { extractDocText, MAX_ROW_BODY_CHARS, rowIndexText } from '#lib/search-text.js';
import { byteLength } from './http.js';
import { place, type Placement, type Sibling, type Slot } from './placement.js';
import { allocateIssueKey } from './projects.js';
import { checkProps, isBlankDoc, remapProperties, remapRowProps, withoutNulls, type CheckedProps } from './rows-pure.js';
import { WEB_PROJECT_SYSTEM_KEY } from './web-project.js';
import { assertIconFile, assertOwnsFile, lockedCol, lockedError, MAX_DOC_BYTES, notLockedSql } from './workspace.js';

// All the row logic of a database: list / get / create / update / delete, duplicate, bulk edits, the search index of the
// rows, and the row-side effects of a schema write. Every query filters on user_id; a row of another user is a 404.
//
// Writes check, in this order: the database exists and is not in the trash (409), is not locked (423), then the input
// (400 with the property's name in the message / 413 for sizes). The statements that change data repeat the "not trashed,
// not locked" test themselves, so a lock set a moment ago still wins.

const db = () => env.DB;
const now = () => Date.now();

/** A new row's values may take this much JSON (the request body is limited separately). */
export const MAX_CREATE_PROPS_BYTES = 200_000;
/** The stored values of one row never exceed this (a D1 row is 2 MB: values + a 1.5 MB body + the search text must fit). */
export const MAX_ROW_PROPS_BYTES = 250_000;
/** Bodies bigger than this are not read back for (re)indexing many rows at once (it bounds memory); the row index then holds no body text. */
const MAX_INDEXED_BODY_BYTES = 400_000;

type RowDb = {
	id: string;
	page_id: string;
	props: string;
	content: string | null;
	position: number;
	created_at: number;
	updated_at: number;
	icon: string | null;
	cover: string | null;
	issue_key: string | null;
	sprint_id: string | null;
};
type SummaryDb = Omit<RowDb, 'content'> & { has_content: number };

const SUMMARY_COLUMNS = 'id, page_id, props, position, created_at, updated_at, icon, cover, issue_key, sprint_id, (content IS NOT NULL) AS has_content';
const FULL_COLUMNS = 'id, page_id, props, content, position, created_at, updated_at, icon, cover, issue_key, sprint_id';

const toSummary = (r: SummaryDb): RowSummary => ({
	id: r.id,
	page_id: r.page_id,
	props: JSON.parse(r.props),
	position: r.position,
	created_at: r.created_at,
	updated_at: r.updated_at,
	icon: r.icon,
	cover: r.cover,
	has_content: r.has_content === 1,
	issue_key: r.issue_key ?? null,
	sprint_id: r.sprint_id ?? null
});
const toFull = (r: RowDb, doc: unknown = r.content ? JSON.parse(r.content) : null): RowFull => ({
	...toSummary({ ...r, has_content: r.content === null ? 0 : 1 }),
	content: doc
});

// -------------------------------------------------------------------------------------------------------- loading
type DbHead = { id: string; kind: 'doc' | 'project'; trashed_at: number | null; schema: string | null; locked: number; system_key: string | null };

const WEB_MIRROR_READONLY_MESSAGE = 'Website pages are read-only here. Edit or delete them in Studio (/web/builder).';

function assertNotWebMirror(systemKey: string | null | undefined): void {
	if (systemKey === WEB_PROJECT_SYSTEM_KEY) {
		error(403, WEB_MIRROR_READONLY_MESSAGE);
	}
}

/** The properties of a stored schema ([] when it is missing or damaged: a row write then refuses every property). */
export function propertiesOf(schemaJson: string | null): Property[] {
	try {
		const parsed = JSON.parse(schemaJson ?? '{}') as { properties?: unknown };
		return Array.isArray(parsed.properties) ? (parsed.properties as Property[]) : [];
	} catch {
		return [];
	}
}

/** A database page of the user, live (404 / 400 not a project / 409 trashed). The schema is only read when asked for. */
async function loadDatabase(userId: string, pageId: string, withSchema: boolean): Promise<{ page: DbHead; properties: Property[] }> {
	const page = await db()
		.prepare(
			`SELECT p.id, p.kind, p.trashed_at, p.system_key, ${withSchema ? 'p.schema' : 'NULL'} AS schema, ${lockedCol('s.settings')} AS locked
			   FROM pages p LEFT JOIN page_settings s ON s.page_id = p.id AND s.user_id = p.user_id
			  WHERE p.id = ? AND p.user_id = ?`
		)
		.bind(pageId, userId)
		.first<DbHead>();
	if (!page) error(404, 'page not found');
	if (page.kind !== 'project') error(400, 'not a project');
	if (page.trashed_at !== null) error(409, 'database is in the trash');
	return { page, properties: withSchema ? propertiesOf(page.schema) : [] };
}

type RowHead = { id: string; page_id: string; schema: string | null; page_trashed: number | null; page_locked: number; system_key: string | null };

/** The row's database state (schema, trashed, locked, system_key) without the row's data. 404 when the row is not the user's. */
async function loadRowHead(userId: string, id: string, withSchema: boolean): Promise<RowHead> {
	const head = await db()
		.prepare(
			`SELECT r.id, r.page_id, p.system_key, ${withSchema ? 'p.schema' : 'NULL'} AS schema, p.trashed_at AS page_trashed, ${lockedCol('s.settings')} AS page_locked
			   FROM db_rows r JOIN pages p ON p.id = r.page_id AND p.user_id = ?2 LEFT JOIN page_settings s ON s.page_id = p.id AND s.user_id = p.user_id
			  WHERE r.id = ?1 AND r.user_id = ?2`
		)
		.bind(id, userId)
		.first<RowHead>();
	if (!head) error(404, 'row not found');
	return head;
}

function assertWritable(h: { trashed: number | null; locked: number }): void {
	if (h.trashed !== null) error(409, 'database is in the trash');
	if (h.locked === 1) lockedError();
}

// ----------------------------------------------------------------------------------------------------------- reads
/** The rows of a database, light: no bodies (`has_content` says whether there is one). Position order, at most 5,000. */
export async function listRows(userId: string, pageId: string): Promise<RowSummary[]> {
	await loadDatabase(userId, pageId, false);
	const { results } = await db()
		.prepare(`SELECT ${SUMMARY_COLUMNS} FROM db_rows WHERE page_id = ? AND user_id = ? ORDER BY position, created_at LIMIT ?`)
		.bind(pageId, userId, LIMITS.rows)
		.all<SummaryDb>();
	return results.map(toSummary);
}

/**
 * Every row WITH its body: for export, backup, templates and copies (internal; the API never returns bodies in a list).
 * The page is checked like `listRows` (404 / 409 trashed).
 */
export async function listRowsFull(userId: string, pageId: string): Promise<RowFull[]> {
	await loadDatabase(userId, pageId, false);
	const { results } = await db()
		.prepare(`SELECT ${FULL_COLUMNS} FROM db_rows WHERE page_id = ? AND user_id = ? ORDER BY position, created_at LIMIT ?`)
		.bind(pageId, userId, LIMITS.rows)
		.all<RowDb>();
	return results.map((r) => toFull(r));
}

export async function getRow(userId: string, id: string): Promise<RowFull> {
	const r = await db()
		.prepare(
			`SELECT r.id, r.page_id, r.props, r.content, r.position, r.created_at, r.updated_at, r.icon, r.cover, r.issue_key, r.sprint_id, p.trashed_at AS page_trashed
			   FROM db_rows r JOIN pages p ON p.id = r.page_id AND p.user_id = ?2 WHERE r.id = ?1 AND r.user_id = ?2`
		)
		.bind(id, userId)
		.first<RowDb & { page_trashed: number | null }>();
	if (!r) error(404, 'row not found');
	if (r.page_trashed !== null) error(409, 'database is in the trash');
	const { page_trashed: _t, ...row } = r;
	return toFull(row);
}

// ------------------------------------------------------------------------------------------------------ checking
/** Relation targets and uploaded files must belong to the user: ONE round trip for both. */
async function assertReferences(userId: string, checked: CheckedProps): Promise<void> {
	const rowIds = [...new Set(checked.relations.flatMap((r) => r.ids))];
	const fileKeys = [...new Set(checked.media.flatMap((m) => m.keys))];
	if (rowIds.length === 0 && fileKeys.length === 0) return;
	const statements: D1PreparedStatement[] = [];
	if (rowIds.length > 0) {
		statements.push(db().prepare('SELECT id, page_id FROM db_rows WHERE user_id = ?1 AND id IN (SELECT value FROM json_each(?2))').bind(userId, JSON.stringify(rowIds)));
	}
	if (fileKeys.length > 0) {
		statements.push(
			db()
				.prepare(`SELECT key FROM files WHERE user_id = ?1 AND substr(content_type, 1, 6) = 'image/' AND key IN (SELECT value FROM json_each(?2))`)
				.bind(userId, JSON.stringify(fileKeys))
		);
	}
	const results = await db().batch<{ id?: string; page_id?: string; key?: string }>(statements);
	let at = 0;
	if (rowIds.length > 0) {
		const pageOf = new Map((results[at++]?.results ?? []).map((r) => [r.id, r.page_id]));
		for (const { property, ids } of checked.relations) {
			const target = property.config?.databaseId;
			if (!target) error(400, `"${property.name}" has no target database`);
			for (const rid of ids) if (pageOf.get(rid) !== target) error(400, `"${property.name}" refers to a row that is not in its target database`);
		}
	}
	if (fileKeys.length > 0) {
		const owned = new Set((results[at]?.results ?? []).map((r) => r.key));
		for (const { property, keys } of checked.media) for (const k of keys) if (!owned.has(k)) error(400, `"${property.name}" refers to an image that is not yours`);
	}
}

async function assertCover(userId: string, cover: string): Promise<void> {
	if ((COVER_PRESETS as readonly string[]).includes(cover)) return;
	const key = iconFileKey(cover);
	if (key === null) error(400, 'unknown cover');
	await assertOwnsFile(userId, key);
}

/** The icon / cover of a write: '' and null both mean "none"; undefined = not part of the write. Files must be the user's own. */
async function resolveLook(userId: string, input: { icon?: string | null; cover?: string | null }): Promise<{ icon?: string | null; cover?: string | null }> {
	const out: { icon?: string | null; cover?: string | null } = {};
	if (input.icon !== undefined) {
		out.icon = input.icon === null || input.icon === '' ? null : input.icon;
		if (out.icon !== null) await assertIconFile(userId, out.icon);
	}
	if (input.cover !== undefined) {
		out.cover = input.cover === null || input.cover === '' ? null : input.cover;
		if (out.cover !== null) await assertCover(userId, out.cover);
	}
	return out;
}

/** A body for storage: blank = none (NULL); over the cap = 413. `text` is its plain text for the search index. */
function prepareBody(content: unknown | null): { json: string | null; text: string } {
	if (content === null || isBlankDoc(content)) return { json: null, text: '' };
	const json = JSON.stringify(content);
	if (byteLength(json) > MAX_DOC_BYTES) error(413, 'row content too large');
	return { json, text: extractDocText(content, MAX_ROW_BODY_CHARS) };
}

// ----------------------------------------------------------------------------------------------------- placement
/** Where a row goes among the rows of its database: `slot` = before/after another row. 400 when that row is not one of them. */
async function placeRow(userId: string, pageId: string, slot: Slot, exclude: string | null): Promise<Placement> {
	const { results } = await db()
		.prepare('SELECT id, position FROM db_rows WHERE page_id = ? AND user_id = ? ORDER BY position, created_at')
		.bind(pageId, userId)
		.all<Sibling>();
	const siblings = results.filter((r) => r.id !== exclude);
	const placement = place(siblings, new Set(siblings.map((s) => s.id)), slot);
	if (!placement) error(400, 'before_id / after_id must be another row of this database');
	return placement;
}

/** UPDATEs that rewrite row positions (set-based, one statement per 500 rows), only needed when the gaps have run out. */
function renumberStatements(userId: string, pageId: string, renumber: Placement['renumber']): D1PreparedStatement[] {
	const out: D1PreparedStatement[] = [];
	for (let i = 0; i < renumber.length; i += 500) {
		const pairs = renumber.slice(i, i + 500).map((s) => [s.id, s.position]);
		out.push(
			db()
				.prepare(
					`WITH ord(id, pos) AS (SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?1))
					 UPDATE db_rows SET position = (SELECT pos FROM ord WHERE ord.id = db_rows.id)
					  WHERE user_id = ?2 AND page_id = ?3 AND id IN (SELECT id FROM ord)`
				)
				.bind(JSON.stringify(pairs), userId, pageId)
		);
	}
	return out;
}

const slotOf = (input: { before_id?: string; after_id?: string }): Slot | null =>
	input.before_id !== undefined ? { before: input.before_id } : input.after_id !== undefined ? { after: input.after_id } : null;

/** The page must still be a live, unlocked database of the user (repeated inside every write statement). */
const writableSql = (pageExpr: string, userExpr: string): string =>
	`EXISTS (SELECT 1 FROM pages wp WHERE wp.id = ${pageExpr} AND wp.user_id = ${userExpr} AND wp.kind = 'project' AND wp.trashed_at IS NULL) AND ${notLockedSql(pageExpr, userExpr)}`;

// ------------------------------------------------------------------------------------------------------- create
export type CreatedRow = { row: RowFull; created: boolean };

async function assertProjectSprint(userId: string, pageId: string, sprintId?: string | null) {
	if (sprintId == null) return;
	const sprint = await db().prepare('SELECT id FROM sprints WHERE id = ? AND page_id = ? AND user_id = ?')
		.bind(sprintId, pageId, userId).first<{ id: string }>();
	if (!sprint) error(400, 'sprint not found in this project');
}

/**
 * Creates a row. With `id` the call is idempotent: the same id in the same database returns the existing row (`created:
 * false`), the id of a row anywhere else is a 409. `before_id` / `after_id` place the row; the default is the end. The
 * 5,000-row limit is checked INSIDE the insert, so concurrent creates cannot overshoot it.
 */
export async function createRow(userId: string, pageId: string, input: CreateRowInput): Promise<CreatedRow> {
	const { page, properties } = await loadDatabase(userId, pageId, true);
	assertNotWebMirror(page.system_key);
	if (page.locked === 1) lockedError();

	if (input.id !== undefined) {
		const existing = await db().prepare('SELECT page_id, user_id FROM db_rows WHERE id = ?').bind(input.id).first<{ page_id: string; user_id: string }>();
		if (existing) {
			if (existing.user_id === userId && existing.page_id === pageId) return { row: await getRow(userId, input.id), created: false };
			error(409, 'a row with this id already exists');
		}
	}

	await assertProjectSprint(userId, pageId, input.sprint_id);
	const checked = checkProps(properties, input.props ?? {});
	if (!checked.ok) error(400, checked.message);
	const props = withoutNulls(checked.value.props);
	const propsJson = JSON.stringify(props);
	if (byteLength(propsJson) > MAX_CREATE_PROPS_BYTES) error(413, 'the row values are too large');
	const body = input.content === undefined ? { json: null, text: '' } : prepareBody(input.content);
	const look = await resolveLook(userId, input);
	await assertReferences(userId, checked.value);

	const slot = slotOf(input);
	const placement = slot ? await placeRow(userId, pageId, slot, null) : null;

	const id = input.id ?? crypto.randomUUID();
	const t = now();
	const issueKey = await allocateIssueKey(db(), userId, pageId);
	const results = await db().batch([
		...(placement ? renumberStatements(userId, pageId, placement.renumber) : []),
		db()
			.prepare(
				`INSERT INTO db_rows (id, user_id, page_id, props, content, search_text, icon, cover, issue_key, position, created_at, updated_at, sprint_id)
				 SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9,
				        COALESCE(?10, (SELECT COALESCE(MAX(position), 0) + 1 FROM db_rows WHERE page_id = ?3 AND user_id = ?2)), ?11, ?11, ?13
				  WHERE (SELECT COUNT(*) FROM db_rows WHERE page_id = ?3 AND user_id = ?2) < ?12
				    AND NOT EXISTS (SELECT 1 FROM db_rows WHERE id = ?1)
				    AND ${writableSql('?3', '?2')}`
			)
			.bind(id, userId, pageId, propsJson, body.json, rowIndexText(properties, props, body.text), look.icon ?? null, look.cover ?? null, issueKey, placement?.position ?? null, t, LIMITS.rows, input.sprint_id ?? null)
	]);
	if ((results[results.length - 1]?.meta.changes ?? 0) !== 1) return explainRefusedInsert(userId, pageId, input.id);
	return { row: await getRow(userId, id), created: true };
}

/** The insert changed nothing: say why (the database changed state, the id was taken in a race, or the row limit). */
async function explainRefusedInsert(userId: string, pageId: string, id: string | undefined): Promise<CreatedRow> {
	const { page } = await loadDatabase(userId, pageId, false); // 404 / 409
	if (page.locked === 1) lockedError();
	if (id !== undefined) {
		const existing = await db().prepare('SELECT page_id, user_id FROM db_rows WHERE id = ?').bind(id).first<{ page_id: string; user_id: string }>();
		if (existing) {
			if (existing.user_id === userId && existing.page_id === pageId) return { row: await getRow(userId, id), created: false };
			error(409, 'a row with this id already exists');
		}
	}
	error(409, 'row limit reached');
}

// ------------------------------------------------------------------------------------------------------- update
/**
 * Edits a row. `props` merges cell by cell (inside SQLite, so two quick edits of different cells never overwrite each
 * other; null clears a cell, lists are replaced whole). Editing values, body, icon or cover bumps `updated_at` (the row's
 * "last edited time"); a position-only change does not.
 */
export async function updateRow(userId: string, id: string, patch: UpdateRowInput): Promise<RowFull> {
	const reindexes = patch.props !== undefined || patch.content !== undefined;
	const head = await loadRowHead(userId, id, reindexes);
	assertNotWebMirror(head.system_key);
	assertWritable({ trashed: head.page_trashed, locked: head.page_locked });

	const sets: string[] = [];
	const vals: unknown[] = [];
	let guard = '';
	const guardVals: unknown[] = [];
	let touches = false;
	const properties = propertiesOf(head.schema);

	if (patch.props !== undefined) {
		const checked = checkProps(properties, patch.props);
		if (!checked.ok) error(400, checked.message);
		const json = JSON.stringify(checked.value.props);
		if (byteLength(json) > MAX_CREATE_PROPS_BYTES) error(413, 'the row values are too large');
		await assertReferences(userId, checked.value);
		sets.push('props = json_patch(props, ?)');
		vals.push(json);
		guard = ' AND length(CAST(json_patch(props, ?) AS BLOB)) <= ?';
		guardVals.push(json, MAX_ROW_PROPS_BYTES);
		touches = true;
	}
	if (patch.content !== undefined) {
		sets.push('content = ?');
		vals.push(patch.content === null ? null : prepareBody(patch.content).json);
		touches = true;
	}
	const look = await resolveLook(userId, patch);
	if (look.icon !== undefined) {
		sets.push('icon = ?');
		vals.push(look.icon);
		touches = true;
	}
	if (look.cover !== undefined) {
		sets.push('cover = ?');
		vals.push(look.cover);
		touches = true;
	}
	if (patch.position !== undefined) {
		sets.push('position = ?');
		vals.push(patch.position);
	}
	if (patch.sprint_id !== undefined) {
		await assertProjectSprint(userId, head.page_id, patch.sprint_id);
		sets.push('sprint_id = ?');
		vals.push(patch.sprint_id);
		touches = true;
	}
	if (sets.length === 0) return getRow(userId, id);
	if (touches) {
		sets.push('updated_at = ?');
		vals.push(now());
	}

	const { results } = await db()
		.prepare(`UPDATE db_rows SET ${sets.join(', ')} WHERE id = ? AND user_id = ? AND ${writableSql('db_rows.page_id', 'db_rows.user_id')}${guard} RETURNING ${FULL_COLUMNS}`)
		.bind(...vals, id, userId, ...guardVals)
		.all<RowDb>();
	const row = results[0];
	if (!row) {
		// nothing matched: the row went away, the database was trashed or locked meanwhile, or the values would not fit
		const again = await loadRowHead(userId, id, false);
		assertWritable({ trashed: again.page_trashed, locked: again.page_locked });
		error(413, 'the row values are too large');
	}

	const doc = row.content ? JSON.parse(row.content) : null;
	if (reindexes) {
		// Refresh the search text from the merged values. The guard makes this a no-op if another edit landed in between:
		// that edit then refreshes the text from the newest values, so the last writer always wins.
		const text = rowIndexText(properties, JSON.parse(row.props), doc ? extractDocText(doc, MAX_ROW_BODY_CHARS) : '');
		await db().prepare('UPDATE db_rows SET search_text = ? WHERE id = ? AND user_id = ? AND props = ? AND updated_at = ?').bind(text, id, userId, row.props, row.updated_at).run();
	}
	return toFull(row, doc);
}

// ------------------------------------------------------------------------------------------------------- delete
/** Deletes a row; with `wantRow` the deleted row is returned whole (what the client needs to undo the delete). */
export async function deleteRow(userId: string, id: string, wantRow = false): Promise<RowFull | null> {
	const head = await loadRowHead(userId, id, false);
	assertNotWebMirror(head.system_key);
	assertWritable({ trashed: head.page_trashed, locked: head.page_locked });
	const row = wantRow ? await getRow(userId, id) : null;
	const r = await db()
		.prepare(`DELETE FROM db_rows WHERE id = ? AND user_id = ? AND ${notLockedSql('db_rows.page_id', 'db_rows.user_id')}`)
		.bind(id, userId)
		.run();
	if ((r.meta.changes ?? 0) !== 1) {
		const again = await loadRowHead(userId, id, false); // 404 when it is already gone
		assertNotWebMirror(again.system_key);
		assertWritable({ trashed: again.page_trashed, locked: again.page_locked });
		error(409, 'the row changed while it was being deleted; try again');
	}
	return row;
}

// ---------------------------------------------------------------------------------------------------- duplicate
/** Copies a row (values, body, icon, cover; relation and media values as they are) to the place right after it. */
export async function duplicateRow(userId: string, id: string): Promise<RowFull> {
	const head = await loadRowHead(userId, id, false);
	assertNotWebMirror(head.system_key);
	assertWritable({ trashed: head.page_trashed, locked: head.page_locked });
	const placement = await placeRow(userId, head.page_id, { after: id }, null);
	const copyId = crypto.randomUUID();
	const results = await db().batch([
		...renumberStatements(userId, head.page_id, placement.renumber),
		db()
			.prepare(
				`INSERT INTO db_rows (id, user_id, page_id, props, content, search_text, icon, cover, position, created_at, updated_at)
				 SELECT ?1, user_id, page_id, props, content, search_text, icon, cover, ?2, ?3, ?3
				   FROM db_rows
				  WHERE id = ?4 AND user_id = ?5
				    AND (SELECT COUNT(*) FROM db_rows WHERE page_id = ?6 AND user_id = ?5) < ?7
				    AND ${writableSql('?6', '?5')}`
			)
			.bind(copyId, placement.position, now(), id, userId, head.page_id, LIMITS.rows)
	]);
	if ((results[results.length - 1]?.meta.changes ?? 0) !== 1) {
		const again = await loadRowHead(userId, id, false);
		assertWritable({ trashed: again.page_trashed, locked: again.page_locked });
		error(409, 'row limit reached');
	}
	return getRow(userId, copyId);
}

// -------------------------------------------------------------------------------------------------------- bulk
/**
 * Deletes and/or edits up to 200 rows of one database in ONE transaction: every edit is checked first (nothing is applied
 * when one is invalid, a row is missing, or the database is trashed / locked), and the statements run as one D1 batch led by a
 * guard that aborts the whole batch if the database or a row changed in the meantime.
 */
export async function bulkRows(userId: string, pageId: string, input: BulkRowsInput): Promise<{ deleted: number; updated: RowSummary[] }> {
	const { page, properties } = await loadDatabase(userId, pageId, true);
	assertNotWebMirror(page.system_key);
	if (page.locked === 1) lockedError();
	const toDelete = [...new Set(input.delete ?? [])];
	const edits = input.update ?? [];
	const editIds = edits.map((e) => e.id);
	if (new Set(editIds).size !== editIds.length) error(400, 'update lists the same row twice');
	if (editIds.some((rid) => toDelete.includes(rid))) error(400, 'a row cannot be both deleted and updated');
	if (toDelete.length === 0 && edits.length === 0) return { deleted: 0, updated: [] };

	// every update is valid and every row it names is in this database
	const checks = edits.map((e) => {
		const checked = checkProps(properties, e.props);
		if (!checked.ok) error(400, checked.message);
		const json = JSON.stringify(checked.value.props);
		if (byteLength(json) > MAX_CREATE_PROPS_BYTES) error(413, 'the row values are too large');
		return { id: e.id, json, checked: checked.value };
	});
	await assertReferences(userId, {
		props: {},
		relations: checks.flatMap((c) => c.checked.relations),
		media: checks.flatMap((c) => c.checked.media)
	});
	if (editIds.length > 0) {
		const { results } = await db()
			.prepare('SELECT id FROM db_rows WHERE page_id = ?1 AND user_id = ?2 AND id IN (SELECT value FROM json_each(?3))')
			.bind(pageId, userId, JSON.stringify(editIds))
			.all<{ id: string }>();
		const found = new Set(results.map((r) => r.id));
		const missing = editIds.find((rid) => !found.has(rid));
		if (missing) error(404, `row not found: ${missing}`);
	}

	const t = now();
	const statements: D1PreparedStatement[] = [
		// aborts the batch ("malformed JSON") when the database was trashed / locked or an edited row vanished since the checks above
		db()
			.prepare(
				`SELECT CASE WHEN ${writableSql('?1', '?2')}
				        AND (SELECT COUNT(*) FROM db_rows WHERE page_id = ?1 AND user_id = ?2 AND id IN (SELECT value FROM json_each(?3))) = ?4
				        THEN 1 ELSE json_extract('not json', '$') END AS ok`
			)
			.bind(pageId, userId, JSON.stringify(editIds), editIds.length),
		...checks.map((c) =>
			db()
				.prepare('UPDATE db_rows SET props = json_patch(props, ?1), updated_at = ?2 WHERE id = ?3 AND user_id = ?4 AND page_id = ?5')
				.bind(c.json, t, c.id, userId, pageId)
		),
		// aborts the batch ("integer overflow") when an edited row would now hold more values than a row may
		db()
			.prepare(
				`SELECT CASE WHEN (SELECT COUNT(*) FROM db_rows WHERE page_id = ?1 AND user_id = ?2 AND id IN (SELECT value FROM json_each(?3))
				                      AND length(CAST(props AS BLOB)) <= ?4) = ?5
				        THEN 1 ELSE abs(-9223372036854775808) END AS ok`
			)
			.bind(pageId, userId, JSON.stringify(editIds), MAX_ROW_PROPS_BYTES, editIds.length)
	];
	if (toDelete.length > 0) {
		statements.push(db().prepare('DELETE FROM db_rows WHERE page_id = ?1 AND user_id = ?2 AND id IN (SELECT value FROM json_each(?3))').bind(pageId, userId, JSON.stringify(toDelete)));
	}
	let results: D1Result[];
	try {
		results = await db().batch(statements);
	} catch (e) {
		const message = e instanceof Error ? e.message : '';
		if (/integer overflow/i.test(message)) error(413, 'one of the rows would hold more values than a row may; nothing was changed');
		if (/malformed JSON/i.test(message)) error(409, 'the database changed while the edit was being applied; nothing was changed. Try again.');
		throw e;
	}
	const deleted = toDelete.length > 0 ? (results[results.length - 1]?.meta.changes ?? 0) : 0;

	const updated: RowSummary[] = [];
	if (editIds.length > 0) {
		await reindexRowIds(userId, pageId, properties, editIds);
		const { results: rows } = await db()
			.prepare(`SELECT ${SUMMARY_COLUMNS} FROM db_rows WHERE page_id = ?1 AND user_id = ?2 AND id IN (SELECT value FROM json_each(?3))`)
			.bind(pageId, userId, JSON.stringify(editIds))
			.all<SummaryDb>();
		const byId = new Map(rows.map((r) => [r.id, toSummary(r)]));
		for (const rid of editIds) {
			const row = byId.get(rid);
			if (row) updated.push(row);
		}
	}
	return { deleted, updated };
}

// ------------------------------------------------------------------------------------------------ search index
type IndexRow = { id: string; props: string; content: string | null; updated_at: number };
const INDEX_CHUNK = 50;

/** Statements that rewrite `search_text` of the given rows (guarded: a row edited since it was read is left to that edit). */
function indexStatements(userId: string, properties: Property[], rows: IndexRow[]): D1PreparedStatement[] {
	return rows.map((r) => {
		let text = '';
		try {
			const body = r.content ? extractDocText(JSON.parse(r.content), MAX_ROW_BODY_CHARS) : '';
			text = rowIndexText(properties, JSON.parse(r.props), body);
		} catch {
			/* a damaged row is indexed as empty rather than failing the whole batch */
		}
		return db().prepare('UPDATE db_rows SET search_text = ? WHERE id = ? AND user_id = ? AND updated_at = ?').bind(text, r.id, userId, r.updated_at);
	});
}

/** Rebuilds the search text of some rows of one database, a chunk at a time (bodies over 400 KB are indexed without their text). */
async function reindexRowIds(userId: string, pageId: string, properties: Property[], ids: string[]): Promise<void> {
	for (let i = 0; i < ids.length; i += INDEX_CHUNK) {
		const { results } = await db()
			.prepare(
				`SELECT id, props, CASE WHEN length(content) <= ${MAX_INDEXED_BODY_BYTES} THEN content END AS content, updated_at
				   FROM db_rows WHERE user_id = ?1 AND page_id = ?2 AND id IN (SELECT value FROM json_each(?3))`
			)
			.bind(userId, pageId, JSON.stringify(ids.slice(i, i + INDEX_CHUNK)))
			.all<IndexRow>();
		if (results.length > 0) await db().batch(indexStatements(userId, properties, results));
	}
}

/**
 * Rebuilds `search_text` for the user's rows (new rows hold option names, checklist text and body text; older rows do not).
 * Idempotent and user-scoped. Processes at most `limit` rows per call, ordered by id; `next` is the cursor for the next call
 * (null = done).
 */
export async function reindexRows(userId: string, cursor: string | null, limit = 1000): Promise<{ reindexed: number; next: string | null }> {
	const propertiesByPage = new Map<string, Property[]>();
	let after = cursor ?? '';
	let done = 0;
	while (done < limit) {
		const want = Math.min(INDEX_CHUNK, limit - done);
		const { results } = await db()
			.prepare(
				`SELECT id, page_id, props, CASE WHEN length(content) <= ${MAX_INDEXED_BODY_BYTES} THEN content END AS content, updated_at
				   FROM db_rows WHERE user_id = ?1 AND id > ?2 ORDER BY id LIMIT ?3`
			)
			.bind(userId, after, want)
			.all<IndexRow & { page_id: string }>();
		if (results.length === 0) return { reindexed: done, next: null };
		const missing = [...new Set(results.map((r) => r.page_id))].filter((p) => !propertiesByPage.has(p));
		if (missing.length > 0) {
			const { results: pages } = await db()
				.prepare('SELECT id, schema FROM pages WHERE user_id = ?1 AND id IN (SELECT value FROM json_each(?2))')
				.bind(userId, JSON.stringify(missing))
				.all<{ id: string; schema: string | null }>();
			for (const p of pages) propertiesByPage.set(p.id, propertiesOf(p.schema));
		}
		const statements: D1PreparedStatement[] = [];
		for (const r of results) statements.push(...indexStatements(userId, propertiesByPage.get(r.page_id) ?? [], [r]));
		await db().batch(statements);
		done += results.length;
		after = results[results.length - 1]!.id;
		if (results.length < want) return { reindexed: done, next: null };
	}
	return { reindexed: done, next: after };
}

// ------------------------------------------------------------------------------------------------- schema write
export type SchemaPlan = {
	/** Statements to run in the same batch as the page update: they remove the values of deleted (or re-targeted) properties from every row. */
	statements: D1PreparedStatement[];
	/** Rows whose search text must be rebuilt afterwards (they hold a value of a property that was removed, retyped or whose options changed). */
	affectedRows: string[];
};

const quote = (id: string) => `$."${id}"`; // property ids are [a-zA-Z0-9_-]{1,40}: safe inside a JSON path

/**
 * Server-side rules of a schema write that the schema itself cannot know: the title property is never replaced, retyped or
 * removed; a relation (new, or pointed at another database) must target one of the user's live databases (this one counts);
 * and the values of every property that was removed (or whose relation now targets another database) leave every row, in
 * the same batch as the schema. Property type changes on other properties are allowed (values of the wrong shape are
 * tolerated on read; the client converts them through the bulk endpoint afterwards).
 */
export async function planSchemaWrite(userId: string, pageId: string, currentJson: string | null, next: DatabaseSchema): Promise<SchemaPlan> {
	const current = propertiesOf(currentJson);
	const before = new Map(current.map((p) => [p.id, p]));
	const after = new Map(next.properties.map((p) => [p.id, p]));

	const oldTitle = current.find((p) => p.type === 'title');
	if (oldTitle && after.get(oldTitle.id)?.type !== 'title') {
		// With no rows nothing is orphaned (this is how templates and imports replace a fresh database's schema).
		const rows = await db().prepare('SELECT COUNT(*) AS n FROM db_rows WHERE user_id = ? AND page_id = ?').bind(userId, pageId).first<{ n: number }>();
		if ((rows?.n ?? 0) > 0) error(400, 'the title property cannot be removed, retyped or replaced while the database has rows');
	}

	const targets = new Set<string>();
	for (const p of next.properties) {
		if (p.type !== 'relation') continue;
		const old = before.get(p.id);
		const changed = !old || old.type !== 'relation' || old.config?.databaseId !== p.config?.databaseId;
		if (changed && p.config?.databaseId && p.config.databaseId !== pageId) targets.add(p.config.databaseId);
	}
	if (targets.size > 0) {
		const { results } = await db()
			.prepare(`SELECT id FROM pages WHERE user_id = ?1 AND kind = 'project' AND trashed_at IS NULL AND id IN (SELECT value FROM json_each(?2))`)
			.bind(userId, JSON.stringify([...targets]))
			.all<{ id: string }>();
		const found = new Set(results.map((r) => r.id));
		for (const p of next.properties) {
			const t = p.type === 'relation' ? p.config?.databaseId : undefined;
			if (t && targets.has(t) && !found.has(t)) error(400, `"${p.name}" must point at one of your databases (not in the trash)`);
		}
	}

	const strip: string[] = []; // values to delete from every row
	const reindex: string[] = []; // values whose text in the search index changes
	for (const old of current) {
		const now_ = after.get(old.id);
		if (!now_) {
			strip.push(old.id);
			reindex.push(old.id);
			continue;
		}
		if (old.type === 'relation' && now_.type === 'relation' && old.config?.databaseId !== now_.config?.databaseId) strip.push(old.id);
		const optionsOf = (p: Property) => JSON.stringify((p.options ?? []).map((o) => [o.id, o.name]));
		if (old.type !== now_.type || ((now_.type === 'select' || now_.type === 'multi_select') && optionsOf(old) !== optionsOf(now_))) reindex.push(old.id);
	}

	const statements: D1PreparedStatement[] = [];
	for (let i = 0; i < strip.length; i += 20) {
		const paths = strip.slice(i, i + 20).map(quote);
		statements.push(db().prepare(`UPDATE db_rows SET props = json_remove(props, ${paths.map(() => '?').join(', ')}) WHERE user_id = ? AND page_id = ?`).bind(...paths, userId, pageId));
	}

	let affectedRows: string[] = [];
	if (reindex.length > 0) {
		const { results } = await db()
			.prepare(
				`SELECT id FROM db_rows WHERE user_id = ?1 AND page_id = ?2
				    AND EXISTS (SELECT 1 FROM json_each(?3) k WHERE json_type(db_rows.props, '$."' || k.value || '"') IS NOT NULL) LIMIT ?4`
			)
			.bind(userId, pageId, JSON.stringify(reindex), LIMITS.rows)
			.all<{ id: string }>();
		affectedRows = results.map((r) => r.id);
	}
	return { statements, affectedRows };
}

/** After a schema write: rebuilds the search text of the rows the change touched. Best effort (the reindex route repairs the rest). */
export async function refreshAfterSchemaWrite(userId: string, pageId: string, next: DatabaseSchema, plan: SchemaPlan): Promise<void> {
	if (plan.affectedRows.length === 0) return;
	try {
		await reindexRowIds(userId, pageId, next.properties as Property[], plan.affectedRows);
	} catch (e) {
		console.error(`[rows] could not refresh the search text of database ${pageId}: ${e instanceof Error ? e.message : String(e)}`);
	}
}

// ------------------------------------------------------------------------------------------------ copying a database
/**
 * Duplicating pages copies the rows of every database in `tree` inside SQLite (see duplicatePage). That is all that is needed
 * unless a copied database holds a RELATION to a database that is copied too (itself included): then the copies must point at
 * the copies, not at the originals. For that case this returns the statements that copy the rows with ids chosen here, then
 * rewrite the relation cells (and the relation properties of the copied schemas) to the new ids. `null` = no remapping needed.
 * Relations to databases that are NOT part of the copy keep pointing at the original rows. Everything is user-scoped.
 */
export async function planRowCopyWithRemap(userId: string, tree: { id: string; kind: string }[], newId: ReadonlyMap<string, string>): Promise<D1PreparedStatement[] | null> {
	const databaseIds = tree.filter((p) => p.kind === 'project').map((p) => p.id);
	if (databaseIds.length === 0) return null;
	const idsJson = JSON.stringify(databaseIds);
	const databaseMap = new Map(databaseIds.map((id) => [id, newId.get(id)!]));

	const { results: candidates } = await db()
		.prepare(`SELECT id, schema FROM pages WHERE user_id = ?1 AND id IN (SELECT value FROM json_each(?2)) AND instr(schema, '"type":"relation"') > 0`)
		.bind(userId, idsJson)
		.all<{ id: string; schema: string }>();
	const relational = candidates
		.map((p) => ({ id: p.id, schema: p.schema, properties: propertiesOf(p.schema) }))
		.filter((p) => p.properties.some((pr) => pr.type === 'relation' && pr.config?.databaseId !== undefined && databaseMap.has(pr.config.databaseId)));
	if (relational.length === 0) return null;

	const { results: rows } = await db()
		.prepare('SELECT id, page_id FROM db_rows WHERE user_id = ?1 AND page_id IN (SELECT value FROM json_each(?2))')
		.bind(userId, idsJson)
		.all<{ id: string; page_id: string }>();
	const rowMap = new Map(rows.map((r) => [r.id, crypto.randomUUID()]));

	const statements: D1PreparedStatement[] = [];
	for (let i = 0; i < rows.length; i += 3000) {
		const triples = rows.slice(i, i + 3000).map((r) => [r.id, rowMap.get(r.id)!, newId.get(r.page_id)!]);
		statements.push(
			db()
				.prepare(
					`INSERT INTO db_rows (id, user_id, page_id, props, content, position, created_at, updated_at, search_text, icon, cover)
					 SELECT m.new_id, r.user_id, m.new_page, r.props, r.content, r.position, r.created_at, r.updated_at, r.search_text, r.icon, r.cover
					   FROM db_rows r
					   JOIN (SELECT json_extract(value, '$[0]') AS old_id, json_extract(value, '$[1]') AS new_id, json_extract(value, '$[2]') AS new_page FROM json_each(?1)) m ON m.old_id = r.id
					  WHERE r.user_id = ?2`
				)
				.bind(JSON.stringify(triples), userId)
		);
	}

	// the relation cells of the copies: [new row id, { propertyId: [new ids] }]
	const patches: [string, Record<string, string[]>][] = [];
	for (const page of relational) {
		const bySubset = new Map<string, Record<string, unknown>>();
		for (const pr of page.properties) {
			if (pr.type !== 'relation' || pr.config?.databaseId === undefined || !databaseMap.has(pr.config.databaseId)) continue;
			if (!/^[a-zA-Z0-9_-]+$/.test(pr.id)) continue;
			const { results } = await db()
				.prepare(`SELECT id, json_extract(props, '$."${pr.id}"') AS v FROM db_rows WHERE user_id = ?1 AND page_id = ?2 AND json_type(props, '$."${pr.id}"') = 'array'`)
				.bind(userId, page.id)
				.all<{ id: string; v: string }>();
			for (const r of results) {
				try {
					(bySubset.get(r.id) ?? bySubset.set(r.id, {}).get(r.id)!)[pr.id] = JSON.parse(r.v);
				} catch {
					/* a damaged cell is copied as it is */
				}
			}
		}
		for (const [rowId, subset] of bySubset) {
			const patch = remapRowProps(page.properties, subset, databaseMap, rowMap);
			if (patch && rowMap.has(rowId)) patches.push([rowMap.get(rowId)!, patch]);
		}
	}
	for (let i = 0; i < patches.length; i += 1000) {
		statements.push(
			db()
				.prepare(
					`WITH p(id, patch) AS (SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?1))
					 UPDATE db_rows SET props = json_patch(props, (SELECT patch FROM p WHERE p.id = db_rows.id))
					  WHERE user_id = ?2 AND id IN (SELECT id FROM p)`
				)
				.bind(JSON.stringify(patches.slice(i, i + 1000)), userId)
		);
	}

	// the copied schemas: a relation to a copied database now targets the copy
	for (const page of relational) {
		let schema: { properties: Property[] };
		try {
			schema = JSON.parse(page.schema);
		} catch {
			continue;
		}
		const { properties, changed } = remapProperties(page.properties, databaseMap);
		if (changed) statements.push(db().prepare('UPDATE pages SET schema = ?1 WHERE id = ?2 AND user_id = ?3').bind(JSON.stringify({ ...schema, properties }), newId.get(page.id)!, userId));
	}
	return statements;
}
