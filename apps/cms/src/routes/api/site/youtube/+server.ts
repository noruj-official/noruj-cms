import { error, json, type RequestEvent } from '@sveltejs/kit';
import { z } from 'zod';
import { parseBody, requireUser } from '#lib/server/http.js';
import { env } from 'cloudflare:workers';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import { testYouTubeChannel } from '#lib/server/youtube.js';
import {
	deploymentYouTubeKey, getYouTubeSettings, normalizeYouTubeHandle, normalizeYouTubeRouteSlug,
	readSiteYouTubeSettings, saveYouTubeSettings
} from '#lib/server/site-settings.js';
import type { RequestHandler } from './$types';

const updateSchema = z
	.object({
		enabled: z.boolean().optional(),
		channelHandle: z.string().trim().max(120),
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

async function readInput(event: RequestEvent) {
	const user = requireUser(event);
	if (user.email.toLowerCase() !== publicSiteOwnerEmail()) error(403, 'Only the site publisher can manage YouTube.');
	const data = await parseBody(event, updateSchema, 16_000);
	const handle = normalizeYouTubeHandle(data.channelHandle);
	if (!handle && (data.channelHandle || data.enabled || event.request.method === 'POST')) {
		error(400, 'Enter a channel handle or a YouTube URL containing /@handle.');
	}
	return { user, data, handle };
}

export const PUT: RequestHandler = async (event) => {
	const { user, data } = await readInput(event);
	if (data.routeSlug !== undefined) {
		const slug = data.routeSlug.toLowerCase().replace(/^\/+|\/+$/g, '');
		if (slug !== normalizeYouTubeRouteSlug(slug) || ['home', 'lab'].includes(slug)) {
			error(400, 'Choose an unused path with letters, numbers and hyphens, such as videos.');
		}
		const taken = await env.DB.prepare(
			`SELECT 1 FROM site_pages WHERE user_id = ?1 AND slug = ?2 LIMIT 1`
		).bind(user.id, slug).first();
		if (taken) error(409, 'A page already uses this path. Choose another path.');
	}
	try {
		return json(await saveYouTubeSettings(user.id, data));
	} catch (cause) {
		if (cause instanceof Error && cause.message.includes('site_routes.slug')) {
			error(409, 'Another section already uses this path. Choose another path.');
		}
		throw cause;
	}
};

// A test uses the proposed settings without persisting them or returning credentials.
export const POST: RequestHandler = async (event) => {
	const { data, handle } = await readInput(event);
	const stored = data.clearApiKey ? '' : (await readSiteYouTubeSettings(env.DB)).apiKey;
	const key = data.apiKey || stored || deploymentYouTubeKey();
	if (!key) error(400, 'Add a YouTube Data API key to test the connection.');
	const channel = await testYouTubeChannel(key, handle).catch(() =>
		error(502, 'YouTube could not verify this channel. Check your API key, API access and quota.')
	);
	if (!channel) error(404, 'No channel found. Check the YouTube handle.');
	return json(channel, { headers: { 'cache-control': 'private, no-store' } });
};
