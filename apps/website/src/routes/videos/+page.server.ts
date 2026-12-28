import { error, redirect } from "@sveltejs/kit";
import { fetchFlowSitePage } from "#lib/server/flow-api";
import { loadVideoPageCatalog } from "#lib/server/youtube";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ setHeaders, parent }) => {
	const { siteContent, youtube, previewPage } = await parent();
	if (youtube?.enabled === false) {
		throw error(404, "Videos page is disabled.");
	}
	if (youtube?.routeSlug && youtube.routeSlug !== "videos") {
		redirect(307, `/${youtube.routeSlug}`);
	}

	setHeaders({
		"cache-control": "no-cache",
	});

	const [catalog, customVideosPage] = await Promise.all([
		loadVideoPageCatalog(),
		previewPage?.slug === "_videos" ? previewPage : fetchFlowSitePage("_videos").catch(() => null),
	]);

	return {
		catalog,
		customVideosPage,
		siteContent,
	};
};
