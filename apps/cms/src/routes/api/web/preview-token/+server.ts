import { error, json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { parseBody, requireUser } from '#lib/server/http.js';
import { signPreviewToken } from '#lib/server/preview-token.js';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import type { RequestHandler } from './$types';

const previewTokenRequestSchema = z.object({
	slug: z
		.string()
		.trim()
		.min(1, 'Slug is required')
		.max(160),
	kind: z.enum(['entry', 'page', 'chrome']).optional().default('entry'),
	entryId: z.string().trim().min(1).max(120).optional(),
	pageId: z.string().trim().min(1).max(120).optional(),
	ttlSeconds: z.number().int().min(60).max(86_400).optional()
});

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	if (user.email.toLowerCase() !== publicSiteOwnerEmail()) {
		error(403, 'Only the site owner can generate preview links');
	}
	const data = await parseBody(event, previewTokenRequestSchema, 4_000);

	if (!env.BETTER_AUTH_SECRET) {
		throw error(500, 'Preview signing secret is not configured');
	}

	const { token, expiresAt } = await signPreviewToken(
		{
			slug: data.slug,
			kind: data.kind,
			entryId: data.entryId,
			pageId: data.pageId,
			ttlMs: data.ttlSeconds ? data.ttlSeconds * 1000 : undefined
		},
		env.BETTER_AUTH_SECRET
	);

	let previewPath: string;
	if (data.kind === 'page' || data.kind === 'chrome') {
		const normalizedSlug = data.slug.trim().replace(/^\/+|\/+$/g, '');
		if (data.kind === 'chrome' || normalizedSlug === 'home') {
			previewPath = `/?preview=${token}`;
		} else {
			previewPath = `/${normalizedSlug}?preview=${token}`;
		}
	} else {
		let routeSlug = 'lab';
		try {
			const row = await env.DB.prepare(
				`SELECT r.slug AS route_slug
				   FROM lab_entries e
				   LEFT JOIN site_routes r ON r.id = e.route_id
				  WHERE ${data.entryId ? 'e.id = ?1' : 'e.slug = ?1'}
				  LIMIT 1`
			)
				.bind(data.entryId ?? data.slug)
				.first<{ route_slug: string | null }>();
			if (row?.route_slug?.trim()) routeSlug = row.route_slug.trim().replace(/^\/+|\/+$/g, '');
		} catch {}
		previewPath = `/${routeSlug}/${data.slug}?preview=${token}`;
	}

	return json(
		{
			token,
			expiresAt,
			kind: data.kind,
			previewPath
		},
		{
			headers: {
				'cache-control': 'private, no-store'
			}
		}
	);
};
