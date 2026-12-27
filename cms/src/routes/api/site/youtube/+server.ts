import { json } from '@sveltejs/kit';
import { z } from 'zod';
import { parseBody, requireUser } from '#lib/server/http.js';
import { getYouTubeSettings, saveYouTubeSettings } from '#lib/server/site-settings.js';
import type { RequestHandler } from './$types';

const updateSchema = z
	.object({
		enabled: z.boolean().optional(),
		channelHandle: z.string().trim().max(120).default(''),
		routeSlug: z.string().trim().max(60).optional(),
		apiKey: z.string().trim().max(300).optional(),
		clearApiKey: z.boolean().optional().default(false)
	})
	.strict();

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const settings = await getYouTubeSettings(user.id);
	return json(settings);
};

export const PUT: RequestHandler = async (event) => {
	const user = requireUser(event);
	const data = await parseBody(event, updateSchema, 16_000);
	const saved = await saveYouTubeSettings(user.id, data);
	return json(saved);
};
