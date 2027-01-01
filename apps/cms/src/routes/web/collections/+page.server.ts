import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { listSiteRoutes } from '#lib/server/lab.js';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) error(401, 'unauthorized');
	if (locals.user.email.toLowerCase() !== publicSiteOwnerEmail()) {
		error(403, 'Only the site owner can manage collections');
	}
	const allRoutes = await listSiteRoutes(env.DB);
	const routes = allRoutes.filter((r) => r.kind === 'collection');
	return { routes };
};
