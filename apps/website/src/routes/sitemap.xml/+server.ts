import { journal } from "#lib/shared/journal";
import { fetchCmsSite, fetchCmsSitemap } from "#lib/server/cms-api";
import { escapeXml, getEntryPath, getEntryRouteSlug } from "#lib/shared/seo";
import { SITE } from "#lib/shared/site";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async () => {
	const [site, sitemap] = await Promise.all([fetchCmsSite(), fetchCmsSitemap()]);
	const siteUrl = (site.content.seo.siteUrl || SITE.url).replace(/\/+$/, "");
	const { routes, entries, pages } = sitemap;

	const latestByRoute = new Map<string, Date>();
	let globalLatest: Date | undefined;
	for (const entry of entries) {
		if (!globalLatest || entry.updatedAt > globalLatest) globalLatest = entry.updatedAt;
		const prev = latestByRoute.get(getEntryRouteSlug(entry));
		if (!prev || entry.updatedAt > prev) latestByRoute.set(getEntryRouteSlug(entry), entry.updatedAt);
	}

	const staticRoutes: Array<{ path: string; priority: string; changefreq: string; lastmod?: Date }> = [
		{ path: "/", priority: "1.0", changefreq: "weekly", lastmod: globalLatest },
	];

	if (site.routes.length > 0) {
		for (const route of site.routes) {
			if (route.kind !== "builtin" || !route.visibleInNav) continue;
			const normalizedSlug = route.slug.trim().replace(/^\/+/, "");
			const path = normalizedSlug ? `/${normalizedSlug}` : "/";
			if (path === "/") continue;
			const key = route.id || normalizedSlug;
			staticRoutes.push({
				path,
				priority: key === "studio" || key === "lab" ? "0.9" : key === "about" ? "0.7" : "0.8",
				changefreq: key === "studio" || key === "lab" || key === "videos" ? "daily" : key === "about" ? "monthly" : "weekly",
				lastmod: key === "studio" || key === "lab" ? (latestByRoute.get(normalizedSlug) ?? globalLatest) : latestByRoute.get(normalizedSlug),
			});
		}
	} else {
		staticRoutes.push(
			{ path: "/" + journal.slug, priority: "0.9", changefreq: "daily", lastmod: latestByRoute.get(journal.slug) ?? globalLatest },
			{ path: "/videos", priority: "0.8", changefreq: "daily" },
			{ path: "/about", priority: "0.7", changefreq: "monthly" },
		);
	}

	const seenPaths = new Set(staticRoutes.map((r) => r.path));
	const dynamicRoutes: Array<{ path: string; priority: string; changefreq: string; lastmod?: Date }> = [];
	for (const route of routes) {
		const path = `/${route.slug}`;
		if (seenPaths.has(path) || route.kind === "builtin") continue;
		seenPaths.add(path);
		dynamicRoutes.push({
			path,
			priority: route.visibleInNav ? "0.8" : "0.6",
			changefreq: "weekly",
			lastmod: latestByRoute.get(route.slug),
		});
	}

	const pageRoutes: Array<{ path: string; priority: string; changefreq: string; lastmod?: Date }> = [];
	for (const page of pages) {
		const normalizedSlug = page.slug.trim().replace(/^\/+/, "");
		if (!normalizedSlug || normalizedSlug === "home") continue;
		const path = `/${normalizedSlug}`;
		if (seenPaths.has(path)) continue;
		seenPaths.add(path);
		pageRoutes.push({
			path,
			priority: "0.8",
			changefreq: "weekly",
			lastmod: page.updatedAt,
		});
	}

	const urlNode = (loc: string, opts: { lastmod?: Date; changefreq: string; priority: string }) => {
		const lastmod = opts.lastmod ? `<lastmod>${opts.lastmod.toISOString()}</lastmod>` : "";
		return `  <url><loc>${escapeXml(loc)}</loc>${lastmod}<changefreq>${opts.changefreq}</changefreq><priority>${opts.priority}</priority></url>`;
	};

	const urls = [
		...staticRoutes.map((r) => urlNode(`${siteUrl}${r.path}`, r)),
		...dynamicRoutes.map((r) => urlNode(`${siteUrl}${r.path}`, r)),
		...pageRoutes.map((r) => urlNode(`${siteUrl}${r.path}`, r)),
		...entries.map((entry) =>
			urlNode(`${siteUrl}${getEntryPath(entry)}`, {
				lastmod: entry.updatedAt,
				changefreq: "monthly",
				priority: "0.8",
			}),
		),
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
