import { error } from '@sveltejs/kit';
import { aiCapabilities, getAiSettings } from '#lib/server/ai.js';
import { getSiteTheme } from '#lib/server/site-theme.js';
import { storageStats } from '#lib/server/sweep.js';
import type { PageServerLoad } from './$types';

// Auth is enforced by hooks.server.ts (anonymous requests never get here); the numbers are the signed-in user's own.
export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) error(401, 'unauthorized');
	const [storage, ai, siteTheme] = await Promise.all([
		storageStats(locals.user.id),
		getAiSettings(locals.user.id),
		getSiteTheme(locals.user.id)
	]);
	return { storage, ai, aiCaps: aiCapabilities(), siteTheme };
};
