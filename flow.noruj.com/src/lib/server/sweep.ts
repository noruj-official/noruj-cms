import { collectIconImageId } from './icons.js';
import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { classifyFile, collectImageIds, imageIdOfKey, UUID_GLOB } from './sweep-scan.js';

/** An image younger than this is never deleted: it may be uploaded but not yet saved into a page. */
export const GRACE_MS = 24 * 60 * 60 * 1000;
/** At most this many images are deleted per call (the rest is reported as `remaining`; run it again). */
const MAX_DELETE_PER_RUN = 2000;
const DELETE_BATCH = 100;
const PAGES_PER_READ = 10; // documents can be 1.5 MB each
const ROWS_PER_READ = 100;
const FILES_PER_READ = 500;

type Tally = { count: number; bytes: number };
const add = (t: Tally, bytes: number) => {
	t.count++;
	t.bytes += bytes;
};

export type SweepResult = {
	dry_run: boolean;
	/** every image the user has stored */
	files: Tally;
	/** referenced by a cover, a page, a database row or a saved version */
	in_use: Tally;
	/** not referenced anywhere and older than 24 hours: what a clean-up removes */
	unused: Tally;
	/** not referenced yet, but uploaded less than 24 hours ago: kept for now */
	recent_unused: Tally;
	/** removed by this call (always 0 for a dry run) */
	deleted: Tally;
	/** unused images left for another call (deleting is capped per call) */
	remaining: number;
};

/** Number and total size of the user's stored images (cheap: one aggregate query). */
export async function storageStats(userId: string): Promise<Tally> {
	const r = await env.DB.prepare('SELECT COUNT(*) AS count, COALESCE(SUM(size), 0) AS bytes FROM files WHERE user_id = ?').bind(userId).first<Tally>();
	return { count: r?.count ?? 0, bytes: r?.bytes ?? 0 };
}

/** Which column layout the version-history table has, or null when it does not exist (yet). Anything unexpected aborts. */
async function versionsLayout(): Promise<'user' | 'page' | null> {
	const exists = await env.DB.prepare(`SELECT 1 AS present FROM sqlite_master WHERE type = 'table' AND name = 'page_versions'`).first();
	if (!exists) return null;
	const { results } = await env.DB.prepare('PRAGMA table_info(page_versions)').all<{ name: string }>();
	const names = new Set(results.map((r) => r.name));
	if (names.has('id') && names.has('content') && names.has('user_id')) return 'user';
	if (names.has('id') && names.has('content') && names.has('page_id')) return 'page';
	// Version history exists but in a shape this code does not know. Deleting without being able to look inside it could
	// destroy an image an old version still needs, so nothing is deleted.
	error(503, 'The version history has an unexpected layout, so unused images cannot be checked safely. Nothing was deleted.');
}

/**
 * Every image id the user's data refers to. Reads in pages and keeps only ids, so memory stays flat. The database skips
 * (GLOB, see UUID_GLOB) everything that has no uuid-shaped text, which is the only kind of text collectImageIds can find
 * an image in, so the answer is the same as reading everything, only much cheaper.
 */
