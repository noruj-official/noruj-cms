import { resolveCollection } from "#lib/shared/collections";
import { getCmsBaseUrl } from "#lib/server/cms-url";
import { error, redirect } from "@sveltejs/kit";
import { fetchCmsStudioEntryBySlug, hydrateDates, type RawDates } from "#lib/server/cms-api";
import type { LabEntryView } from "#lib/server/studio";
import { getEntryPath, getEntryRouteSlug } from "#lib/shared/seo";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ params, url, setHeaders, parent, locals }) => {
	const integrations = locals.site?.integrations;
	if (Array.isArray(integrations) && integrations.length > 0 && !integrations.some((i) => i.id === "studio-publisher" || i.id === "lab-publisher")) {
		throw error(404, "Post not found");
	}
	const previewToken = url.searchParams.get("preview")?.trim() ?? "";
	if (previewToken) {
		setHeaders({
			"cache-control": "private, no-store",
		});

		const { routes } = await parent();
		const route = resolveCollection(routes, params.section);
		if (!route) throw error(404, "Post not found");

		let res: Response;
		try {
			res = await fetch(
				`${getCmsBaseUrl()}/api/public/preview?token=${encodeURIComponent(previewToken)}`,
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
			html?: string;
			categoryLabel?: string;
		};
		if (!data.entry || data.entry.slug !== params.slug) error(404, "Preview does not match this entry");
		const entry = hydrateDates(data.entry);
		return {
			route,
			entry,
			categoryLabel: data.categoryLabel,
			html: typeof data.html === "string" ? data.html : "",
			isPreview: true,
		};
	}

	const [{ routes }, found] = await Promise.all([
		parent(),
		fetchCmsStudioEntryBySlug(params.slug),
	]);
	const route = resolveCollection(routes, params.section);
	if (!route || !found) throw error(404, "Post not found");

	const canonicalSlug = getEntryRouteSlug(found.entry);
	if (canonicalSlug !== params.section) {
		redirect(308, getEntryPath(found.entry) + url.search);
	}

	setHeaders({
		"cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600",
	});
	return {
		route,
		entry: found.entry,
		categoryLabel: found.categoryLabel,
		html: found.html ?? "",
		isPreview: false,
	};
};
