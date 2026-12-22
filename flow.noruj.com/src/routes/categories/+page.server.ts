import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { listLabCategories } from '#lib/server/noruj-lab.js';
import { getTaxonomyLabels } from '#lib/server/site-settings.js';
import type { PageServerLoad } from './$types';

// Auth is enforced by hooks.server.ts (anonymous requests never get here).
export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) error(401, 'unauthorized');
	const [categories, categoryLabels] = await Promise.all([
		listLabCategories(env.DB),
		getTaxonomyLabels(locals.user.id)
	]);
	return { categories, categoryLabels };
};
