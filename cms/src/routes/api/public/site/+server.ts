import { json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { listLabCategories, listSiteRoutes } from '#lib/server/lab.js';
import { getPublicSiteContent } from '#lib/server/site-content.js';
import { getPublicTaxonomyLabels, getPublicYouTubeHandle } from '#lib/server/site-settings.js';
import { getPublicSiteTheme } from '#lib/server/site-theme.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ setHeaders }) => {
	const [routes, categories, categoryLabels, theme, channelHandle, content] = await Promise.all([
		listSiteRoutes(env.DB, { publishedOnly: true }),
		listLabCategories(env.DB, { publishedOnly: true }),
		getPublicTaxonomyLabels(env.DB),
		getPublicSiteTheme(env.DB),
		getPublicYouTubeHandle(env.DB),
		getPublicSiteContent(env.DB)
	]);

	setHeaders({
		'cache-control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600',
		'access-control-allow-origin': '*'
	});

	return json({
		routes,
		navRoutes: routes.filter((r) => r.visibleInNav),
		categories,
		categoryLabels,
		theme: {
			accent: theme.accent,
			defaultMode: theme.defaultMode,
			template: theme.template ?? 'editorial-lab'
		},
		youtube: {
			channelHandle
		},
		content
	});
};
