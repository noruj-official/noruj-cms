import { resolveAliasHref } from "#lib/shared/collections";
import { error } from "@sveltejs/kit";
import { getCmsBaseUrl } from "#lib/server/cms-url";
import type { LabEntrySummary, LabEntryView, SitemapEntry } from "#lib/server/studio";
import {
	DEFAULT_TAXONOMY_LABELS,
	NAV_LINKS,
	sanitizeSiteContent,
	type CategoryItem,
	type SiteContent,
	type TaxonomyLabels,
} from "#lib/shared/site";

export interface SiteRouteItem {
	id: string;
	slug: string;
	label: string;
	description: string;
	kind: "collection" | "page" | "builtin";
	icon: string;
	sortOrder: number;
	visibleInNav: boolean;
	layout?: "grid" | "list";
	showCategoryFilters?: boolean;
	previousSlugs?: string[];
	postCount?: number;
}

export interface SiteRedirectRule {
	fromPath: string;
	toPath: string;
	statusCode: 301 | 302 | 308;
}

export interface NavLinkItem {
	href: string;
	label: string;
}

export function toSafeDate(value: Date | string | number | null | undefined, fallback?: Date): Date {
	if (value === null || value === undefined || value === "") return fallback ?? new Date();
	const ts = value instanceof Date ? value : new Date(value);
	return Number.isNaN(ts.getTime()) ? (fallback ?? new Date()) : ts;
}

export type RawDates = {
	publishedAt: Date | string | number | null;
	createdAt?: Date | string | number | null;
	updatedAt?: Date | string | number | null;
};

export function hydrateDates<T extends RawDates>(
	entry: T,
): Omit<T, "publishedAt" | "createdAt" | "updatedAt"> & {
	publishedAt: Date;
	createdAt?: Date;
	updatedAt?: Date;
} {
	const publishedAt = toSafeDate(entry.publishedAt);
	const createdAt = entry.createdAt != null ? toSafeDate(entry.createdAt, publishedAt) : undefined;
	const updatedAt = entry.updatedAt != null ? toSafeDate(entry.updatedAt, publishedAt) : publishedAt;
	return { ...entry, publishedAt, createdAt, updatedAt };
}

import {
	DEFAULT_SITE_TEMPLATE,
	isSiteTemplate,
	type SiteTemplateId,
} from "#ui/templates.js";
import {
	sanitizeCspPolicy,
	sanitizePermissionsPolicy,
	type PublicIntegrationPolicy
} from "#ui/integrations.js";
import {
	sanitizePageBlocks,
	sanitizePageSeo,
	type SitePageRecord,
	type SitePageSummary,
} from "#ui/blocks.js";

import { sanitizeDesignTokens, type SiteDesignTokens } from "#ui/theme.js";

export type SiteThemeAccent = "terracotta" | "blue" | "emerald" | "violet" | "amber" | "rose";
export type SiteThemeMode = "system" | "light" | "dark";

export interface SiteThemeConfig {
	accent: SiteThemeAccent;
	defaultMode: SiteThemeMode;
	template: SiteTemplateId;
	designTokens?: SiteDesignTokens;
}

const VALID_THEME_ACCENTS = new Set<string>(["terracotta", "blue", "emerald", "violet", "amber", "rose"]);
function sanitizeTaxonomyLabels(raw?: Partial<TaxonomyLabels> | null): TaxonomyLabels {
	return {
		singular: raw?.singular?.trim() || DEFAULT_TAXONOMY_LABELS.singular,
		plural: raw?.plural?.trim() || DEFAULT_TAXONOMY_LABELS.plural,
	};
}

function resolveBrandAssetUrl(url: string, baseUrl: string): string {
	const trimmed = url.trim();
	if (!trimmed) return "";
	if (trimmed.startsWith("/api/public/brand-assets/")) {
		return `${baseUrl}${trimmed}`;
	}
	return trimmed;
}

