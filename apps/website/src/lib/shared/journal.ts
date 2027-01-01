// Public names only. Keep the CMS collection ID and API paths unchanged.
export const journal = {
	id: "studio",
	slug: "journal",
	label: "Learning Journal",
	description: "Practical notes from my learning journey in data integration and engineering",
} as const;

export function publicRoute<T extends Route>(route: T): T {
	return route.kind === "collection" && route.id === journal.id && route.slug === journal.id
		? { ...route, ...journal }
		: route;
}

export function journalHref(href: string): string {
	return href.replace(/^\/studio(?=[/?#]|$)/, "/" + journal.slug);
}

type Route = { id: string; slug: string; kind: string };

export function resolveCollection<T extends Route>(routes: T[], section: string) {
	return routes.find((r) => r.slug === section) ??
		routes.find((r) => section === journal.id && r.id === journal.id && r.slug === journal.slug && r.kind === "collection");
}
