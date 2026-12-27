import { env } from 'cloudflare:workers';
import { listSiteRoutes } from '#lib/server/lab.js';
import { cloneDefaultSiteContent, getSiteContent } from '#lib/server/site-content.js';
import { listSiteRedirects } from '#lib/server/site-redirects.js';
import { getYouTubeSettings } from '#lib/server/site-settings.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) {
		return {
			routes: [],
			redirects: [],
			youtube: { enabled: true, channelHandle: '', routeSlug: 'videos', hasApiKey: false },
			siteContent: cloneDefaultSiteContent()
		};
	}
	try {
		const [routes, redirects, youtube, siteContent] = await Promise.all([
			listSiteRoutes(env.DB),
			listSiteRedirects(locals.user.id),
			getYouTubeSettings(locals.user.id),
			getSiteContent(locals.user.id)
		]);
		return { routes, redirects, youtube, siteContent };
	} catch {
		return {
			routes: [],
			redirects: [],
			youtube: { enabled: true, channelHandle: '', routeSlug: 'videos', hasApiKey: false },
			siteContent: cloneDefaultSiteContent()
		};
	}
};
