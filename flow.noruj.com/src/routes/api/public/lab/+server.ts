import { json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { listLabCategories, listPublishedLabEntries } from '#lib/server/noruj-lab.js';
import { getPublicTaxonomyLabels } from '#lib/server/site-settings.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url, setHeaders }) => {
	const category = url.searchParams.get('category') || undefined;
	const route = url.searchParams.get('route') || undefined;
	const limitParam = Number(url.searchParams.get('limit'));
	const offsetParam = Number(url.searchParams.get('offset'));
	const limit = Number.isFinite(limitParam) && limitParam > 0 ? limitParam : 100;
	const offset = Number.isFinite(offsetParam) && offsetParam > 0 ? offsetParam : 0;

	const [entries, categories, categoryLabels] = await Promise.all([
		listPublishedLabEntries(env.DB, { category, route, limit, offset }),
		listLabCategories(env.DB, { publishedOnly: true }),
		getPublicTaxonomyLabels(env.DB)
	]);

	setHeaders({
		'cache-control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600',
		'access-control-allow-origin': '*'
	});
	return json({ entries, categories, categoryLabels });
};
