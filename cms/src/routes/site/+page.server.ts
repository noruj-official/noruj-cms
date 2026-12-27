import { env } from 'cloudflare:workers';
import { listSiteRoutes } from '#lib/server/lab.js';
import { getYouTubeSettings } from '#lib/server/site-settings.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) {
		return { routes: [], youtube: { channelHandle: '', hasApiKey: false } };
	}
	try {
		const [routes, youtube] = await Promise.all([
			listSiteRoutes(env.DB),
			getYouTubeSettings(locals.user.id)
		]);
		return { routes, youtube };
	} catch {
		return { routes: [], youtube: { channelHandle: '', hasApiKey: false } };
	}
};
