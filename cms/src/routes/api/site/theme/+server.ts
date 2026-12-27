import { json } from '@sveltejs/kit';
import { parseBody, requireUser } from '#lib/server/http.js';
import { getSiteTheme, saveSiteTheme, siteThemeSchema } from '#lib/server/site-theme.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	return json({ theme: await getSiteTheme(user.id) });
};

export const PUT: RequestHandler = async (event) => {
	const user = requireUser(event);
	const data = await parseBody(event, siteThemeSchema, 16_000);
	const theme = await saveSiteTheme(user.id, data);
	return json({ theme });
};
