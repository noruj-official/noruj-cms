import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { getYouTubeSettings, saveYouTubeSettings } from '#lib/server/site-settings.js';
import type { RequestHandler } from './$types';

const updateSchema = z
	.object({
		channelHandle: z.string().trim().max(120).default(''),
		apiKey: z.string().trim().max(300).optional(),
		clearApiKey: z.boolean().optional().default(false)
	})
	.strict();

export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.user) error(401, 'Unauthorized');
	const settings = await getYouTubeSettings(locals.user.id);
	return json(settings);
};

export const PUT: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) error(401, 'Unauthorized');
	let raw: unknown;
	try {
		raw = await request.json();
	} catch {
		error(400, 'Invalid JSON');
	}
	const parsed = updateSchema.safeParse(raw);
	if (!parsed.success) {
		error(400, parsed.error.issues[0]?.message || 'Invalid YouTube settings');
	}
	const saved = await saveYouTubeSettings(locals.user.id, parsed.data);
	return json(saved);
};