function resolveSiteContentAssets(content: SiteContent, baseUrl: string): SiteContent {
	return {
		...content,
		brand: {
			...content.brand,
			logoUrl: resolveBrandAssetUrl(content.brand.logoUrl, baseUrl),
			logoDarkUrl: resolveBrandAssetUrl(content.brand.logoDarkUrl, baseUrl),
			faviconUrl: resolveBrandAssetUrl(content.brand.faviconUrl, baseUrl),
			ogImageUrl: resolveBrandAssetUrl(content.brand.ogImageUrl, baseUrl),
		},
	};
}

function toSafeTimestamp(value: unknown, fallback?: number): number {
	if (typeof value === "number" && Number.isFinite(value)) return value;
	if (typeof value === "string" && value.trim()) {
		const parsed = Date.parse(value);
		if (!Number.isNaN(parsed)) return parsed;
	}
	return fallback ?? Date.now();
}

function sanitizeSitePageSummary(raw: unknown): SitePageSummary | null {
	if (!raw || typeof raw !== "object") return null;
	const obj = raw as Record<string, unknown>;
	const slug = typeof obj.slug === "string" ? obj.slug.trim() : "";
	const title = typeof obj.title === "string" ? obj.title.trim() : "";
	if (!slug || !title) return null;
	const updatedAt = toSafeTimestamp(obj.updatedAt);
	const publishedAt =
		obj.publishedAt === null || obj.publishedAt === undefined || obj.publishedAt === ""
			? null
			: toSafeTimestamp(obj.publishedAt, updatedAt);
	return {
		isSystem: obj.isSystem === true,
		id: typeof obj.id === "string" && obj.id.trim() ? obj.id.trim() : slug,
		slug,
		title,
		description: typeof obj.description === "string" ? obj.description : "",
		status: obj.status === "draft" ? "draft" : "published",
		showInNav: Boolean(obj.showInNav),
		sortOrder: typeof obj.sortOrder === "number" && Number.isFinite(obj.sortOrder) ? obj.sortOrder : 0,
		updatedAt,
		publishedAt,
		blockCount: typeof obj.blockCount === "number" && Number.isFinite(obj.blockCount) ? obj.blockCount : 0,
		seo: sanitizePageSeo(obj.seo),
	};
}

export function sanitizeSitePageRecord(raw: unknown, routes: SiteRouteItem[] = []): SitePageRecord | null {
	const summary = sanitizeSitePageSummary(raw);
	if (!summary || !raw || typeof raw !== "object") return null;
	const obj = raw as Record<string, unknown>;
	const blocks = sanitizePageBlocks(obj.blocks);
	if (routes.length > 0) {
		for (const block of blocks) {
			if (block.type === "hero" || block.type === "header" || block.type === "cta") {
				if ("primaryHref" in block && typeof block.primaryHref === "string") {
					block.primaryHref = resolveAliasHref(block.primaryHref, routes);
				}
				if ("secondaryHref" in block && typeof block.secondaryHref === "string") {
					block.secondaryHref = resolveAliasHref(block.secondaryHref, routes);
				}
			}
			if (block.type === "header" || block.type === "footer") {
				const links = block.type === "header" ? block.navItems : block.columns.flatMap((column) => column.links);
				for (const link of links) link.href = resolveAliasHref(link.href, routes);
			}
		}
	}
	return {
		...summary,
		blocks,
		blockCount: blocks.length,
		createdAt: toSafeTimestamp(obj.createdAt, summary.updatedAt),
	};
}

export type CmsSiteData = {
	routes: SiteRouteItem[];
	navLinks: NavLinkItem[];
	pages: SitePageSummary[];
	categories: CategoryItem[];
	categoryLabels: TaxonomyLabels;
	theme: SiteThemeConfig;
	youtube: { enabled: boolean; channelHandle: string; routeSlug: string };
	content: SiteContent;
	redirects: SiteRedirectRule[];
	integrations: PublicIntegrationPolicy[];
	customHeader?: SitePageRecord | null;
	customFooter?: SitePageRecord | null;
};

