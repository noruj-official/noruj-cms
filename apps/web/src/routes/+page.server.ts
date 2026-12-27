import { isSeededHome } from "#lib/server/site-display";
import { fetchFlowLabFeed, fetchFlowSitePage } from "#lib/server/flow-api";
import { getYouTubeCatalog } from "#lib/server/youtube";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ setHeaders, parent }) => {
	const { siteContent, youtube } = await parent();
	const [{ entries: latest, categories, categoryLabels }, publishedHome] = await Promise.all([
		fetchFlowLabFeed({ limit: 6 }),
		fetchFlowSitePage("home"),
	]);

	const homePage = publishedHome && !isSeededHome(publishedHome) ? publishedHome : null;
	const videos = !youtube.enabled || !youtube.channelHandle || homePage?.blocks.some((block) => !block.hidden)
		? Promise.resolve([])
		: getYouTubeCatalog()
				.then((yt) => (yt.videos.length ? yt.videos : yt.shorts).slice(0, 3))
				.catch(() => []);

	setHeaders({
		"cache-control": "no-cache",
	});

	return {
		latest,
		categories,
		categoryLabels,
		videos,
		siteContent,
		homePage,
	};
};
