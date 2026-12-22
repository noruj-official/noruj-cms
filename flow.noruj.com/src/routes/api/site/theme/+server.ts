import { error, json } from '@sveltejs/kit';
import { getSiteTheme, saveSiteTheme, siteThemeSchema } from '#lib/server/site-theme.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.user) error(401, 'unauthorized');
	return json({ theme: await getSiteTheme(locals.user.id) });
};

export const PUT: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) error(401, 'unauthorized');
	let raw: unknown;
	try {
		raw = await request.json();
	} catch {
		error(400, 'Invalid JSON body.');
	}
	const parsed = siteThemeSchema.safeParse(raw);
	if (!parsed.success) {
		error(400, parsed.error.issues[0]?.message ?? 'Invalid theme settings.');
	}
	const theme = await saveSiteTheme(locals.user.id, parsed.data);
	return json({ theme });
};