export async function fetchCmsSite(): Promise<CmsSiteData> {
	const baseUrl = getCmsBaseUrl();
	try {
		const res = await fetch(`${baseUrl}/api/public/site`, {
			cache: "no-store",
			signal: AbortSignal.timeout(4000),
		});
		if (!res.ok) throw new Error(`CMS Site API ${res.status}`);
		const data = (await res.json()) as {
			routes?: SiteRouteItem[];
			navRoutes?: SiteRouteItem[];
			pages?: unknown[];
			categories?: CategoryItem[];
			categoryLabels?: Partial<TaxonomyLabels>;
			theme?: { accent?: string; defaultMode?: string; template?: string; designTokens?: unknown };
			youtube?: { enabled?: boolean; channelHandle?: string; routeSlug?: string };
			content?: unknown;
			redirects?: SiteRedirectRule[];
			integrations?: unknown;
			customHeader?: unknown;
			customFooter?: unknown;
		};
		const routes = data.routes ?? [];
		// Navigation is strictly driven by CMS-managed Pages (status: published, showInNav: true)
		// appended in +layout.server.ts, plus custom links configured on Global Header (_header).
		const navLinks: NavLinkItem[] = [{ href: "/", label: "Home" }];
		const pages = Array.isArray(data.pages)
			? data.pages.map(sanitizeSitePageSummary).filter((p): p is SitePageSummary => p !== null)
			: [];
		const accent: SiteThemeAccent =
			data.theme?.accent && VALID_THEME_ACCENTS.has(data.theme.accent)
				? (data.theme.accent as SiteThemeAccent)
				: "terracotta";
		const defaultMode: SiteThemeMode =
			data.theme?.defaultMode === "light" || data.theme?.defaultMode === "dark" || data.theme?.defaultMode === "system"
				? data.theme.defaultMode
				: "system";
		const template: SiteTemplateId = isSiteTemplate(data.theme?.template)
			? data.theme.template
			: DEFAULT_SITE_TEMPLATE;
		const rawContent = resolveSiteContentAssets(sanitizeSiteContent(data.content), baseUrl);
		const content: SiteContent =
			routes.length > 0
				? {
						...rawContent,
						header: {
							...rawContent.header,
							ctaHref: resolveAliasHref(rawContent.header.ctaHref, routes),
							secondaryHref: resolveAliasHref(rawContent.header.secondaryHref, routes),
							announcementHref: resolveAliasHref(rawContent.header.announcementHref, routes),
						},
						footer: {
							...rawContent.footer,
							links: rawContent.footer.links.map((link) => ({
								...link,
								href: resolveAliasHref(link.href, routes),
							})),
						},
						home: {
							...rawContent.home,
							primaryCtaHref: resolveAliasHref(rawContent.home.primaryCtaHref, routes),
							secondaryCtaHref: resolveAliasHref(rawContent.home.secondaryCtaHref, routes),
							startHereHref: resolveAliasHref(rawContent.home.startHereHref, routes),
						},
					}
				: rawContent;
		const redirects = Array.isArray(data.redirects)
			? data.redirects.filter(
					(r): r is SiteRedirectRule =>
						Boolean(r) &&
						typeof r.fromPath === "string" &&
						typeof r.toPath === "string" &&
						(r.statusCode === 301 || r.statusCode === 302 || r.statusCode === 308),
				)
			: [];
		const ytEnabled = typeof data.youtube?.enabled === "boolean" ? data.youtube.enabled : true;
		const ytRouteSlug = data.youtube?.routeSlug?.trim().toLowerCase().replace(/^\/+|\/+$/g, "") || "videos";
		return {
			routes,
			navLinks,
			pages,
			categories: data.categories ?? [],
			categoryLabels: sanitizeTaxonomyLabels(data.categoryLabels),
			theme: {
				accent,
				defaultMode,
				template,
				designTokens: sanitizeDesignTokens(data.theme?.designTokens),
			},
			youtube: {
				enabled: ytEnabled,
				channelHandle: data.youtube?.channelHandle?.trim() || "",
				routeSlug: ytRouteSlug,
			},
			content,
			redirects,
			integrations: Array.isArray(data.integrations)
				? data.integrations
						.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
						.map((item) => ({
							id: typeof item.id === "string" ? item.id : "",
							version: typeof item.version === "string" ? item.version : "1.0.0",
							csp: sanitizeCspPolicy(item.csp),
							permissionsPolicy: sanitizePermissionsPolicy(item.permissionsPolicy),
							publicRoutes: Array.isArray(item.publicRoutes)
								? item.publicRoutes.filter((r): r is string => typeof r === "string" && r.startsWith("/"))
								: [],
						}))
						.filter((item) => Boolean(item.id))
				: [],
			...(data.customHeader !== undefined
				? { customHeader: data.customHeader === null ? null : sanitizeSitePageRecord(data.customHeader, routes) }
				: {}),
			...(data.customFooter !== undefined
				? { customFooter: data.customFooter === null ? null : sanitizeSitePageRecord(data.customFooter, routes) }
				: {}),
		};
	} catch (cause) {
		console.error("[website] CMS site configuration unavailable", cause instanceof Error ? cause.name : "unknown");
		error(503, "Site configuration is temporarily unavailable.");
	}
}

