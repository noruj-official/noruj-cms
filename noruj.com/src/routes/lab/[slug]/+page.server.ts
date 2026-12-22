import { error } from "@sveltejs/kit";
import { fetchFlowLabEntryBySlug } from "#lib/server/flow-api";
import { renderMarkdown } from "#lib/server/markdown";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ params, setHeaders }) => {
	const found = await fetchFlowLabEntryBySlug(params.slug);
	if (!found) throw error(404, "Post not found");
	setHeaders({
		"cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600",
	});
	return {
		entry: found.entry,
		categoryLabel: found.categoryLabel,
		html: renderMarkdown(found.entry.bodyMd),
	};
};
