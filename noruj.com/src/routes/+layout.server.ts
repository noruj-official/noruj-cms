import { fetchFlowSite } from "#lib/server/flow-api";
import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = async () => {
	const site = await fetchFlowSite();
	return {
		navLinks: site.navLinks,
		routes: site.routes,
		categoryLabels: site.categoryLabels,
		theme: site.theme,
	};
};
