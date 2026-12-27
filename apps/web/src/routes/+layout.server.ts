import { fetchFlowSite, fetchFlowSitePage } from "#lib/server/flow-api";
import { youtubeIdentity } from "#lib/server/site-display";
import { CUSTOM_CHROME_SLUGS } from "#ui/custom-blocks.js";
import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = async ({ locals }) => {
	const site = locals.site ?? (await fetchFlowSite());
	const [customHeader, customFooter] = await Promise.all([
		fetchFlowSitePage("_header").catch(() => null),
		fetchFlowSitePage("_footer").catch(() => null),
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
				p.slug !== "about" &&
				!CUSTOM_CHROME_SLUGS.has(p.slug),
		)
		.sort((a, b) => a.sortOrder - b.sortOrder);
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
		customHeader,
		customFooter,
	};
};
