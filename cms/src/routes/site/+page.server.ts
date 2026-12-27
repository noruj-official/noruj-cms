import { env } from 'cloudflare:workers';
import { listSiteRoutes } from '#lib/server/lab.js';
import { cloneDefaultSiteContent, getSiteContent } from '#lib/server/site-content.js';
import { getYouTubeSettings } from '#lib/server/site-settings.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) {
		return {
			routes: [],
			youtube: { channelHandle: '', hasApiKey: false },
			siteContent: cloneDefaultSiteContent()
		};
	}
	try {
		const [routes, youtube, siteContent] = await Promise.all([
			listSiteRoutes(env.DB),
			getYouTubeSettings(locals.user.id),
			getSiteContent(locals.user.id)
		]);
		return { routes, youtube, siteContent };
	} catch {
		return {
			routes: [],
			youtube: { channelHandle: '', hasApiKey: false },
			siteContent: cloneDefaultSiteContent()
		};
	}
};
