import { fetchFlowLabFeed } from "#lib/server/flow-api";
import { SITE } from "#lib/shared/site";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async () => {
	const { entries } = await fetchFlowLabFeed();
	const staticRoutes = [
		{ path: "", priority: "1.0", changefreq: "weekly" },
		{ path: "/lab", priority: "0.9", changefreq: "daily" },
		{ path: "/videos", priority: "0.8", changefreq: "daily" },
		{ path: "/about", priority: "0.7", changefreq: "monthly" },
	];

	const urls = [
		...staticRoutes.map(
			(r) => `<url><loc>${SITE.url}${r.path}</loc><changefreq>${r.changefreq}</changefreq><priority>${r.priority}</priority></url>`,
		),
		...entries.map((entry) => {
			return `<url><loc>${SITE.url}/lab/${entry.slug}</loc><lastmod>${entry.publishedAt.toISOString()}</lastmod><changefreq>monthly</changefreq><priority>0.8</priority></url>`;
		}),
	];

	const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>`;

	return new Response(xml, {
		headers: {
			"content-type": "application/xml; charset=utf-8",
			"cache-control": "public, max-age=3600, stale-while-revalidate=86400",
		},
	});
};
