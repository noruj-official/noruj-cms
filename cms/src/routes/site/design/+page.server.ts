import { getSiteTheme } from '#lib/server/site-theme.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const siteTheme = locals.user ? await getSiteTheme(locals.user.id) : null;
	return { siteTheme };
};
