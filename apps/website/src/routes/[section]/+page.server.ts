import { journal } from "#lib/shared/journal";
import { error, redirect } from "@sveltejs/kit";
import { fetchCmsStudioFeed, fetchCmsSitePage } from "#lib/server/cms-api";
import { loadVideoPageCatalog } from "#lib/server/youtube";
import { CUSTOM_CHROME_SLUGS, treeUsesLiveData } from "#ui/custom-blocks.js";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ params, url, setHeaders, parent, locals }) => {
	const { routes, youtube, siteContent, previewPage } = await parent();

	if (CUSTOM_CHROME_SLUGS.has(params.section)) {
		throw error(404, "Page not found");
	}

	if (youtube?.enabled !== false && youtube?.routeSlug && params.section === youtube.routeSlug) {
		setHeaders({
			"cache-control": "no-cache",
		});
		const [catalog, customVideosPage] = await Promise.all([
			loadVideoPageCatalog(),
			previewPage?.slug === "_videos" ? previewPage : fetchCmsSitePage("_videos").catch(() => null),
		]);
		return {
			isCustomPage: false as const,
			customPage: null,
			isVideos: true as const,
			catalog,
			customVideosPage,
			siteContent,
			route: null,
			entries: [],
			videoCatalog: null,
			category: undefined,
			categories: [],
			categoryLabels: { singular: "Category", plural: "Categories" },
		};
	}

	// The existing article also links to the retired /blog listing.
	if ((params.section === journal.id || params.section === "blog") &&
		routes.some((r) => r.id === journal.id && r.slug === journal.slug) &&
		!routes.some((r) => r.slug === params.section) &&
		!locals.site?.pages.some((p) => p.slug === params.section) && !previewPage) {
		redirect(308, "/" + journal.slug + url.search);
	}
	const route = routes.find((r) => r.slug === params.section && r.kind === "collection");
	if (!route) {
		const isStudioSlug = params.section === "studio";
		const hasCustomBlog =
			isStudioSlug && Boolean(locals.site?.pages?.some((p) => p.slug === "_blog"));
		const customPage =
			previewPage?.slug === params.section
				? previewPage
				: isStudioSlug && previewPage?.slug === "_blog"
					? previewPage
					: (await fetchCmsSitePage(params.section)) ??
						(hasCustomBlog ? await fetchCmsSitePage("_blog").catch(() => null) : null);
		if (customPage) {
			const needsVideos = customPage.blocks.some(
				(b) => !b.hidden && b.type === "custom" && treeUsesLiveData(b.nodes).videos,
			);
			const needsEntries = customPage.blocks.some(
				(b) => !b.hidden && b.type === "custom" && treeUsesLiveData(b.nodes).entries,
			);
			const [feed, videoCatalog] = await Promise.all([
				needsEntries ? fetchCmsStudioFeed({ limit: 24 }).catch(() => null) : Promise.resolve(null),
				needsVideos ? loadVideoPageCatalog() : Promise.resolve(null),
			]);
			setHeaders({
				"cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600",
			});
			return {
				isCustomPage: true as const,
				customPage,
				isVideos: false as const,
				route: null,
				entries: feed?.entries ?? [],
				videoCatalog,
				category: undefined,
				categories: feed?.categories ?? [],
				categoryLabels: feed?.categoryLabels ?? { singular: "Category", plural: "Categories" },
			};
		}
		throw error(404, "Page not found");
	}

	const integrations = locals.site?.integrations;
	if (Array.isArray(integrations) && integrations.length > 0 && !integrations.some((i) => i.id === "studio-publisher" || i.id === "lab-publisher")) {
		throw error(404, "Section is disabled.");
	}

	const rawCat = url.searchParams.get("category");
	const trimmedCat = rawCat?.trim();
	const { entries, categories, categoryLabels } = await fetchCmsStudioFeed({ route: route.id });
	const category = trimmedCat && categories.some((c) => c.id === trimmedCat) ? trimmedCat : undefined;

	setHeaders({
		"cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600",
	});
	return {
		isCustomPage: false as const,
		customPage: null,
		isVideos: false as const,
		route,
		entries,
		videoCatalog: null,
		category,
		categories,
		categoryLabels,
	};
};
