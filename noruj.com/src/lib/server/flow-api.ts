import { dev } from "$app/env";
import * as privateEnv from "$app/env/private";
import type { LabEntrySummary, LabEntryView } from "#lib/server/lab";
import { DEFAULT_CATEGORIES, NAV_LINKS, type CategoryItem } from "#lib/shared/site";

export interface SiteRouteItem {
	id: string;
	slug: string;
	label: string;
	description: string;
	kind: "collection" | "page" | "builtin";
	icon: string;
	sortOrder: number;
	visibleInNav: boolean;
}

export interface NavLinkItem {
	href: string;
	label: string;
}

function getFlowBaseUrl(): string {
	const raw =
		(privateEnv as Record<string, string | undefined>).FLOW_API_URL ||
		(dev ? "http://localhost:5173" : "https://flow.noruj.com");
	return raw.replace(/\/+$/, "");
}

function hydrateDates<T extends { publishedAt: Date | string | number | null }>(entry: T): Omit<T, "publishedAt"> & { publishedAt: Date } {
	const ts = entry.publishedAt ? new Date(entry.publishedAt) : new Date();
	return { ...entry, publishedAt: Number.isNaN(ts.getTime()) ? new Date() : ts };
}

export async function fetchFlowSite(): Promise<{
	routes: SiteRouteItem[];
	navLinks: NavLinkItem[];
	categories: CategoryItem[];
}> {
	try {
		const res = await fetch(`${getFlowBaseUrl()}/api/public/site`, {
			signal: AbortSignal.timeout(4000),
		});
		if (!res.ok) throw new Error(`Flow Site API ${res.status}`);
		const data = (await res.json()) as {
			routes?: SiteRouteItem[];
			navRoutes?: SiteRouteItem[];
			categories?: CategoryItem[];
		};
		const routes = data.routes ?? [];
		const visible = data.navRoutes ?? routes.filter((r) => r.visibleInNav);
		const navLinks: NavLinkItem[] = [
			{ href: "/", label: "Home" },
			...visible.map((r) => ({ href: `/${r.slug}`, label: r.label })),
		];
		return {
			routes,
			navLinks: navLinks.length > 1 ? navLinks : [...NAV_LINKS],
			categories: data.categories?.length ? data.categories : [...DEFAULT_CATEGORIES],
		};
	} catch {
		return {
			routes: [],
			navLinks: [...NAV_LINKS],
			categories: [...DEFAULT_CATEGORIES],
		};
	}
}

export async function fetchFlowLabFeed(opts: {
	category?: string;
	route?: string;
	limit?: number;
} = {}): Promise<{ entries: LabEntrySummary[]; categories: CategoryItem[] }> {
	try {
		const url = new URL(`${getFlowBaseUrl()}/api/public/lab`);
		if (opts.category) url.searchParams.set("category", opts.category);
		if (opts.route) url.searchParams.set("route", opts.route);
		if (opts.limit) url.searchParams.set("limit", String(opts.limit));
		const res = await fetch(url.toString(), { signal: AbortSignal.timeout(4000) });
		if (!res.ok) throw new Error(`Flow API ${res.status}`);
		const data = (await res.json()) as {
			entries?: Array<Omit<LabEntrySummary, "publishedAt"> & { publishedAt: string | number | null }>;
			categories?: CategoryItem[];
		};
		return {
			entries: (data.entries ?? []).map(hydrateDates),
			categories: data.categories?.length ? data.categories : [...DEFAULT_CATEGORIES],
		};
	} catch {
		return { entries: [], categories: [...DEFAULT_CATEGORIES] };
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
			entry: Omit<LabEntryView, "publishedAt"> & { publishedAt: string | number | null };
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
