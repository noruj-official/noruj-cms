import { fetchFlowSitePage } from "#lib/server/flow-api";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ setHeaders, parent }) => {
	const [{ siteContent }, aboutPage] = await Promise.all([
		parent(),
		fetchFlowSitePage("about").catch(() => null),
	]);

	setHeaders({
		"cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600",
	});

	return {
		siteContent,
		aboutPage,
	};
};
