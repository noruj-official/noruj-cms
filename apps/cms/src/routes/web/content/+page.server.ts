import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { listLabCategories, listLabEntries, listSiteRoutes } from '#lib/server/lab.js';
import type { PageServerLoad } from './$types';

// Auth is enforced by hooks.server.ts (anonymous requests never get here).
export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) error(401, 'unauthorized');
	if (locals.user.email.toLowerCase() !== publicSiteOwnerEmail()) error(403, 'Only the site owner can manage Studio posts');
	const [entries, categories, routes] = await Promise.all([
		listLabEntries(env.DB, locals.user.id),
		listLabCategories(env.DB),
		listSiteRoutes(env.DB)
	]);
	return { entries, categories, routes };
};
