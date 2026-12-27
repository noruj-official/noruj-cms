import { error, json } from '@sveltejs/kit';
import { duplicatePageSchema } from '#lib/schemas.js';
import { parseBody, requireUser } from '#lib/server/http.js';
import { duplicatePage } from '#lib/server/workspace.js';
import type { RequestHandler } from './$types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// POST { include_children?: boolean (default true) }  (the body may be omitted)
//   -> 201 the new top page, placed right after the original with " (copy)" on its title. Copies a document, or a
//      database with all its rows, and (by default) every live page under it. 422 when the subtree is too big
//      (> 500 pages), 409 for a trashed page, 404 for another user's page.
export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	if (!UUID.test(event.params.id)) error(404, 'page not found');
	if (Number(event.request.headers.get('content-length') ?? 0) > 10_000) error(413, 'payload too large');
	// An empty body means "all defaults"; parseBody consumes the request, so peek at a clone.
	const blank = (await event.request.clone().text()).trim() === '';
	const input = blank ? duplicatePageSchema.parse({}) : await parseBody(event, duplicatePageSchema, 10_000);
	return json(await duplicatePage(user.id, event.params.id, input), { status: 201 });
};
