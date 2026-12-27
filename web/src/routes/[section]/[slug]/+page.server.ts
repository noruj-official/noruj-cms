import { dev } from "$app/env";
import * as privateEnv from "$app/env/private";
import { error, redirect } from "@sveltejs/kit";
import { fetchFlowLabEntryBySlug } from "#lib/server/flow-api";
import type { LabEntryView } from "#lib/server/lab";
import { renderMarkdown } from "#lib/server/markdown";
import { getEntryPath, getEntryRouteSlug } from "#lib/shared/seo";
import type { PageServerLoad } from "./$types";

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

export const load: PageServerLoad = async ({ params, url, setHeaders, parent }) => {
	const previewToken = url.searchParams.get("preview")?.trim() ?? "";
	if (previewToken) {
		setHeaders({
			"cache-control": "private, no-store",
		});

		const { routes } = await parent();
		const route = routes.find((r) => r.slug === params.section);
		if (!route) throw error(404, "Post not found");

		let res: Response;
		try {
			res = await fetch(
				`${getFlowBaseUrl()}/api/public/preview?token=${encodeURIComponent(previewToken)}`,
				{ signal: AbortSignal.timeout(4000) },
			);
		} catch {
			throw error(502, "Failed to load preview");
		}

		if (res.status === 401 || res.status === 403 || res.status === 404) {
			throw error(res.status, "Invalid or expired preview token");
		}
		if (!res.ok) {
			throw error(502, "Failed to load preview");
		}

		const data = (await res.json()) as {
			entry: Omit<LabEntryView, "publishedAt" | "createdAt" | "updatedAt"> & RawDates;
			categoryLabel?: string;
		};
		const entry = hydrateDates(data.entry);
		return {
			route,
			entry,
			categoryLabel: data.categoryLabel,
			html: renderMarkdown(entry.bodyMd),
			isPreview: true,
		};
	}

	const [{ routes }, found] = await Promise.all([
		parent(),
		fetchFlowLabEntryBySlug(params.slug),
	]);
	const route = routes.find((r) => r.slug === params.section);
	if (!route || !found) throw error(404, "Post not found");

	const canonicalSlug = getEntryRouteSlug(found.entry);
	if (canonicalSlug !== route.slug) {
		redirect(308, getEntryPath(found.entry));
	}

	setHeaders({
		"cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600",
	});
	return {
		route,
		entry: found.entry,
		categoryLabel: found.categoryLabel,
		html: renderMarkdown(found.entry.bodyMd),
		isPreview: false,
	};
};
