import { error, json } from '@sveltejs/kit';
import { parseBody, requireUser } from '#lib/server/http.js';
import {
	deleteSitePage,
	getSitePageById,
	updateSitePage,
	updateSitePageSchema
} from '#lib/server/site-pages.js';
import type { RequestHandler } from './$types';

const SITE_PAGE_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const PRIVATE_HEADERS = { 'cache-control': 'private, no-store' } as const;

function assertValidSitePageId(id: string | undefined): string {
	if (!id || !SITE_PAGE_ID_RE.test(id)) error(404, 'Page not found.');
	return id;
}

export const GET: RequestHandler = async (event) => {
	event.setHeaders(PRIVATE_HEADERS);
	const user = requireUser(event);
	const id = assertValidSitePageId(event.params.id);
	const page = await getSitePageById(user.id, id);
	if (!page) error(404, 'Page not found.');
	return json({ page }, { headers: PRIVATE_HEADERS });
};

export const PATCH: RequestHandler = async (event) => {
	event.setHeaders(PRIVATE_HEADERS);
	const user = requireUser(event);
	const id = assertValidSitePageId(event.params.id);
	const input = await parseBody(event, updateSitePageSchema, 512_000);
	const result = await updateSitePage(user.id, id, input);
	if (!result.ok) error(result.status, result.error);
	return json({ page: result.page }, { headers: PRIVATE_HEADERS });
};

export const DELETE: RequestHandler = async (event) => {
	event.setHeaders(PRIVATE_HEADERS);
	const user = requireUser(event);
	const id = assertValidSitePageId(event.params.id);
	const result = await deleteSitePage(user.id, id);
	if (!result.ok) error(result.status, result.error);
	return json({ ok: true }, { headers: PRIVATE_HEADERS });
};
