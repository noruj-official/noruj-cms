import { error, json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { siteRouteInputSchema } from '#lib/lab.js';
import { parseBody, requireUser } from '#lib/server/http.js';
import { deleteSiteRoute, listSiteRoutes, upsertSiteRoute } from '#lib/server/lab.js';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	requireUser(event);
	const routes = await listSiteRoutes(env.DB);
	return json({ routes });
};

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	if (user.email.toLowerCase() !== publicSiteOwnerEmail()) error(403, 'Only the site owner can manage routes');
	const input = await parseBody(event, siteRouteInputSchema);
	const route = await upsertSiteRoute(env.DB, input);
	return json({ route });
};

export const PATCH: RequestHandler = async (event) => {
	const user = requireUser(event);
	if (user.email.toLowerCase() !== publicSiteOwnerEmail()) error(403, 'Only the site owner can manage routes');
	const input = await parseBody(event, siteRouteInputSchema);
	if (!input.id) throw error(400, 'Route ID is required for update');
	const route = await upsertSiteRoute(env.DB, input);
	return json({ route });
};

export const DELETE: RequestHandler = async (event) => {
	const user = requireUser(event);
	if (user.email.toLowerCase() !== publicSiteOwnerEmail()) error(403, 'Only the site owner can manage routes');
	const id = event.url.searchParams.get('id');
	if (!id) throw error(400, 'Missing route id');
	await deleteSiteRoute(env.DB, id, user.id);
	return json({ ok: true });
};