export async function fetchCmsSitePages(): Promise<SitePageSummary[]> {
	try {
		const res = await fetch(`${getCmsBaseUrl()}/api/public/pages`, {
			signal: AbortSignal.timeout(4000),
		});
		if (!res.ok) return [];
		const data = (await res.json()) as { pages?: unknown[] } | unknown[];
		const list = Array.isArray(data) ? data : Array.isArray(data.pages) ? data.pages : [];
		return list.map(sanitizeSitePageSummary).filter((p): p is SitePageSummary => p !== null);
	} catch {
		return [];
	}
}

export async function fetchCmsSitePage(slug: string, routes: SiteRouteItem[] = []): Promise<SitePageRecord | null> {
	const cleanSlug = slug.trim();
	if (!cleanSlug) return null;
	let res: Response;
	try {
		res = await fetch(
			`${getCmsBaseUrl()}/api/public/pages/${encodeURIComponent(cleanSlug)}`,
			{ cache: "no-store", signal: AbortSignal.timeout(4000) },
		);
	} catch (cause) {
		console.error("[website] CMS page fetch failed", cause instanceof Error ? cause.name : "unknown");
		error(503, "Content service is temporarily unavailable.");
	}
	if (res.status === 404) return null;
	if (!res.ok) {
		console.error(`[website] CMS page fetch returned ${res.status} for slug "${cleanSlug}"`);
		error(503, "Content service is temporarily unavailable.");
	}
	const data = (await res.json()) as { page?: unknown } | Record<string, unknown>;
	const rawPage =
		data && typeof data === "object" && "page" in data ? (data as { page?: unknown }).page : data;
	return sanitizeSitePageRecord(rawPage, routes);
}

export async function fetchCmsStudioFeed(opts: {
	category?: string;
	route?: string;
	limit?: number;
	offset?: number;
} = {}): Promise<{
	entries: LabEntrySummary[];
	categories: CategoryItem[];
	categoryLabels: TaxonomyLabels;
}> {
	try {
		const url = new URL(`${getCmsBaseUrl()}/api/public/studio`);
		if (opts.category) url.searchParams.set("category", opts.category);
		if (opts.route) url.searchParams.set("route", opts.route);
		if (opts.limit) url.searchParams.set("limit", String(opts.limit));
		if (opts.offset) url.searchParams.set("offset", String(opts.offset));
		const res = await fetch(url.toString(), { signal: AbortSignal.timeout(4000) });
		if (!res.ok) throw new Error(`CMS API ${res.status}`);
		const data = (await res.json()) as {
			entries?: Array<
				Omit<LabEntrySummary, "publishedAt" | "createdAt" | "updatedAt"> & RawDates
			>;
			categories?: CategoryItem[];
			categoryLabels?: Partial<TaxonomyLabels>;
		};
		return {
			entries: (data.entries ?? []).map(hydrateDates),
			categories: data.categories ?? [],
			categoryLabels: sanitizeTaxonomyLabels(data.categoryLabels),
		};
	} catch {
		return {
			entries: [],
			categories: [],
			categoryLabels: { ...DEFAULT_TAXONOMY_LABELS },
		};
	}
}

