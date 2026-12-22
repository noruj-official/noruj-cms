import { env } from 'cloudflare:workers';
import { COOKIE_NAME, parsePrefsCookie } from '#lib/components/shell/layout-state.js';
import { listFavorites, listRecents } from '#lib/server/navigation.js';
import { listPages } from '#lib/server/workspace.js';
import type { LayoutServerLoad } from './$types';

const RECENTS_LIMIT = 20;

export const load: LayoutServerLoad = async ({ locals, cookies, depends }) => {
	depends('flow:workspace');
	const workspace = locals.user
		? await Promise.all([
				listPages(locals.user.id),
				listRecents(locals.user.id, RECENTS_LIMIT),
				listFavorites(locals.user.id)
			]).then(([pages, recents, favorites]) => ({
				pages,
				recents,
				favorites: favorites.map((p) => p.id)
			}))
		: null;

	return {
		user: locals.user,
		appName: env.APP_NAME,
		// The sidebar's saved size, mirrored from localStorage into a cookie so the server-rendered page already has it.
		shell: parsePrefsCookie(cookies.get(COOKIE_NAME)),
		workspace
	};
};
