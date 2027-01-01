import { isSeededHome } from "#lib/server/site-display";
import { fetchCmsStudioFeed, fetchCmsSitePage } from "#lib/server/cms-api";
import { getYouTubeCatalog } from "#lib/server/youtube";
import { treeUsesLiveData } from "#ui/custom-blocks.js";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ setHeaders, parent }) => {
	const { siteContent, youtube, previewPage, routes } = await parent();
	const [{ entries: latest, categories, categoryLabels }, publishedHome] = await Promise.all([
		fetchCmsStudioFeed({ limit: 12 }),
		fetchCmsSitePage("home", routes),
	]);

	const homePage = previewPage?.slug === "home" ? previewPage : publishedHome && !isSeededHome(publishedHome) ? publishedHome : null;
	const homeUsesVideos = Boolean(
		homePage?.blocks.some((b) => !b.hidden && b.type === "custom" && treeUsesLiveData(b.nodes).videos),
	);
	const needsCatalog =
		youtube.enabled &&
		youtube.channelHandle &&
		(homeUsesVideos || !homePage?.blocks.some((block) => !block.hidden));

	const fullCatalog = needsCatalog
		? getYouTubeCatalog().catch(() => null)
		: Promise.resolve(null);
	const videos = fullCatalog.then((yt) => (yt ? (yt.videos.length ? yt.videos : yt.shorts).slice(0, 3) : []));

	setHeaders({
		"cache-control": "no-cache",
	});

	return {
		latest,
		categories,
		categoryLabels,
		videos,
		videoCatalog: homeUsesVideos ? await fullCatalog : null,
		siteContent,
		homePage,
	};
};
