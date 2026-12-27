import { error, redirect } from "@sveltejs/kit";
import { fetchFlowLabEntryBySlug } from "#lib/server/flow-api";
import { renderMarkdown } from "#lib/server/markdown";
import { getEntryPath, getEntryRouteSlug } from "#lib/shared/seo";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ params, setHeaders, parent }) => {
	const [{ routes }, found] = await Promise.all([
		parent(),
		fetchFlowLabEntryBySlug(params.slug),
	]);
	const route = routes.find((r) => r.slug === params.section);
	if (!route || !found) throw error(404, "Post not found");

	const canonicalSlug = getEntryRouteSlug(found.entry);
	if (canonicalSlug !== route.slug) {
		redirect(308, getEntryPath(found.entry));
	}

	setHeaders({
		"cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600",
	});
	return {
		route,
		entry: found.entry,
		categoryLabel: found.categoryLabel,
		html: renderMarkdown(found.entry.bodyMd),
	};
};
