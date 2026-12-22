import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { docIsBlank, previewOf } from '#lib/page-doc.js';
import type { Page, updatePageSchema } from '#lib/schemas.js';
import type { z } from 'zod';
import { MAX_VERSIONS_PER_PAGE, SNAPSHOT_INTERVAL_MS, type Version, type VersionReason, type VersionSummary } from '#lib/versions.js';
import { byteLength } from './http.js';
import { lockedCol, lockedError, MAX_DOC_BYTES, updatePage } from './workspace.js';

// Version history of document pages. EVERY query here filters on user_id (and page_id); a version of someone else's
// page is indistinguishable from one that does not exist (404). Versions are removed with their page (ON DELETE CASCADE).

const db = () => env.DB;

type DocRow = { kind: 'doc' | 'database'; title: string; content: string | null; trashed_at: number | null; locked: number };

/** The columns of DocRow for one page, with its lock flag (the settings live in a separate table). */
const DOC_ROW_SQL = `SELECT p.kind, p.title, p.content, p.trashed_at, ${lockedCol('s.settings')} AS locked
	   FROM pages p LEFT JOIN page_settings s ON s.page_id = p.id AND s.user_id = p.user_id
	  WHERE p.id = ? AND p.user_id = ?`;

const SUMMARY_COLUMNS = 'id, page_id, title, created_at, size, reason, preview';

async function loadPageRow(userId: string, pageId: string): Promise<DocRow> {
	const row = await db()
		.prepare(DOC_ROW_SQL)
		.bind(pageId, userId)
		.first<DocRow>();
	if (!row) error(404, 'page not found');
	return row;
}

/** The page, which must be a live document (the only thing versions are kept for). */
async function loadLiveDoc(userId: string, pageId: string): Promise<DocRow & { content: string }> {
	const row = await loadPageRow(userId, pageId);
	if (row.kind !== 'doc' || row.content === null) error(400, 'versions are only kept for documents');
	if (row.trashed_at !== null) error(409, 'page is in the trash');
	return row as DocRow & { content: string };
}

const newest = (userId: string, pageId: string) =>
	db()
		.prepare(`SELECT ${SUMMARY_COLUMNS}, content FROM page_versions WHERE page_id = ? AND user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1`)
		.bind(pageId, userId)
		.first<VersionSummary & { content: string }>();

const identical = (v: { title: string; content: string } | null, cur: { title: string; content: string }) =>
	v !== null && v.title === cur.title && v.content === cur.content;

/**
 * Inserts a snapshot of `state` and prunes the page to its newest MAX_VERSIONS_PER_PAGE, in one batch. With `minGapMs`
 * the insert itself is conditional ("no snapshot newer than that yet") so two concurrent saves cannot both snapshot.
 * Returns null when nothing was inserted.
 */
async function insertSnapshot(
	userId: string,
	pageId: string,
	state: { title: string; content: string },
	reason: VersionReason,
	minGapMs = 0
): Promise<VersionSummary | null> {
	const size = byteLength(state.content);
	if (size > MAX_DOC_BYTES) return null; // cannot happen for a stored document; never let a snapshot exceed the document cap
	const t = Date.now();
	const version: VersionSummary = {
		id: crypto.randomUUID(),
		page_id: pageId,
		title: state.title,
		created_at: t,
		size,
		reason,
		preview: previewOf(JSON.parse(state.content))
	};
	const [inserted] = await db().batch([
		db()
			.prepare(
				`INSERT INTO page_versions (id, user_id, page_id, title, content, created_at, size, reason, preview)
				 SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9
				  WHERE EXISTS (SELECT 1 FROM pages WHERE id = ?3 AND user_id = ?2)
				    AND NOT EXISTS (SELECT 1 FROM page_versions WHERE page_id = ?3 AND user_id = ?2 AND created_at > ?10)`
			)
			.bind(version.id, userId, pageId, version.title, state.content, t, size, reason, version.preview, minGapMs > 0 ? t - minGapMs : t + 1),
		db()
			.prepare(
				`DELETE FROM page_versions WHERE page_id = ?1 AND user_id = ?2 AND rowid NOT IN (
				   SELECT rowid FROM page_versions WHERE page_id = ?1 AND user_id = ?2 ORDER BY created_at DESC, rowid DESC LIMIT ?3)`
			)
			.bind(pageId, userId, MAX_VERSIONS_PER_PAGE)
	]);
	return (inserted?.meta.changes ?? 0) > 0 ? version : null;
}

// ---------------------------------------------------------------------------------------------------- automatic

