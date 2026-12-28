import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import type { z } from 'zod';
import { normalizeSettings, type PageSettings, type pageSettingsSchema } from '#lib/page-settings.js';
import { lockedError } from './workspace.js';

// Per-page appearance settings. EVERY query filters on user_id; a page that is not yours does not exist (404).

const db = () => env.DB;

/** The page (404 unless it is the user's) with its stored settings, in one query. */
async function load(userId: string, pageId: string): Promise<{ trashed: boolean; isSystem: boolean; settings: PageSettings }> {
	const row = await db()
		.prepare(
			`SELECT p.trashed_at AS trashed_at, p.is_system AS is_system, s.settings AS settings
			   FROM pages p LEFT JOIN page_settings s ON s.page_id = p.id AND s.user_id = p.user_id
			  WHERE p.id = ? AND p.user_id = ?`
		)
		.bind(pageId, userId)
		.first<{ trashed_at: number | null; is_system?: number; settings: string | null }>();
	if (!row) error(404, 'page not found');
	let stored: unknown = null;
	try {
		stored = row.settings === null ? null : JSON.parse(row.settings);
	} catch {
		/* unreadable JSON: defaults */
	}
	return { trashed: row.trashed_at !== null, isSystem: row.is_system === 1, settings: normalizeSettings(stored) };
}

export async function getPageSettings(userId: string, pageId: string): Promise<PageSettings> {
	return (await load(userId, pageId)).settings;
}

/**
 * Merges the given keys into the page's settings (omitted keys keep their value) and returns the complete result.
 * The merge happens inside SQLite (RFC 7396 json_patch), so two quick changes of different settings cannot overwrite
 * each other. A trashed page's settings are read-only. On a locked page the only setting that may change is the lock
 * itself (a request that also carries other keys is refused whole, 423): unlock first, then change the rest.
 * Protected system projects (e.g. Website) cannot be unlocked.
 */
export async function putPageSettings(userId: string, pageId: string, input: z.infer<typeof pageSettingsSchema>): Promise<PageSettings> {
	const cur = await load(userId, pageId);
	if (cur.trashed) error(409, 'page is in the trash');
	if (cur.isSystem && input.locked === false) error(403, 'The Website system project cannot be unlocked. Edit website pages in Studio.');
	if (cur.settings.locked && Object.keys(input).some((k) => k !== 'locked')) lockedError();
	await db()
		.prepare(
			`INSERT INTO page_settings (page_id, user_id, settings, updated_at) VALUES (?1, ?2, ?3, ?4)
			 ON CONFLICT (page_id) DO UPDATE SET settings = json_patch(page_settings.settings, excluded.settings), updated_at = excluded.updated_at
			  WHERE page_settings.user_id = excluded.user_id`
		)
		.bind(pageId, userId, JSON.stringify(input), Date.now())
		.run();
	return (await load(userId, pageId)).settings;
}
