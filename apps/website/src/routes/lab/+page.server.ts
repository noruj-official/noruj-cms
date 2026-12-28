import { error } from "@sveltejs/kit";
import { fetchFlowLabFeed, fetchFlowSitePage } from "#lib/server/flow-api";
import { labCategorySchema } from "#lib/shared/schemas";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ url, setHeaders, locals, parent }) => {
	const integrations = locals.site?.integrations;
	if (Array.isArray(integrations) && integrations.length > 0 && !integrations.some((i) => i.id === "lab-publisher")) {
		throw error(404, "Lab page is disabled.");
	}
	const { previewPage } = await parent();
	const rawCat = url.searchParams.get("category");
	const parsedCat = rawCat ? labCategorySchema.safeParse(rawCat).data : undefined;
	const [{ entries, categories, categoryLabels }, customBlogPage] = await Promise.all([
		fetchFlowLabFeed(),
		previewPage?.slug === "_blog" ? previewPage : fetchFlowSitePage("_blog").catch(() => null),
	]);
	const category = parsedCat && categories.some((c) => c.id === parsedCat) ? parsedCat : undefined;
	setHeaders({
		"cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600",
	});
	return { entries, category, categories, categoryLabels, customBlogPage };
};
