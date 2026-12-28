import { json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { getEditorialLabEntry } from '#lib/server/lab.js';
import { renderMarkdown } from '#lib/server/markdown.js';
import { verifyPreviewToken } from '#lib/server/preview-token.js';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import { sanitizePageBlocks, sanitizePageSeo } from '#ui/blocks.js';
import type { RequestHandler } from './$types';

const PREVIEW_HEADERS = {
	'cache-control': 'private, no-store',
	'x-robots-tag': 'noindex, nofollow'
} as const;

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

	const owner = await env.DB.prepare('SELECT id FROM "user" WHERE email = ?1 COLLATE NOCASE LIMIT 1')
		.bind(publicSiteOwnerEmail())
		.first<{ id: string }>();
	if (!owner) {
		return json({ error: 'Page not found' }, { status: 404, headers: PREVIEW_HEADERS });
	}
	if (payload.kind === 'page' || payload.kind === 'chrome') {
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
			? await env.DB.prepare('SELECT * FROM site_page_edits WHERE id = ?1 AND user_id = ?2 LIMIT 1')
					.bind(payload.pageId, owner.id)
					.first<SitePageRow>()
			: await env.DB.prepare('SELECT * FROM site_page_edits WHERE slug = ?1 AND user_id = ?2 LIMIT 1')
					.bind(payload.slug, owner.id)
					.first<SitePageRow>();
		if (!pageRow || pageRow.slug !== payload.slug) {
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

	const entry = await getEditorialLabEntry(env.DB, owner.id, payload.entryId ? 'id' : 'slug', payload.entryId ?? payload.slug);
	if (!entry || entry.slug !== payload.slug) {
		return json({ error: 'Post not found' }, { status: 404, headers: PREVIEW_HEADERS });
	}

	const category = await env.DB.prepare(`SELECT label FROM categories WHERE id = ? LIMIT 1`)
		.bind(entry.category)
		.first<{ label: string }>();

	return json(
		{
			entry,
			categoryLabel: category?.label,
			html: renderMarkdown(entry.bodyMd),
			preview: true,
			expiresAt: payload.exp
		},
		{ headers: PREVIEW_HEADERS }
	);
};
