import { error } from "@sveltejs/kit";
import { fetchCmsStudioFeed, fetchCmsSitePage } from "#lib/server/cms-api";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ url, setHeaders, locals, parent }) => {
	const integrations = locals.site?.integrations;
	if (Array.isArray(integrations) && integrations.length > 0 && !integrations.some((i) => i.id === "studio-publisher" || i.id === "lab-publisher")) {
		throw error(404, "Studio page is disabled.");
	}
	const { previewPage } = await parent();
	const rawCat = url.searchParams.get("category");
	const trimmedCat = rawCat?.trim();
	const [{ entries, categories, categoryLabels }, customBlogPage] = await Promise.all([
		fetchCmsStudioFeed(),
		previewPage?.slug === "_blog" ? previewPage : fetchCmsSitePage("_blog").catch(() => null),
	]);
	const category = trimmedCat && categories.some((c) => c.id === trimmedCat) ? trimmedCat : undefined;
	setHeaders({
		"cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600",
	});
	return { entries, category, categories, categoryLabels, customBlogPage };
};
