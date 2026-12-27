import { error, redirect } from "@sveltejs/kit";
import { env as cfEnv } from "cloudflare:workers";
import { getYouTubeCatalog } from "#lib/server/youtube";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ setHeaders, parent }) => {
	const { siteContent, youtube } = await parent();
	if (youtube?.enabled === false) {
		throw error(404, "Videos page is disabled.");
	}
	if (youtube?.routeSlug && youtube.routeSlug !== "videos") {
		redirect(308, `/${youtube.routeSlug}`);
	}

	setHeaders({
		"cache-control": "public, max-age=0, s-maxage=1800, stale-while-revalidate=3600",
	});

	const catalog = getYouTubeCatalog(cfEnv as object).catch((err) => {
		console.error("[videos] failed:", err);
		return {
			configured: true,
			stats: null,
			videos: [],
			shorts: [],
			playlists: [],
		};
	});

	return {
		catalog,
		siteContent,
	};
};