/**
 * Called by PATCH /api/pages/:id BEFORE a save is applied. The state about to be overwritten is kept as a version when
 *  - the save changes the title or the content,
 *  - the page is a live document whose body is not blank,
 *  - the newest version is at least `intervalMs` old (so a long editing session leaves one checkpoint per interval,
 *    and the first save after a pause keeps what the page looked like when the previous session ended), and
 *  - that state differs from the newest version.
 * Never throws for "nothing to do"; callers should still not let a failure here block the save.
 */
export async function snapshotBeforeSave(
	userId: string,
	pageId: string,
	patch: { title?: string; content?: unknown },
	intervalMs: number = SNAPSHOT_INTERVAL_MS
): Promise<boolean> {
	if (patch.title === undefined && patch.content === undefined) return false;
	// Cheap exit for the common case (saves arrive every second or so): one indexed lookup.
	const last = await db()
		.prepare('SELECT created_at FROM page_versions WHERE page_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 1')
		.bind(pageId, userId)
		.first<{ created_at: number }>();
	if (last && Date.now() - last.created_at < intervalMs) return false;

	const cur = await db()
		.prepare(DOC_ROW_SQL)
		.bind(pageId, userId)
		.first<DocRow>();
	// A locked page refuses the save itself (423); it must not leave a snapshot behind either.
	if (!cur || cur.kind !== 'doc' || cur.content === null || cur.trashed_at !== null || cur.locked === 1) return false;

	const changes =
		(patch.title !== undefined && patch.title !== cur.title) || (patch.content !== undefined && JSON.stringify(patch.content) !== cur.content);
	if (!changes) return false;
	if (docIsBlank(JSON.parse(cur.content))) return false; // an empty body (a new page, only a title so far): nothing to keep

	const state = { title: cur.title, content: cur.content };
	if (identical(await newest(userId, pageId), state)) return false;
	return (await insertSnapshot(userId, pageId, state, 'auto', intervalMs)) !== null;
}

// ---------------------------------------------------------------------------------------------------- API

export async function listVersions(userId: string, pageId: string): Promise<VersionSummary[]> {
	const owned = await db().prepare('SELECT 1 AS ok FROM pages WHERE id = ? AND user_id = ?').bind(pageId, userId).first();
	if (!owned) error(404, 'page not found');
	const { results } = await db()
		.prepare(`SELECT ${SUMMARY_COLUMNS} FROM page_versions WHERE page_id = ? AND user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?`)
		.bind(pageId, userId, MAX_VERSIONS_PER_PAGE)
		.all<VersionSummary>();
	return results;
}

export async function getVersion(userId: string, pageId: string, versionId: string): Promise<Version> {
	const row = await db()
		.prepare(`SELECT ${SUMMARY_COLUMNS}, content FROM page_versions WHERE id = ? AND page_id = ? AND user_id = ?`)
		.bind(versionId, pageId, userId)
		.first<VersionSummary & { content: string }>();
	if (!row) error(404, 'version not found');
	return { ...row, content: JSON.parse(row.content) };
}

/**
 * "Save version": snapshots the current state now, whatever the interval. When the page is exactly what the newest
 * version already holds, that version is returned with `created: false` instead of storing a duplicate.
 */
export async function createManualVersion(userId: string, pageId: string): Promise<{ version: VersionSummary; created: boolean }> {
	const cur = await loadLiveDoc(userId, pageId);
	const last = await newest(userId, pageId);
	if (last && identical(last, cur)) {
		const { content: _c, ...summary } = last;
		return { version: summary, created: false };
	}
	const version = await insertSnapshot(userId, pageId, cur, 'manual');
	if (!version) error(413, 'document too large to snapshot');
	return { version, created: true };
}

/**
 * Replaces the page's title and content with a version's. The state being replaced is snapshotted first (reason
 * 'restore', skipped when it is blank or already the newest version), so a restore can itself be undone.
 */
export async function restoreVersion(userId: string, pageId: string, versionId: string): Promise<{ page: Page; snapshot: VersionSummary | null }> {
	const cur = await loadLiveDoc(userId, pageId);
	if (cur.locked === 1) lockedError(); // before anything is written (not even the safety snapshot)
	const target = await getVersion(userId, pageId, versionId);

	let snapshot: VersionSummary | null = null;
	const blank = cur.title.trim() === '' && docIsBlank(JSON.parse(cur.content));
	if (!blank && !identical(await newest(userId, pageId), cur)) snapshot = await insertSnapshot(userId, pageId, cur, 'restore');

	const page = await updatePage(userId, pageId, { title: target.title, content: target.content as z.infer<typeof updatePageSchema>['content'] });
	return { page, snapshot };
}
