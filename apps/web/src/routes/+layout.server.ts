import { fetchFlowSite } from "#lib/server/flow-api";
import { YOUTUBE_CHANNEL_HANDLE } from "#lib/shared/site";
import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = async ({ locals }) => {
	const site = locals.site ?? (await fetchFlowSite());
	const rawHandle = site.youtube.channelHandle?.trim() || "";
	const youtubeHandle = rawHandle || YOUTUBE_CHANNEL_HANDLE;
	const youtubeUrl = rawHandle
		? `https://www.youtube.com/${rawHandle.startsWith("@") ? rawHandle : `@${rawHandle}`}`
		: site.content.social.youtube ||
			(YOUTUBE_CHANNEL_HANDLE
				? `https://www.youtube.com/${YOUTUBE_CHANNEL_HANDLE.startsWith("@") ? YOUTUBE_CHANNEL_HANDLE : `@${YOUTUBE_CHANNEL_HANDLE}`}`
				: "https://www.youtube.com");
	const navLinks = [...site.navLinks];
	const existingHrefs = new Set(navLinks.map((link) => link.href));
	const navPages = [...site.pages]
		.filter((p) => p.status === "published" && p.showInNav && p.slug && p.slug !== "home" && p.slug !== "about")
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
		siteContent: site.content,
		brand: site.content.brand,
		seo: site.content.seo,
		social: site.content.social,
		header: site.content.header,
		footer: site.content.footer,
	};
};
