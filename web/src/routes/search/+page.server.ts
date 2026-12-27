import { dev } from "$app/env";
import * as privateEnv from "$app/env/private";
import type { LabEntrySummary } from "#lib/server/lab";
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

function hydrateDates(
	entry: Omit<LabEntrySummary, "publishedAt" | "createdAt" | "updatedAt"> & RawDates,
): LabEntrySummary {
	const publishedAt = toSafeDate(entry.publishedAt);
	const createdAt = entry.createdAt != null ? toSafeDate(entry.createdAt, publishedAt) : undefined;
	const updatedAt = entry.updatedAt != null ? toSafeDate(entry.updatedAt, publishedAt) : publishedAt;
	return { ...entry, publishedAt, createdAt, updatedAt };
}

export const load: PageServerLoad = async ({ url, fetch, setHeaders }) => {
	setHeaders({
		"cache-control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
	});
	const query = (url.searchParams.get("q") ?? "").trim().slice(0, 120);

	if (query.length < 2) {
		return {
			query,
			entries: [] as LabEntrySummary[],
			failed: false,
		};
	}

	try {
		const apiUrl = new URL(`${getFlowBaseUrl()}/api/public/search`);
		apiUrl.searchParams.set("q", query);
		const res = await fetch(apiUrl.toString(), {
			signal: AbortSignal.timeout(4000),
		});
		if (!res.ok) throw new Error(`Flow Search API ${res.status}`);
		const data = (await res.json()) as {
			entries?: Array<
				Omit<LabEntrySummary, "publishedAt" | "createdAt" | "updatedAt"> & RawDates
			>;
		};
		return {
			query,
			entries: (data.entries ?? []).map(hydrateDates),
			failed: false,
		};
	} catch {
		return {
			query,
			entries: [] as LabEntrySummary[],
			failed: true,
		};
	}
};
