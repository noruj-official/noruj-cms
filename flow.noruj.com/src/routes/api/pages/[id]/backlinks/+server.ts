import { error, json } from '@sveltejs/kit';
import { listBacklinks } from '#lib/server/backlinks.js';
import { requireUser } from '#lib/server/http.js';
import type { RequestHandler } from './$types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// GET /api/pages/:id/backlinks -> [{ id, title, icon, kind: 'doc' }, ...]
// The live (not trashed) documents of the signed-in user that mention this page or hold it as a sub-page card, newest
// edit first, without the page itself. 404: unknown id or another user's page.
export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	if (!UUID.test(event.params.id)) error(404, 'page not found');
	return json(await listBacklinks(user.id, event.params.id));
};
