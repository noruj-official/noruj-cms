import { env } from 'cloudflare:workers';
import { COOKIE_NAME, parsePrefsCookie } from '#lib/components/shell/layout-state.js';
import { DEFAULT_TAXONOMY_LABELS } from '#lib/lab.js';
import { listFavorites, listRecents } from '#lib/server/navigation.js';
import { getTaxonomyLabels } from '#lib/server/site-settings.js';
import { listPages } from '#lib/server/workspace.js';
import type { LayoutServerLoad } from './$types';

const RECENTS_LIMIT = 20;

function getSiteOrigin(): { siteUrl: string; siteHost: string } {
	const raw = ((env as { SITE_URL?: string }).SITE_URL || 'http://localhost:5174').replace(/\/+$/, '');
	try {
		const u = new URL(raw);
		return { siteUrl: u.origin, siteHost: u.host };
	} catch {
		return { siteUrl: 'http://localhost:5174', siteHost: 'localhost:5174' };
	}
}

export const load: LayoutServerLoad = async ({ locals, cookies, depends }) => {
	depends('flow:workspace');
	const { siteUrl, siteHost } = getSiteOrigin();
	const [workspace, categoryLabels] = locals.user
		? await Promise.all([
				Promise.all([
					listPages(locals.user.id),
					listRecents(locals.user.id, RECENTS_LIMIT),
					listFavorites(locals.user.id)
				]).then(([pages, recents, favorites]) => ({
					pages,
					recents,
					favorites: favorites.map((p) => p.id)
				})),
				getTaxonomyLabels(locals.user.id)
			])
		: [null, { ...DEFAULT_TAXONOMY_LABELS }];

	return {
		user: locals.user,
		appName: env.APP_NAME,
		siteUrl,
		siteHost,
		// The sidebar's saved size, mirrored from localStorage into a cookie so the server-rendered page already has it.
		shell: parsePrefsCookie(cookies.get(COOKIE_NAME)),
		workspace,
		categoryLabels
	};
};
