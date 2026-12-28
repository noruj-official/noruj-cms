import { redirect } from '@sveltejs/kit';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import { cloneDefaultSiteContent, getSiteContent } from '#lib/server/site-content.js';
import { listSiteRedirects } from '#lib/server/site-redirects.js';
import { getYouTubeSettings } from '#lib/server/site-settings.js';
import { getSiteTheme } from '#lib/server/site-theme.js';
import { DEFAULT_SITE_THEME } from '#ui/theme.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const rawTab = url.searchParams.get('tab')?.trim() || '';
	if (rawTab === 'youtube') {
		redirect(302, '/web/integrations');
	}
	const initialTab =
		rawTab === 'redirects' || rawTab === 'theme' ? rawTab : 'content';

	if (!locals.user) {
		return {
			canManage: false,
			siteContent: cloneDefaultSiteContent(),
			siteTheme: { ...DEFAULT_SITE_THEME },
			redirects: [],
			youtubeHandle: '',
			initialTab
		};
	}

	const [siteContent, siteTheme, redirects, youtube] = await Promise.all([
		getSiteContent(locals.user.id),
		getSiteTheme(locals.user.id),
		listSiteRedirects(locals.user.id),
		getYouTubeSettings(locals.user.id)
	]);

	return {
		canManage: locals.user.email.toLowerCase() === publicSiteOwnerEmail(),
		siteContent,
		siteTheme,
		redirects,
		youtubeHandle: youtube.channelHandle,
		initialTab
	};
};
