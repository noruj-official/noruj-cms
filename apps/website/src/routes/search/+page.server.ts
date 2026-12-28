import { getCmsBaseUrl } from "#lib/server/cms-url";
import { hydrateDates, type RawDates } from "#lib/server/cms-api";
import type { LabEntrySummary } from "#lib/server/studio";
import type { PageServerLoad } from "./$types";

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
		const apiUrl = new URL(`${getCmsBaseUrl()}/api/public/search`);
		apiUrl.searchParams.set("q", query);
		const res = await fetch(apiUrl.toString(), {
			signal: AbortSignal.timeout(4000),
		});
		if (!res.ok) throw new Error(`CMS Search API ${res.status}`);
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
