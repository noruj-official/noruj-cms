import { error } from "@sveltejs/kit";
import { env as cfEnv } from "cloudflare:workers";
import { fetchFlowLabFeed, fetchFlowSitePage } from "#lib/server/flow-api";
import { getYouTubeCatalog } from "#lib/server/youtube";
import { labCategorySchema } from "#lib/shared/schemas";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ params, url, setHeaders, parent }) => {
	const { routes, youtube, siteContent } = await parent();

	if (youtube?.enabled !== false && youtube?.routeSlug && params.section === youtube.routeSlug) {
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
			isCustomPage: false as const,
			customPage: null,
			isVideos: true as const,
			catalog,
			siteContent,
			route: null,
			entries: [],
			category: undefined,
			categories: [],
			categoryLabels: { singular: "Category", plural: "Categories" },
		};
	}

	const route = routes.find((r) => r.slug === params.section);
	if (!route) {
		const customPage = await fetchFlowSitePage(params.section);
		if (customPage) {
			setHeaders({
				"cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600",
			});
			return {
				isCustomPage: true as const,
				customPage,
				isVideos: false as const,
				route: null,
				entries: [],
				category: undefined,
				categories: [],
				categoryLabels: { singular: "Category", plural: "Categories" },
			};
		}
		throw error(404, "Page not found");
	}

	const rawCat = url.searchParams.get("category");
	const parsedCat = rawCat ? labCategorySchema.safeParse(rawCat).data : undefined;
	const { entries, categories, categoryLabels } = await fetchFlowLabFeed({ route: route.id });
	const category = parsedCat && categories.some((c) => c.id === parsedCat) ? parsedCat : undefined;

	setHeaders({
		"cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600",
	});
	return {
		isCustomPage: false as const,
		customPage: null,
		isVideos: false as const,
		route,
		entries,
		category,
		categories,
		categoryLabels,
	};
};
