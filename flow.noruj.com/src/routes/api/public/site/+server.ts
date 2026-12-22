import { json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { listLabCategories, listSiteRoutes } from '#lib/server/noruj-lab.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ setHeaders }) => {
	const [routes, categories] = await Promise.all([
		listSiteRoutes(env.DB, { publishedOnly: true }),
		listLabCategories(env.DB, { publishedOnly: true })
	]);

	setHeaders({
		'cache-control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600',
		'access-control-allow-origin': '*'
	});

	return json({
		routes,
		navRoutes: routes.filter((r) => r.visibleInNav),
		categories
	});
};
