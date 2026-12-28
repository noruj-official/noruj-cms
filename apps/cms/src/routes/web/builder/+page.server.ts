import { redirect } from '@sveltejs/kit';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import { env } from 'cloudflare:workers';
import { cloneDefaultSiteContent, getSiteContent } from '#lib/server/site-content.js';
import { getYouTubeSettings } from '#lib/server/site-settings.js';
import { getSiteTheme } from '#lib/server/site-theme.js';
import { ensureWebProject } from '#lib/server/web-project.js';
import {
	SYSTEM_PAGE_SLUGS,
	sanitizePageBlocks,
	sanitizePageSeo,
	type PageStatus,
	type SitePageRecord
} from '#ui/blocks.js';
import type { PageServerLoad } from './$types';

type SitePageRow = {
	id: string;
	slug: string;
	title: string;
	description: string | null;
	status: string;
	show_in_nav: number | null;
	sort_order: number | null;
	is_system?: number | null;
	source_project_id?: string | null;
	seo_json: string | null;
	blocks_json: string | null;
	created_at: number;
	updated_at: number;
	published_at: number | null;
};

function safeJsonParse(raw: string | null): unknown {
	if (!raw) return null;
	try {
		return JSON.parse(raw);
	} catch {
		return null;
	}
}

async function ensureWebProjectSafe(userId: string): Promise<string | null> {
	try {
		const res = await ensureWebProject(userId);
		return res.projectId ?? null;
	} catch {
		// Gracefully degrade if 0024 migration is not yet available.
	}
	return null;
}

function mapRows(rows: SitePageRow[]): SitePageRecord[] {
	return rows.map((row) => {
		const blocks = sanitizePageBlocks(safeJsonParse(row.blocks_json));
		const seo = sanitizePageSeo(safeJsonParse(row.seo_json));
		const status: PageStatus = row.status === 'published' ? 'published' : 'draft';
		const isSystem = Boolean(row.is_system) || SYSTEM_PAGE_SLUGS.has(row.slug);
		return {
			id: row.id,
			slug: row.slug,
			title: row.title,
			description: row.description ?? '',
			status,
			showInNav: Boolean(row.show_in_nav),
			sortOrder: Number.isFinite(row.sort_order) ? Number(row.sort_order) : 0,
			isSystem,
			sourceProjectId: row.source_project_id ?? null,
			seo,
			blocks,
			blockCount: blocks.length,
			createdAt: row.created_at ?? Date.now(),
			updatedAt: row.updated_at ?? Date.now(),
			publishedAt: row.published_at ?? null
		};
	});
}

async function listSitePagesSafe(userId: string): Promise<SitePageRecord[]> {
	try {
		const result = await env.DB.prepare(
			`SELECT id, slug, title, description, status, show_in_nav, sort_order, is_system, source_project_id, seo_json, blocks_json, created_at, updated_at, published_at
			 FROM site_pages
			 WHERE user_id = ?1
			 ORDER BY is_system DESC, sort_order ASC, updated_at DESC`
		)
			.bind(userId)
			.all<SitePageRow>();

		return mapRows(result.results ?? []);
	} catch {
		// Fallback when 0024 columns (is_system, source_project_id) are not yet migrated.
		try {
			const result = await env.DB.prepare(
				`SELECT id, slug, title, description, status, show_in_nav, sort_order, seo_json, blocks_json, created_at, updated_at, published_at
				 FROM site_pages
				 WHERE user_id = ?1
				 ORDER BY sort_order ASC, updated_at DESC`
			)
				.bind(userId)
				.all<SitePageRow>();

			return mapRows(result.results ?? []);
		} catch {
			// Gracefully return empty list if 0023_site_pages.sql has not been migrated yet.
			return [];
		}
	}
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
			initialPageParam
		};
	}

	const ensuredProjectId = await ensureWebProjectSafe(locals.user.id);

	const [sitePages, siteTheme, siteContent, youtube] = await Promise.all([
		listSitePagesSafe(locals.user.id),
		getSiteTheme(locals.user.id),
		getSiteContent(locals.user.id),
		getYouTubeSettings(locals.user.id)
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
		initialPageParam
	};
};
