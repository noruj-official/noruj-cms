import { env } from 'cloudflare:workers';
import { json } from '@sveltejs/kit';
import { deploymentYouTubeKey, readSiteYouTubeSettings } from '#lib/server/site-settings.js';
import { getYouTubeCatalog } from '#lib/server/youtube.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ setHeaders }) => {
	// Cache YouTube responses by channel inside the loader, never the selected channel itself.
	setHeaders({ 'cache-control': 'no-store' });
	const { config, apiKey } = await readSiteYouTubeSettings(env.DB);
	const fallback = deploymentYouTubeKey();
	try {
		return json(await getYouTubeCatalog(apiKey || fallback, config.enabled ? config.channelHandle : ''));
	} catch {
		console.error('[videos] Failed to load the configured YouTube channel');
		return json({ error: 'YouTube catalog unavailable' }, { status: 502 });
	}
};
