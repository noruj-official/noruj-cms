import { error } from "@sveltejs/kit";
import { fetchFlowLabFeed } from "#lib/server/flow-api";
import { labCategorySchema } from "#lib/shared/schemas";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ url, setHeaders, locals }) => {
	const integrations = locals.site?.integrations;
	if (Array.isArray(integrations) && integrations.length > 0 && !integrations.some((i) => i.id === "lab-publisher")) {
		throw error(404, "Lab page is disabled.");
	}
	const rawCat = url.searchParams.get("category");
	const parsedCat = rawCat ? labCategorySchema.safeParse(rawCat).data : undefined;
	const { entries, categories, categoryLabels } = await fetchFlowLabFeed();
	const category = parsedCat && categories.some((c) => c.id === parsedCat) ? parsedCat : undefined;
	setHeaders({
		"cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600",
	});
	return { entries, category, categories, categoryLabels };
};
