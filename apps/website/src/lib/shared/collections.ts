export type CollectionRouteLike = {
	id: string;
	slug: string;
	kind: string;
	previousSlugs?: string[];
	showCategoryFilters?: boolean;
	layout?: "grid" | "list";
};

export function resolveCollection<T extends CollectionRouteLike>(routes: T[], section: string): T | undefined {
	const clean = section.trim().toLowerCase();
	if (!clean) return undefined;
	return (
		routes.find((r) => r.kind === "collection" && r.slug === clean) ??
		routes.find(
			(r) => r.kind === "collection" && Array.isArray(r.previousSlugs) && r.previousSlugs.includes(clean),
		)
	);
}

export function resolveAliasHref(href: string, routes: CollectionRouteLike[]): string {
	if (!href || !href.startsWith("/") || href.startsWith("//")) return href;
	const match = href.match(/^\/([^/?#]+)([/?#].*)?$/);
	if (!match) return href;
	const segment = match[1].toLowerCase();
	const suffix = match[2] ?? "";
	// Never rewrite if the segment is already an active route slug.
	if (routes.some((r) => r.slug === segment)) return href;
	const target = routes.find(
		(r) => r.kind === "collection" && Array.isArray(r.previousSlugs) && r.previousSlugs.includes(segment),
	);
	return target ? `/${target.slug}${suffix}` : href;
}

export function showsCategoryFilters(route: Pick<CollectionRouteLike, "showCategoryFilters">): boolean {
	return route.showCategoryFilters !== false;
}
