import { error, json } from '@sveltejs/kit';
import { movePageSchema } from '#lib/schemas.js';
import { parseBody, requireUser } from '#lib/server/http.js';
import { movePage } from '#lib/server/workspace.js';
import type { RequestHandler } from './$types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// POST { parent_id: uuid | null, before_id?: uuid, after_id?: uuid, index?: number }
//   -> 200 the moved page. parent_id null = top level. Where: before_id / after_id (a live sibling under that parent) or
//      index (0-based among the live siblings); none = last. 400 for cycles, non-document or trashed parents, unknown
//      anchors; 409 for a trashed page; 404 for another user's page.
export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	if (!UUID.test(event.params.id)) error(404, 'page not found');
	const input = await parseBody(event, movePageSchema, 10_000);
	return json(await movePage(user.id, event.params.id, input));
};