async function referencedImages(userId: string): Promise<Set<string>> {
	const db = env.DB;
	const used = new Set<string>();

	// pages (live and trashed alike): cover, icon, document, database schema
	let after = '';
	for (;;) {
		const { results } = await db
			.prepare('SELECT id, cover_key, icon, content, schema FROM pages WHERE user_id = ?1 AND id > ?2 AND (cover_key IS NOT NULL OR icon GLOB ?4 OR content GLOB ?4 OR schema GLOB ?4) ORDER BY id LIMIT ?3')
			.bind(userId, after, PAGES_PER_READ, UUID_GLOB)
			.all<{ id: string; cover_key: string | null; icon: string | null; content: string | null; schema: string | null }>();
		for (const p of results) {
			collectIconImageId(p.icon, used); // an uploaded icon (`file:<key>`) is an image reference like a cover
			collectImageIds(p.cover_key, used);
			collectImageIds(p.content, used);
			collectImageIds(p.schema, used);
		}
		if (results.length < PAGES_PER_READ) break;
		after = results[results.length - 1]!.id;
	}

	// database rows: their own body and the cell values
	after = '';
	for (;;) {
		const { results } = await db
			.prepare('SELECT id, props, content FROM db_rows WHERE user_id = ?1 AND id > ?2 AND (props GLOB ?4 OR content GLOB ?4) ORDER BY id LIMIT ?3')
			.bind(userId, after, ROWS_PER_READ, UUID_GLOB)
			.all<{ id: string; props: string; content: string | null }>();
		for (const r of results) {
			collectImageIds(r.props, used);
			collectImageIds(r.content, used);
		}
		if (results.length < ROWS_PER_READ) break;
		after = results[results.length - 1]!.id;
	}

	// saved versions of pages (a restore brings their images back)
	const layout = await versionsLayout();
	if (layout) {
		const sql =
			layout === 'user'
				? 'SELECT id, content FROM page_versions WHERE user_id = ?1 AND id > ?2 AND content GLOB ?4 ORDER BY id LIMIT ?3'
				: 'SELECT v.id AS id, v.content AS content FROM page_versions v JOIN pages p ON p.id = v.page_id WHERE p.user_id = ?1 AND v.id > ?2 AND v.content GLOB ?4 ORDER BY v.id LIMIT ?3';
		after = '';
		for (;;) {
			const { results } = await db.prepare(sql).bind(userId, after, PAGES_PER_READ, UUID_GLOB).all<{ id: string; content: string | null }>();
			for (const v of results) collectImageIds(v.content, used);
			if (results.length < PAGES_PER_READ) break;
			after = results[results.length - 1]!.id;
		}
	}
	return used;
}

/**
 * Finds (and, unless `dryRun`, deletes) the signed-in user's images that nothing refers to. Only files older than 24 hours
 * are ever deleted; keys that do not start with `<user_id>/` are never touched. R2 is emptied before the D1 row goes, so a
 * failure in between leaves a row (harmless, retried next time) rather than an unreachable object.
 */
export async function sweepImages(userId: string, options: { dryRun: boolean; now?: number }): Promise<SweepResult> {
	const now = options.now ?? Date.now();
	const used = await referencedImages(userId);
	const result: SweepResult = {
		dry_run: options.dryRun,
		files: { count: 0, bytes: 0 },
		in_use: { count: 0, bytes: 0 },
		unused: { count: 0, bytes: 0 },
		recent_unused: { count: 0, bytes: 0 },
		deleted: { count: 0, bytes: 0 },
		remaining: 0
	};

	let pending: { key: string; size: number }[] = [];
	const flush = async () => {
		if (pending.length === 0) return;
		const batch = pending;
		pending = [];
		for (const f of batch) if (!f.key.startsWith(`${userId}/`) || imageIdOfKey(f.key) === null) error(500, 'refusing to delete an unexpected key');
		await env.FILES.delete(batch.map((f) => f.key));
		await env.DB.batch(batch.map((f) => env.DB.prepare('DELETE FROM files WHERE key = ?1 AND user_id = ?2').bind(f.key, userId)));
		for (const f of batch) add(result.deleted, f.size);
	};

	let after = '';
	for (;;) {
		const { results } = await env.DB.prepare('SELECT key, size, created_at FROM files WHERE user_id = ?1 AND key > ?2 ORDER BY key LIMIT ?3')
			.bind(userId, after, FILES_PER_READ)
			.all<{ key: string; size: number; created_at: number }>();
		for (const f of results) {
			const state = classifyFile(f, userId, used, now, GRACE_MS);
			if (state === 'foreign') continue; // cannot happen (the query is scoped by user_id); never act on it if it does
			add(result.files, f.size);
			if (state === 'in-use') add(result.in_use, f.size);
			else if (state === 'recent') add(result.recent_unused, f.size);
			else {
				add(result.unused, f.size);
				if (!options.dryRun) {
					if (result.deleted.count + pending.length < MAX_DELETE_PER_RUN) {
						pending.push({ key: f.key, size: f.size });
						if (pending.length >= DELETE_BATCH) await flush();
					} else result.remaining++;
				}
			}
		}
		if (results.length < FILES_PER_READ) break;
		after = results[results.length - 1]!.key;
	}
	await flush();
	return result;
}
