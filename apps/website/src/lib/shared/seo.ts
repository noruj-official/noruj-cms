import { journal } from "./journal.ts";
import { SITE } from "./site.ts";

export function escapeXml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");
}

export function toAbsoluteUrl(pathOrUrl: string, baseUrl: string = SITE.url): string {
	const trimmed = pathOrUrl.trim();
	if (!trimmed) return baseUrl;
	if (/^https?:\/\//i.test(trimmed)) return trimmed;
	const normalizedBase = baseUrl.replace(/\/+$/, "");
	const normalizedPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
	return `${normalizedBase}${normalizedPath}`;
}

export function formatCanonicalUrl(pathname: string, baseUrl: string = SITE.url): string {
	const normalizedBase = baseUrl.replace(/\/+$/, "");
	const cleanPath =
		pathname.length > 1 ? pathname.replace(/\/+$/, "") : "/";
	return cleanPath === "/" ? `${normalizedBase}/` : `${normalizedBase}${cleanPath}`;
}

export function getEntryRouteSlug(entry: { routeSlug?: string | null; routeId?: string | null }): string {
	const candidate = (entry.routeSlug || entry.routeId || "studio").trim().replace(/^\/+|\/+$/g, "");
	return !candidate || candidate === journal.id ? journal.slug : candidate;
}

export function getEntryPath(entry: { slug: string; routeSlug?: string | null; routeId?: string | null }): string {
	return `/${getEntryRouteSlug(entry)}/${entry.slug}`;
}

export function truncateDescription(text: string, maxLength = 160): string {
	const normalized = text.replace(/\s+/g, " ").trim();
	if (normalized.length <= maxLength) return normalized;
	const sliced = normalized.slice(0, maxLength - 1);
	const lastSpace = sliced.lastIndexOf(" ");
	return `${(lastSpace > maxLength * 0.6 ? sliced.slice(0, lastSpace) : sliced).trimEnd()}…`;
}

export function formatSeoTitle(
	title: string,
	options: { siteName?: string; defaultTitle?: string; titleTemplate?: string } = {},
): string {
	const siteName = options.siteName?.trim() || SITE.name;
	const defaultTitle = options.defaultTitle?.trim() || SITE.title;
	const cleanTitle = title.trim();
	if (!cleanTitle) return defaultTitle;
	if (cleanTitle === defaultTitle) return cleanTitle;
	const template = options.titleTemplate?.trim() || "{title} · {name}";
	if (template.includes("{title}") || template.includes("{name}")) {
		return template
			.replaceAll("{title}", cleanTitle)
			.replaceAll("{name}", siteName);
	}
	return `${cleanTitle} · ${siteName}`;
}
