import { error } from "@sveltejs/kit";
import { fetchFlowLabFeed, fetchFlowSite } from "#lib/server/flow-api";
import { labCategorySchema } from "#lib/shared/schemas";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ params, url, setHeaders }) => {
	const site = await fetchFlowSite();
	const route = site.routes.find((r) => r.slug === params.section);
	if (!route) throw error(404, "Page not found");

	const rawCat = url.searchParams.get("category");
	const parsedCat = rawCat ? labCategorySchema.safeParse(rawCat).data : undefined;
	const { entries, categories } = await fetchFlowLabFeed({ route: route.id });
	const category = parsedCat && categories.some((c) => c.id === parsedCat) ? parsedCat : undefined;

	setHeaders({
		"cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600",
	});
	return { route, entries, category, categories };
};
