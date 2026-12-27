import type { SitePageRecord } from "#ui/blocks.js";

// ensureWebProject creates a published snapshot before the owner even opens the
// editor. Only an explicitly saved Builder page should override live Home fields.
export function isSeededHome(page: Pick<SitePageRecord, "slug" | "isSystem" | "createdAt" | "updatedAt" | "blocks">): boolean {
	return page.slug === "home" && page.isSystem === true && page.createdAt === page.updatedAt
		&& page.blocks[0]?.id === "home_hero";
}

export function youtubeIdentity(rawHandle: string, socialUrl: string) {
	const handle = rawHandle.trim().replace(/^@/, "");
	if (handle) {
		return { youtubeHandle: `@${handle}`, youtubeUrl: `https://www.youtube.com/@${encodeURIComponent(handle)}` };
	}
	const socialHandle = socialUrl.match(/^https?:\/\/(?:(?:www|m)\.)?youtube\.com\/(@[^/?#]+)/i);
	return { youtubeHandle: socialHandle?.[1] || "YouTube", youtubeUrl: socialUrl };
}
