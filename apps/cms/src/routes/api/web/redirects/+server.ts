import { json } from '@sveltejs/kit';
import { parseBody, requireUser } from '#lib/server/http.js';
import {
	createSiteRedirect,
	deleteSiteRedirect,
	listSiteRedirects,
	redirectCreateSchema,
	redirectDeleteSchema,
	redirectUpdateSchema,
	updateSiteRedirect
} from '#lib/server/site-redirects.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const redirects = await listSiteRedirects(user.id);
	return json({ redirects });
};

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const data = await parseBody(event, redirectCreateSchema, 16_000);
	const created = await createSiteRedirect(user.id, data);
	return json({ redirect: created }, { status: 201 });
};

export const PATCH: RequestHandler = async (event) => {
	const user = requireUser(event);
	const data = await parseBody(event, redirectUpdateSchema, 16_000);
	const updated = await updateSiteRedirect(user.id, data);
	return json({ redirect: updated });
};

export const DELETE: RequestHandler = async (event) => {
	const user = requireUser(event);
	const data = await parseBody(event, redirectDeleteSchema, 4_000);
	await deleteSiteRedirect(user.id, data.id);
	return json({ ok: true });
};
