import { fetchFlowSite } from "#lib/server/flow-api";
import { SITE } from "#lib/shared/site";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async () => {
	const site = await fetchFlowSite();
	const siteUrl = (site.content.seo.siteUrl || SITE.url).replace(/\/+$/, "");
	const allowRobots = site.content.seo.robotsAllow;

	const body = allowRobots
		? `User-agent: *
Allow: /
Disallow: /admin
Disallow: /login
Disallow: /api/

Sitemap: ${siteUrl}/sitemap.xml
`
		: `User-agent: *
Disallow: /
`;
	return new Response(body, {
		headers: {
			"content-type": "text/plain; charset=utf-8",
			"cache-control": "public, max-age=3600",
		},
	});
};