export async function fetchCmsStudioEntryBySlug(
	slug: string,
): Promise<{ entry: LabEntryView; html?: string; categoryLabel?: string } | null> {
	let res: Response;
	try {
		res = await fetch(
			`${getCmsBaseUrl()}/api/public/studio/${encodeURIComponent(slug)}`,
			{ signal: AbortSignal.timeout(4000) },
		);
	} catch (cause) {
		console.error("[website] CMS studio entry fetch failed", cause instanceof Error ? cause.name : "unknown");
		error(503, "Content service is temporarily unavailable.");
	}
	if (res.status === 404) return null;
	if (!res.ok) {
		console.error(`[website] CMS studio entry fetch returned ${res.status} for slug "${slug}"`);
		error(503, "Content service is temporarily unavailable.");
	}
	const data = (await res.json()) as {
		entry: Omit<LabEntryView, "publishedAt" | "createdAt" | "updatedAt"> & RawDates;
		html?: string;
		categoryLabel?: string;
	};
	return {
		entry: hydrateDates(data.entry),
		html: typeof data.html === "string" ? data.html : "",
		categoryLabel: data.categoryLabel,
	};
}

export async function fetchCmsSitemap(): Promise<{
	routes: SiteRouteItem[];
	entries: SitemapEntry[];
	pages: Array<{ slug: string; updatedAt: Date }>;
}> {
	try {
		const res = await fetch(`${getCmsBaseUrl()}/api/public/sitemap`, {
			signal: AbortSignal.timeout(4000),
		});
		if (!res.ok) throw new Error(`CMS Sitemap API ${res.status}`);
		const data = (await res.json()) as {
			routes?: SiteRouteItem[];
			entries?: Array<
				Omit<SitemapEntry, "publishedAt" | "updatedAt"> & {
					publishedAt: Date | string | number | null;
					updatedAt: Date | string | number | null;
				}
			>;
			pages?: Array<{ slug?: string; updatedAt?: Date | string | number | null }>;
		};
		const pages = Array.isArray(data.pages)
			? data.pages
					.filter((p): p is { slug: string; updatedAt?: Date | string | number | null } =>
						Boolean(p && typeof p.slug === "string" && p.slug.trim()),
					)
					.map((p) => ({
						slug: p.slug.trim(),
						updatedAt: toSafeDate(p.updatedAt),
					}))
			: [];
		return {
			routes: data.routes ?? [],
			entries: (data.entries ?? []).map((e) => {
				const publishedAt = toSafeDate(e.publishedAt);
				const updatedAt = toSafeDate(e.updatedAt, publishedAt);
				return {
					...e,
					routeSlug: e.routeSlug || e.routeId || "studio",
					publishedAt,
					updatedAt,
				};
			}),
			pages,
		};
	} catch {
		const { entries } = await fetchCmsStudioFeed({ limit: 200 });
		return {
			routes: [],
			entries: entries.map((e) => ({
				slug: e.slug,
				routeId: e.routeId ?? "studio",
				routeSlug: e.routeSlug || e.routeId || "studio",
				title: e.title,
				summary: e.summary,
				category: e.category,
				coverUrl: e.coverUrl,
				publishedAt: e.publishedAt,
				updatedAt: e.updatedAt ?? e.publishedAt,
			})),
			pages: [],
		};
	}
}
