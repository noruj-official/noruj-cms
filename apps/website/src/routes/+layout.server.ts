import { error } from "@sveltejs/kit";
import { matchesPreview } from "#ui/preview-path.js";
import { getCmsBaseUrl } from "#lib/server/cms-url";
import { fetchCmsSite, fetchCmsSitePage, sanitizeSitePageRecord, type SiteRouteItem } from "#lib/server/cms-api";
import { youtubeIdentity } from "#lib/server/site-display";
import { CUSTOM_CHROME_SLUGS } from "#ui/custom-blocks.js";
import type { LayoutServerLoad } from "./$types";

async function loadPreview(url: URL, videoSlug: string, routes: SiteRouteItem[]) {
	const token = url.searchParams.get("preview");
	// Collection entry previews have their own two-segment loaders.
	if (!token || url.pathname.split("/").filter(Boolean).length > 1) return null;
	const res = await fetch(getCmsBaseUrl() + "/api/public/preview?token=" + encodeURIComponent(token), {
		signal: AbortSignal.timeout(4000), cache: "no-store",
	}).catch(() => null);
	if (!res || res.status >= 500) error(502, "Preview service unavailable");
	if (!res.ok) error(403, "Invalid or expired preview");
	const payload = await res.json() as { kind?: string; page?: unknown };
	const page = sanitizeSitePageRecord(payload.page, routes);
	if (!page || !matchesPreview(payload.kind, page.slug, url.pathname, videoSlug)) error(404, "Preview does not match this page");
	return page;
}

export const load: LayoutServerLoad = async ({ locals, url }) => {
	const site = locals.site ?? (await fetchCmsSite());
	const [customHeader, customFooter, previewPage] = await Promise.all([
		site.customHeader !== undefined
			? Promise.resolve(site.customHeader)
			: fetchCmsSitePage("_header", site.routes).catch(() => null),
		site.customFooter !== undefined
			? Promise.resolve(site.customFooter)
			: fetchCmsSitePage("_footer", site.routes).catch(() => null),
		loadPreview(url, site.youtube.routeSlug, site.routes),
	]);
	const { youtubeHandle, youtubeUrl } = youtubeIdentity(site.youtube.channelHandle, site.content.social.youtube);
	const social = { ...site.content.social, youtube: youtubeUrl };
	const home = { ...site.content.home };
	if (youtubeUrl && !home.startHereHref) home.startHereHref = youtubeUrl;
	if (home.secondaryCtaHref === "/videos" && site.youtube.enabled) {
		home.secondaryCtaHref = `/${site.youtube.routeSlug}`;
	}
	const navLinks = [...site.navLinks];
	const existingHrefs = new Set(navLinks.map((link) => link.href));
	const navPages = [...site.pages]
		.filter(
			(p) =>
				p.status === "published" &&
				p.showInNav &&
				p.slug &&
				p.slug !== "home" &&
				!CUSTOM_CHROME_SLUGS.has(p.slug),
		)
		.sort((a, b) => a.sortOrder - b.sortOrder);
	const navRoutes = [...site.routes]
		.filter((r) => r.kind === "collection" && r.visibleInNav && r.slug)
		.sort((a, b) => a.sortOrder - b.sortOrder);
	for (const r of navRoutes) {
		const href = `/${r.slug}`;
		if (existingHrefs.has(href)) continue;
		existingHrefs.add(href);
		navLinks.push({ href, label: r.label });
	}
	for (const p of navPages) {
		const href = `/${p.slug}`;
		if (existingHrefs.has(href)) continue;
		existingHrefs.add(href);
		navLinks.push({ href, label: p.title });
	}
	return {
		navLinks,
		routes: site.routes,
		categories: site.categories,
		categoryLabels: site.categoryLabels,
		theme: site.theme,
		youtube: site.youtube,
		youtubeHandle,
		youtubeUrl,
		siteContent: { ...site.content, social, home },
		brand: site.content.brand,
		seo: site.content.seo,
		social,
		header: site.content.header,
		footer: site.content.footer,
		previewPage,
		customHeader: previewPage?.slug === "_header" ? previewPage : customHeader,
		customFooter: previewPage?.slug === "_footer" ? previewPage : customFooter,
	};
};
