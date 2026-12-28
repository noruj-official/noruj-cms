import type { YouTubeCatalog } from "#ui/youtube.js";
import { getFlowBaseUrl } from "./cms-url.js";

export async function getYouTubeCatalog(): Promise<YouTubeCatalog> {
	const response = await fetch(`${getFlowBaseUrl()}/api/public/videos`, {
		cache: "no-store",
		signal: AbortSignal.timeout(15_000),
	});
	if (!response.ok) throw new Error(`CMS video catalog HTTP ${response.status}`);
	return (await response.json()) as YouTubeCatalog;
}

export async function loadVideoPageCatalog(): Promise<YouTubeCatalog> {
	try {
		return await getYouTubeCatalog();
	} catch (cause) {
		console.error("[videos] CMS catalog unavailable", cause instanceof Error ? cause.message : "Unknown error");
		return { configured: false, stats: null, videos: [], shorts: [], playlists: [] };
	}
}
