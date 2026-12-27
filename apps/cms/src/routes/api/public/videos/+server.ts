import { env } from 'cloudflare:workers';
import { json } from '@sveltejs/kit';
import { deploymentYouTubeKey, readSiteYouTubeSettings } from '#lib/server/site-settings.js';
import { getYouTubeCatalog, recentYouTubeUploads, youtubeDiagnostic } from '#lib/server/youtube.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ setHeaders }) => {
	// Cache YouTube responses by channel inside the loader, never the selected channel itself.
	setHeaders({ 'cache-control': 'no-store' });
	const { config, apiKey } = await readSiteYouTubeSettings(env.DB);
	const fallback = deploymentYouTubeKey();
	const handle = config.enabled ? config.channelHandle : '';
	const key = apiKey || fallback;
	if (!handle || !key) return json(await getYouTubeCatalog(key, handle));
	let channelId: string | undefined;

	try {
		const catalog = await getYouTubeCatalog(key, handle);
		if (!catalog.stats) throw new Error('Channel unavailable');
		channelId = catalog.stats.channelId;
		if (catalog.videos.length || catalog.shorts.length || !catalog.stats.videoCount) return json(catalog);
		console.warn('[videos] Channel reports uploads but the API returned none');
	} catch (cause) {
		console.warn('[videos]', youtubeDiagnostic(cause));
	}
	try {
		return json(await recentYouTubeUploads(handle, channelId));
	} catch (cause) {
		console.error('[videos]', youtubeDiagnostic(cause));
		return json({ error: 'YouTube catalog unavailable' }, { status: 502 });
	}
};
