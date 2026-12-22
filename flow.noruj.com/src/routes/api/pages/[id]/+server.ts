import { error, json } from '@sveltejs/kit';
import type { RequestEvent } from '@sveltejs/kit';
import { updatePageSchema } from '#lib/schemas.js';
import { devAuthEnabled } from '#lib/server/auth.js';
import { parseBody, requireUser } from '#lib/server/http.js';
import { snapshotBeforeSave } from '#lib/server/versions.js';
import { deletePermanently, getPage, trashPage, updatePage } from '#lib/server/workspace.js';
import { SNAPSHOT_INTERVAL_MS } from '#lib/versions.js';
import type { RequestHandler } from './$types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const id = (raw: string) => (UUID.test(raw) ? raw : error(404, 'page not found'));

export const GET: RequestHandler = async (event) => json(await getPage(requireUser(event).id, id(event.params.id)));

/**
 * Minimum time between automatic version snapshots. Tests can shorten it with an `x-flow-snapshot-interval-ms`
 * request header, but ONLY in local development: it needs DEV_AUTH=1, a localhost BETTER_AUTH_URL (neither exists
 * in the production config) and a localhost request URL. Anywhere else the header is ignored.
 */
function snapshotInterval(event: RequestEvent): number {
	const raw = event.request.headers.get('x-flow-snapshot-interval-ms');
	if (raw === null || !devAuthEnabled() || event.url.hostname !== 'localhost') return SNAPSHOT_INTERVAL_MS;
	const ms = /^\d{1,9}$/.test(raw) ? Number(raw) : NaN; // digits only ("" and " " would otherwise read as 0)
	return ms <= SNAPSHOT_INTERVAL_MS ? ms : SNAPSHOT_INTERVAL_MS;
}

export const PATCH: RequestHandler = async (event) => {
	const user = requireUser(event);
	const pageId = id(event.params.id);
	const patch = await parseBody(event, updatePageSchema, 2_000_000);
	try {
		// Keep what is about to be overwritten as a version (at most one per interval). A failure here must never
		// lose the save itself.
		await snapshotBeforeSave(user.id, pageId, patch, snapshotInterval(event));
	} catch (e) {
		console.error(`[versions] snapshot failed for page ${pageId}: ${e instanceof Error ? e.message : String(e)}`);
	}
	return json(await updatePage(user.id, pageId, patch));
};

// DELETE            -> move to trash (recoverable)
// DELETE ?permanent=1 -> permanently delete (only allowed for pages already in the trash)
export const DELETE: RequestHandler = async (event) => {
	const user = requireUser(event);
	const pageId = id(event.params.id);
	if (event.url.searchParams.get('permanent') === '1') await deletePermanently(user.id, pageId);
	else await trashPage(user.id, pageId);
	return new Response(null, { status: 204 });
};
