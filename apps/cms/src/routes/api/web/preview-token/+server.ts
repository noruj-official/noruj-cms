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
	entryId: z.string().trim().min(1).max(120).optional(),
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
			entryId: data.entryId,
			ttlMs: data.ttlSeconds ? data.ttlSeconds * 1000 : undefined
		},
		env.BETTER_AUTH_SECRET
	);

	return json(
		{
			token,
			expiresAt,
			previewPath: `/lab/${data.slug}?preview=${token}`
		},
		{
			headers: {
				'cache-control': 'private, no-store'
			}
		}
	);
};
