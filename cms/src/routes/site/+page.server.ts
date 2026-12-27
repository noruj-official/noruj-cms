import { env } from 'cloudflare:workers';
import { listSiteRoutes } from '#lib/server/lab.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) return { routes: [] };
	try {
		const routes = await listSiteRoutes(env.DB);
		return { routes };
	} catch {
		return { routes: [] };
	}
};
