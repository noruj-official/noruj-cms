import { error, json } from '@sveltejs/kit';
import { parseBody, requireUser } from '#lib/server/http.js';
import { createSitePage, createSitePageSchema, listSitePages } from '#lib/server/site-pages.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const pages = await listSitePages(user.id);
	return json({ pages });
};

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const input = await parseBody(event, createSitePageSchema, 512_000);
	const result = await createSitePage(user.id, input);
	if (!result.ok) error(result.status, result.error);
	return json({ page: result.page }, { status: 201 });
};
