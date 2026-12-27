import { env as cfEnv } from "cloudflare:workers";
import { fetchFlowLabFeed, fetchFlowSitePage } from "#lib/server/flow-api";
import { getYouTubeCatalog } from "#lib/server/youtube";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ setHeaders, parent }) => {
	const { siteContent, youtube } = await parent();
	const [{ entries: latest, categories, categoryLabels }, homePage] = await Promise.all([
		fetchFlowLabFeed({ limit: 6 }),
		fetchFlowSitePage("home"),
	]);

	const videos = youtube?.enabled === false
		? Promise.resolve([])
		: getYouTubeCatalog(cfEnv as object)
				.then((yt) => yt.videos.slice(0, 3))
				.catch(() => []);

	setHeaders({
		"cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600",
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
