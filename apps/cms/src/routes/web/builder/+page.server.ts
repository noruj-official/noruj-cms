import { error, redirect } from '@sveltejs/kit';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import { listEditablePages } from '#lib/server/site-pages.js';
import { cloneDefaultSiteContent, getSiteContent } from '#lib/server/site-content.js';
import { getYouTubeSettings } from '#lib/server/site-settings.js';
import { getSiteTheme } from '#lib/server/site-theme.js';
import { ensureWebProject } from '#lib/server/web-project.js';
import { listForms } from '#lib/server/forms.js';
import type { SitePageRecord } from '#ui/blocks.js';
import type { FormRecord } from '#ui/forms.js';
import type { PageServerLoad } from './$types';

async function ensureWebProjectSafe(userId: string): Promise<string | null> {
	try {
		const res = await ensureWebProject(userId);
		return res.projectId ?? null;
	} catch {
		// Gracefully degrade if 0024 migration is not yet available.
	}
	return null;
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const panelParam = url.searchParams.get('panel')?.trim() || '';
	if (panelParam === 'settings' || panelParam === 'content') {
		redirect(302, '/web/settings');
	}
	if (panelParam === 'redirects') {
		redirect(302, '/web/settings?tab=redirects');
	}
	if (panelParam === 'youtube') {
		redirect(302, '/web/integrations');
	}

	const initialPageParam = url.searchParams.get('page')?.trim() || null;

	if (!locals.user) {
		return {
			canManage: false,
			sitePages: [] as SitePageRecord[],
			siteTheme: null,
			webProjectId: null as string | null,
			siteContent: cloneDefaultSiteContent(),
			youtube: { enabled: true, channelHandle: '', routeSlug: 'videos', hasApiKey: false },
			forms: [] as FormRecord[],
			initialPageParam
		};
	}

	const ensuredProjectId = await ensureWebProjectSafe(locals.user.id);

	const [sitePages, siteTheme, siteContent, youtube, forms] = await Promise.all([
		listEditablePages(locals.user.id).catch(() => error(503, 'Could not load website pages. Check the database connection and migrations.')),
		getSiteTheme(locals.user.id),
		getSiteContent(locals.user.id),
		getYouTubeSettings(locals.user.id),
		listForms(locals.user.id).catch(() => [] as FormRecord[])
	]);

	const webProjectId =
		ensuredProjectId ?? sitePages.find((p) => p.sourceProjectId)?.sourceProjectId ?? null;

	return {
		canManage: locals.user.email.toLowerCase() === publicSiteOwnerEmail(),
		sitePages,
		siteTheme,
		webProjectId,
		siteContent,
		youtube,
		forms,
		initialPageParam
	};
};
