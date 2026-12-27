import { getSiteContent } from '#lib/server/site-content.js';
import { getSiteTheme } from '#lib/server/site-theme.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) {
		return { siteTheme: null, siteContent: null };
	}

	const [siteTheme, siteContent] = await Promise.all([
		getSiteTheme(locals.user.id),
		getSiteContent(locals.user.id)
	]);

	return { siteTheme, siteContent };
};
