import { treeUsesLiveData } from "#ui/custom-blocks.js";
import { loadVideoPageCatalog } from "#lib/server/youtube";
import { fetchFlowLabFeed, fetchFlowSitePage } from "#lib/server/flow-api";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ setHeaders, parent }) => {
	const [{ siteContent, previewPage, youtube }, published] = await Promise.all([
		parent(),
		fetchFlowSitePage("about").catch(() => null),
	]);

	const aboutPage = previewPage?.slug === "about" ? previewPage : published;
	const feeds = aboutPage?.blocks.flatMap(b => !b.hidden && b.type === "custom" ? [treeUsesLiveData(b.nodes)] : []) ?? [];
	const [feed, videoCatalog] = await Promise.all([
		feeds.some(f => f.entries) ? fetchFlowLabFeed({ limit: 24 }).catch(() => null) : null,
		youtube.enabled && feeds.some(f => f.videos) ? loadVideoPageCatalog() : null,
	]);

	setHeaders({
		"cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600",
	});

	return {
		siteContent,
		aboutPage,
		entries: feed?.entries ?? [],
		videoCatalog,
	};
};
