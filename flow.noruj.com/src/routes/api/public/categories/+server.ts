import { json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { listLabCategories } from '#lib/server/noruj-lab.js';
import { getPublicTaxonomyLabels } from '#lib/server/site-settings.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ setHeaders }) => {
	const [categories, categoryLabels] = await Promise.all([
		listLabCategories(env.DB, { publishedOnly: true }),
		getPublicTaxonomyLabels(env.DB)
	]);
	setHeaders({
		'cache-control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600',
		'access-control-allow-origin': '*'
	});
	return json({ categories, categoryLabels });
};
