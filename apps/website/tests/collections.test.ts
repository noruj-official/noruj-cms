import assert from "node:assert/strict";
import test from "node:test";
import { resolveAliasHref, resolveCollection, showsCategoryFilters } from "../src/lib/shared/collections.ts";
import { getEntryPath } from "../src/lib/shared/seo.ts";

test("resolveCollection matches active slug and explicit previous slug aliases generically", () => {
	const routes = [
		{ id: "studio", slug: "journal", kind: "collection", previousSlugs: ["studio", "blog"], showCategoryFilters: false, layout: "list" as const },
		{ id: "notes", slug: "notes", kind: "collection", previousSlugs: ["field-notes"], showCategoryFilters: true, layout: "grid" as const },
		{ id: "about", slug: "about", kind: "builtin" },
	];

	assert.equal(resolveCollection(routes, "journal"), routes[0]);
	assert.equal(resolveCollection(routes, "studio"), routes[0]);
	assert.equal(resolveCollection(routes, "blog"), routes[0]);
	assert.equal(resolveCollection(routes, "field-notes"), routes[1]);
	assert.equal(resolveCollection(routes, "about"), undefined);
	assert.equal(resolveCollection(routes, "missing"), undefined);
	assert.equal(getEntryPath({ routeSlug: "journal", slug: "project-driven-learning-system-noruj" }),
		"/journal/project-driven-learning-system-noruj");
});

test("resolveAliasHref rewrites only matching internal alias paths and preserves queries and hashes", () => {
	const routes = [
		{ id: "studio", slug: "journal", kind: "collection", previousSlugs: ["studio", "blog"] },
		{ id: "studio-tools", slug: "studio-tools", kind: "page" },
	];

	assert.equal(resolveAliasHref("/studio", routes), "/journal");
	assert.equal(resolveAliasHref("/blog", routes), "/journal");
	assert.equal(resolveAliasHref("/studio/post?x=1#heading", routes), "/journal/post?x=1#heading");
	assert.equal(resolveAliasHref("/blog?category=software", routes), "/journal?category=software");
	for (const href of ["/studio-tools", "/about", "https://example.org/studio", "//evil.example/studio", "/journal"]) {
		assert.equal(resolveAliasHref(href, routes), href);
	}
});

test("showsCategoryFilters reads CMS route setting with default true", () => {
	assert.equal(showsCategoryFilters({ showCategoryFilters: false }), false);
	assert.equal(showsCategoryFilters({ showCategoryFilters: true }), true);
	assert.equal(showsCategoryFilters({}), true);
});
