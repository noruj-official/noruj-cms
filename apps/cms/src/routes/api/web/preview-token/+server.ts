import { getEditorialLabEntry } from '#lib/server/lab.js';
import { previewPath as pagePath } from '#ui/preview-path.js';
import { getYouTubeSettings } from '#lib/server/site-settings.js';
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

	data.slug = data.slug.replace(/^\/+|\/+$/g, '');
	if (!data.slug) error(400, 'Slug is required');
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
		const videoSlug = data.slug === '_videos' ? (await getYouTubeSettings(user.id)).routeSlug : 'videos';
		previewPath = pagePath(data.slug, videoSlug) + '?preview=' + encodeURIComponent(token);
	} else {
		const entry = await getEditorialLabEntry(env.DB, user.id, data.entryId ? 'id' : 'slug', data.entryId ?? data.slug);
		if (!entry || entry.slug !== data.slug) error(404, 'Post not found');
		const routeSlug = entry.routeSlug ?? 'lab';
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
