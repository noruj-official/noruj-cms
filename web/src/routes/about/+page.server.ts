import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ setHeaders, parent }) => {
	const { siteContent } = await parent();

	setHeaders({
		"cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600",
	});

	return {
		siteContent,
	};
};
