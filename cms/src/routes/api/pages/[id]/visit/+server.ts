import { error, json } from '@sveltejs/kit';
import { requireUser } from '#lib/server/http.js';
import { recordVisit } from '#lib/server/navigation.js';
import type { RequestHandler } from './$types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// POST (no body) -> 200 { opened_at }  the user opened this page just now (upsert: one row per user and page).
//   A page in the trash is not recorded: 200 { opened_at: null }. 404 for a page that is not the caller's.
export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	if (!UUID.test(event.params.id)) error(404, 'page not found');
	return json({ opened_at: await recordVisit(user.id, event.params.id) }, { headers: { 'Cache-Control': 'no-store' } });
};
