import { env } from 'cloudflare:workers';
import { listLabCategories, listSiteRoutes } from '#lib/server/lab.js';
import { getPublicSiteContent } from '#lib/server/site-content.js';
import { getPublicSitePageBySlug, getPublicSitePageSummaries } from '#lib/server/site-pages.js';
import { getPublicSiteRedirects } from '#lib/server/site-redirects.js';
import { getPublicTaxonomyLabels, getPublicYouTubeConfig } from '#lib/server/site-settings.js';
import { getPublicIntegrationPolicies } from '#lib/server/integrations/registry.js';
import { getPublicSiteTheme } from '#lib/server/site-theme.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ request, setHeaders }) => {
	const [
		routes,
		categories,
		categoryLabels,
		theme,
		youtube,
		content,
		redirects,
		pages,
		integrations,
		customHeader,
		customFooter
	] = await Promise.all([
		listSiteRoutes(env.DB, { publishedOnly: true }),
		listLabCategories(env.DB, { publishedOnly: true }),
		getPublicTaxonomyLabels(env.DB),
		getPublicSiteTheme(env.DB),
		getPublicYouTubeConfig(env.DB),
		getPublicSiteContent(env.DB),
		getPublicSiteRedirects(env.DB),
		getPublicSitePageSummaries(env.DB),
		getPublicIntegrationPolicies(env.DB),
		getPublicSitePageBySlug(env.DB, '_header'),
		getPublicSitePageBySlug(env.DB, '_footer')
	]);

	const youtubePolicyEnabled = integrations.some((i) => i.id === 'youtube');
	const payload = {
		routes,
		navRoutes: routes.filter((r) => r.visibleInNav),
		categories,
		categoryLabels,
		theme: {
			accent: theme.accent,
			defaultMode: theme.defaultMode,
			template: theme.template ?? 'editorial-lab',
			designTokens: theme.designTokens
		},
		youtube: {
			...youtube,
			enabled: youtube.enabled && youtubePolicyEnabled
		},
		content,
		redirects,
		pages,
		integrations,
		customHeader,
		customFooter
	};

	const body = JSON.stringify(payload);
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
	const hash = Array.from(new Uint8Array(digest).slice(0, 8))
		.map((b) => b.toString(16).padStart(2, '0'))
		.join('');
	const etag = `W/"${hash}"`;

	const headers: Record<string, string> = {
		'cache-control': 'no-cache',
		'cache-tag': 'site-config',
		etag,
		'access-control-allow-origin': '*'
	};
	setHeaders(headers);

	if (request.headers.get('if-none-match') === etag) {
		return new Response(null, { status: 304, headers });
	}

	return new Response(body, {
		status: 200,
		headers: {
			...headers,
			'content-type': 'application/json; charset=utf-8'
		}
	});
};
