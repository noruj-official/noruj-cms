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
