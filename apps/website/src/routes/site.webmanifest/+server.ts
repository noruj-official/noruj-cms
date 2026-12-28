import { fetchCmsSite } from "#lib/server/cms-api";
import { SITE } from "#lib/shared/site";
import type { RequestHandler } from "./$types";

function inferIconType(url: string): string {
	const clean = url.split("?")[0]?.toLowerCase() ?? "";
	if (clean.endsWith(".svg")) return "image/svg+xml";
	if (clean.endsWith(".png")) return "image/png";
	if (clean.endsWith(".webp")) return "image/webp";
	if (clean.endsWith(".ico")) return "image/x-icon";
	return "image/png";
}

export const GET: RequestHandler = async ({ locals }) => {
	const site = locals.site ?? (await fetchCmsSite());
	const isDark = site.theme.defaultMode === "dark";
	const themeColor = isDark ? "#111112" : "#faf9f5";
	const name = site.content.brand.name || SITE.name;
	const shortName = site.content.brand.shortName || name;
	const description =
		site.content.seo.description || site.content.brand.tagline || SITE.description;
	const faviconUrl = site.content.brand.faviconUrl?.trim() || "/favicon.svg";
	const faviconType = inferIconType(faviconUrl);

	const icons: Array<{ src: string; sizes: string; type: string }> = [
		{
			src: faviconUrl,
			sizes: faviconType === "image/svg+xml" ? "any" : "32x32",
			type: faviconType,
		},
		{
			src: "/apple-touch-icon.png",
			sizes: "180x180",
			type: "image/png",
		},
	];

	if (faviconUrl !== "/favicon.png") {
		icons.push({
			src: "/favicon.png",
			sizes: "32x32",
			type: "image/png",
		});
	}

	const manifest = {
		name,
		short_name: shortName,
		description,
		start_url: "/",
		display: "standalone",
		background_color: themeColor,
		theme_color: themeColor,
		icons,
	};

	return new Response(JSON.stringify(manifest, null, "\t"), {
		headers: {
			"content-type": "application/manifest+json; charset=utf-8",
			"cache-control": "public, max-age=3600",
		},
	});
};
