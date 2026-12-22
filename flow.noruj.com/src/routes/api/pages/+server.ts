import { json } from '@sveltejs/kit';
import { createPageSchema } from '#lib/schemas.js';
import { parseBody, requireUser } from '#lib/server/http.js';
import { createPage, listPages, listTrash } from '#lib/server/workspace.js';
import type { RequestHandler } from './$types';

// GET /api/pages            -> sidebar tree (live pages, no content)
// GET /api/pages?trash=1    -> top-level trashed items
export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	return json(event.url.searchParams.get('trash') === '1' ? await listTrash(user.id) : await listPages(user.id));
};

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const input = await parseBody(event, createPageSchema);
	return json(await createPage(user.id, input), { status: 201 });
};
