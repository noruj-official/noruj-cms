import { json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import type { LabComponentItem, LabEntryView } from '#lib/lab.js';
import { verifyPreviewToken } from '#lib/server/preview-token.js';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import { sanitizePageBlocks, sanitizePageSeo } from '#ui/blocks.js';
import type { RequestHandler } from './$types';

const PREVIEW_HEADERS = {
	'cache-control': 'private, no-store',
	'x-robots-tag': 'noindex, nofollow'
} as const;

type LabEntryRow = {
	id: string;
	source_page_id: string | null;
	source_row_id: string | null;
	route_id: string;
	route_slug?: string | null;
	slug: string;
	category: string;
	title: string;
	summary: string;
	problem: string;
	components_json: string;
	cost_inr: number;
	youtube_url: string;
	repo_url: string;
	cover_url: string;
	body_md: string;
	results: string;
	layout_mode?: string | null;
	blocks_json?: string | null;
	seo_json?: string | null;
	status: 'draft' | 'published';
	featured: number;
	created_at: number;
	updated_at: number;
	published_at: number | null;
};

function parseComponents(raw: string): LabComponentItem[] {
	try {
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? (parsed as LabComponentItem[]) : [];
	} catch {
		return [];
	}
}

function toLabEntryView(row: LabEntryRow): LabEntryView {
	return {
		id: row.id,
		sourcePageId: row.source_page_id,
		sourceRowId: row.source_row_id ?? null,
		routeId: row.route_id ?? 'lab',
		routeSlug: row.route_slug ?? undefined,
		slug: row.slug,
		category: row.category,
		title: row.title,
		summary: row.summary,
		problem: row.problem,
		components: parseComponents(row.components_json),
		costInr: row.cost_inr,
		youtubeUrl: row.youtube_url,
		repoUrl: row.repo_url,
		coverUrl: row.cover_url,
		bodyMd: row.body_md,
		results: row.results,
		layoutMode: row.layout_mode === 'blocks' || row.layout_mode === 'hybrid' ? row.layout_mode : 'markdown',
		blocks: (() => {
			try {
				return row.blocks_json ? sanitizePageBlocks(JSON.parse(row.blocks_json)) : [];
			} catch {
				return [];
			}
		})(),
		seo: (() => {
			try {
				return row.seo_json ? sanitizePageSeo(JSON.parse(row.seo_json)) : sanitizePageSeo({});
			} catch {
				return sanitizePageSeo({});
			}
		})(),
		status: row.status,
		featured: Boolean(row.featured),
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		publishedAt: row.published_at
	};
}

export const GET: RequestHandler = async ({ url, setHeaders }) => {
	setHeaders(PREVIEW_HEADERS);

	const token = url.searchParams.get('token')?.trim() ?? '';
	if (!token) {
		return json({ error: 'Missing preview token' }, { status: 401, headers: PREVIEW_HEADERS });
	}

	if (!env.BETTER_AUTH_SECRET) {
		return json(
			{ error: 'Preview signing secret is not configured' },
			{ status: 500, headers: PREVIEW_HEADERS }
		);
	}

	const payload = await verifyPreviewToken(token, env.BETTER_AUTH_SECRET);
	if (!payload) {
		return json(
			{ error: 'Invalid or expired preview token' },
			{ status: 401, headers: PREVIEW_HEADERS }
		);
	}

	if (payload.kind === 'page' || payload.kind === 'chrome') {
		const owner = await env.DB.prepare('SELECT id FROM "user" WHERE email = ?1 COLLATE NOCASE LIMIT 1')
			.bind(publicSiteOwnerEmail())
			.first<{ id: string }>();
		if (!owner) {
			return json({ error: 'Page not found' }, { status: 404, headers: PREVIEW_HEADERS });
		}
		type SitePageRow = {
			id: string;
			slug: string;
			title: string;
			description: string;
			status: 'draft' | 'published';
			show_in_nav: number;
			sort_order: number;
			seo_json: string;
			blocks_json: string;
			created_at: number;
			updated_at: number;
			published_at: number | null;
		};
		const pageRow = payload.pageId
			? await env.DB.prepare('SELECT * FROM site_pages WHERE id = ?1 AND user_id = ?2 LIMIT 1')
					.bind(payload.pageId, owner.id)
					.first<SitePageRow>()
			: await env.DB.prepare('SELECT * FROM site_pages WHERE slug = ?1 AND user_id = ?2 LIMIT 1')
					.bind(payload.slug, owner.id)
					.first<SitePageRow>();
		if (!pageRow) {
			return json({ error: 'Page not found' }, { status: 404, headers: PREVIEW_HEADERS });
		}
		let rawSeo: unknown = {};
		let rawBlocks: unknown = [];
		try {
			rawSeo = JSON.parse(pageRow.seo_json);
		} catch {}
		try {
			rawBlocks = JSON.parse(pageRow.blocks_json);
		} catch {}
		return json(
			{
				kind: payload.kind,
				page: {
					id: pageRow.id,
					slug: pageRow.slug,
					title: pageRow.title,
					description: pageRow.description,
					status: pageRow.status,
					showInNav: Boolean(pageRow.show_in_nav),
					sortOrder: pageRow.sort_order,
					seo: sanitizePageSeo(rawSeo),
					blocks: sanitizePageBlocks(rawBlocks),
					createdAt: pageRow.created_at,
					updatedAt: pageRow.updated_at,
					publishedAt: pageRow.published_at
				},
				preview: true,
				expiresAt: payload.exp
			},
			{ headers: PREVIEW_HEADERS }
		);
	}

	const row = payload.entryId
		? await env.DB.prepare(
				`SELECT e.*, r.slug AS route_slug
				   FROM lab_entries e
				   LEFT JOIN site_routes r ON r.id = e.route_id
				  WHERE e.id = ?
				  LIMIT 1`
			)
				.bind(payload.entryId)
				.first<LabEntryRow>()
		: await env.DB.prepare(
				`SELECT e.*, r.slug AS route_slug
				   FROM lab_entries e
				   LEFT JOIN site_routes r ON r.id = e.route_id
				  WHERE e.slug = ?
				  LIMIT 1`
			)
				.bind(payload.slug)
				.first<LabEntryRow>();

	if (!row) {
		return json({ error: 'Post not found' }, { status: 404, headers: PREVIEW_HEADERS });
	}

	const category = await env.DB.prepare(`SELECT label FROM categories WHERE id = ? LIMIT 1`)
		.bind(row.category)
		.first<{ label: string }>();

	return json(
		{
			entry: toLabEntryView(row),
			categoryLabel: category?.label,
			preview: true,
			expiresAt: payload.exp
		},
		{ headers: PREVIEW_HEADERS }
	);
};
