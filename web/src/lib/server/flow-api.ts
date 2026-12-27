import { dev } from "$app/env";
import * as privateEnv from "$app/env/private";
import type { LabEntrySummary, LabEntryView, SitemapEntry } from "#lib/server/lab";
import {
	cloneDefaultSiteContent,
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

function getFlowBaseUrl(): string {
	const raw =
		(privateEnv as Record<string, string | undefined>).FLOW_API_URL ||
		(dev ? "http://localhost:5173" : "http://localhost:5173");
	return raw.replace(/\/+$/, "");
}

function toSafeDate(value: Date | string | number | null | undefined, fallback?: Date): Date {
	if (value === null || value === undefined || value === "") return fallback ?? new Date();
	const ts = value instanceof Date ? value : new Date(value);
	return Number.isNaN(ts.getTime()) ? (fallback ?? new Date()) : ts;
}

type RawDates = {
	publishedAt: Date | string | number | null;
	createdAt?: Date | string | number | null;
	updatedAt?: Date | string | number | null;
};

function hydrateDates<T extends RawDates>(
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

export type SiteThemeAccent = "terracotta" | "blue" | "emerald" | "violet" | "amber" | "rose";
export type SiteThemeMode = "system" | "light" | "dark";

export interface SiteThemeConfig {
	accent: SiteThemeAccent;
	defaultMode: SiteThemeMode;
	template: SiteTemplateId;
}

const VALID_THEME_ACCENTS = new Set<string>(["terracotta", "blue", "emerald", "violet", "amber", "rose"]);
const DEFAULT_SITE_THEME: SiteThemeConfig = {
	accent: "terracotta",
	defaultMode: "system",
	template: DEFAULT_SITE_TEMPLATE,
};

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

export async function fetchFlowSite(): Promise<{
	routes: SiteRouteItem[];
	navLinks: NavLinkItem[];
	categories: CategoryItem[];
	categoryLabels: TaxonomyLabels;
	theme: SiteThemeConfig;
	youtube: { enabled: boolean; channelHandle: string; routeSlug: string };
	content: SiteContent;
	redirects: SiteRedirectRule[];
}> {
	const baseUrl = getFlowBaseUrl();
	try {
		const res = await fetch(`${baseUrl}/api/public/site`, {
			signal: AbortSignal.timeout(4000),
		});
		if (!res.ok) throw new Error(`Flow Site API ${res.status}`);
		const data = (await res.json()) as {
			routes?: SiteRouteItem[];
			navRoutes?: SiteRouteItem[];
			categories?: CategoryItem[];
			categoryLabels?: Partial<TaxonomyLabels>;
			theme?: { accent?: string; defaultMode?: string; template?: string };
			youtube?: { enabled?: boolean; channelHandle?: string; routeSlug?: string };
			content?: unknown;
			redirects?: SiteRedirectRule[];
		};
		const routes = data.routes ?? [];
		const visible = data.navRoutes ?? routes.filter((r) => r.visibleInNav);
		const navLinks: NavLinkItem[] = [
			{ href: "/", label: "Home" },
			...visible.map((r) => ({ href: `/${r.slug}`, label: r.label })),
		];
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
		const content = resolveSiteContentAssets(sanitizeSiteContent(data.content), baseUrl);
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
			navLinks: navLinks.length > 1 ? navLinks : [...NAV_LINKS],
			categories: data.categories ?? [],
			categoryLabels: sanitizeTaxonomyLabels(data.categoryLabels),
			theme: { accent, defaultMode, template },
			youtube: {
				enabled: ytEnabled,
				channelHandle: data.youtube?.channelHandle?.trim() || "",
				routeSlug: ytRouteSlug,
			},
			content,
			redirects,
		};
	} catch {
		return {
			routes: [],
			navLinks: [...NAV_LINKS],
			categories: [],
			categoryLabels: { ...DEFAULT_TAXONOMY_LABELS },
			theme: { ...DEFAULT_SITE_THEME },
			youtube: { enabled: true, channelHandle: "", routeSlug: "videos" },
			content: cloneDefaultSiteContent(),
			redirects: [],
		};
	}
}

export async function fetchFlowLabFeed(opts: {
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
		const url = new URL(`${getFlowBaseUrl()}/api/public/lab`);
		if (opts.category) url.searchParams.set("category", opts.category);
		if (opts.route) url.searchParams.set("route", opts.route);
		if (opts.limit) url.searchParams.set("limit", String(opts.limit));
		if (opts.offset) url.searchParams.set("offset", String(opts.offset));
		const res = await fetch(url.toString(), { signal: AbortSignal.timeout(4000) });
		if (!res.ok) throw new Error(`Flow API ${res.status}`);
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

export async function fetchFlowLabEntryBySlug(
	slug: string,
): Promise<{ entry: LabEntryView; categoryLabel?: string } | null> {
	try {
		const res = await fetch(
			`${getFlowBaseUrl()}/api/public/lab/${encodeURIComponent(slug)}`,
			{ signal: AbortSignal.timeout(4000) },
		);
		if (res.status === 404 || !res.ok) return null;
		const data = (await res.json()) as {
			entry: Omit<LabEntryView, "publishedAt" | "createdAt" | "updatedAt"> & RawDates;
			categoryLabel?: string;
		};
		return {
			entry: hydrateDates(data.entry),
			categoryLabel: data.categoryLabel,
		};
	} catch {
		return null;
	}
}

export async function fetchFlowSitemap(): Promise<{
	routes: SiteRouteItem[];
	entries: SitemapEntry[];
}> {
	try {
		const res = await fetch(`${getFlowBaseUrl()}/api/public/sitemap`, {
			signal: AbortSignal.timeout(4000),
		});
		if (!res.ok) throw new Error(`Flow Sitemap API ${res.status}`);
		const data = (await res.json()) as {
			routes?: SiteRouteItem[];
			entries?: Array<
				Omit<SitemapEntry, "publishedAt" | "updatedAt"> & {
					publishedAt: Date | string | number | null;
					updatedAt: Date | string | number | null;
				}
			>;
		};
		return {
			routes: data.routes ?? [],
			entries: (data.entries ?? []).map((e) => {
				const publishedAt = toSafeDate(e.publishedAt);
				const updatedAt = toSafeDate(e.updatedAt, publishedAt);
				return {
					...e,
					routeSlug: e.routeSlug || e.routeId || "lab",
					publishedAt,
					updatedAt,
				};
			}),
		};
	} catch {
		const { entries } = await fetchFlowLabFeed({ limit: 200 });
		return {
			routes: [],
			entries: entries.map((e) => ({
				slug: e.slug,
				routeId: e.routeId ?? "lab",
				routeSlug: e.routeSlug || e.routeId || "lab",
				title: e.title,
				summary: e.summary,
				category: e.category,
				coverUrl: e.coverUrl,
				publishedAt: e.publishedAt,
				updatedAt: e.updatedAt ?? e.publishedAt,
			})),
		};
	}
}
