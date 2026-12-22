import { fetchFlowSite } from "#lib/server/flow-api";
import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = async ({ setHeaders }) => {
	const site = await fetchFlowSite();
	setHeaders({
		"cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600",
	});
	return {
		navLinks: site.navLinks,
		routes: site.routes,
	};
};
