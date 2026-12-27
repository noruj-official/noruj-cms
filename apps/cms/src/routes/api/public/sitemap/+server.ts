import { json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { listPublishedSitemapEntries, listSiteRoutes } from '#lib/server/lab.js';
import { getPublicSitemapPages } from '#lib/server/site-pages.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ setHeaders }) => {
	const [routes, entries, pages] = await Promise.all([
		listSiteRoutes(env.DB, { publishedOnly: true }),
		listPublishedSitemapEntries(env.DB),
		getPublicSitemapPages(env.DB)
	]);

	setHeaders({
		'cache-control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600',
		'access-control-allow-origin': '*'
	});

	return json({ routes, entries, pages });
};
