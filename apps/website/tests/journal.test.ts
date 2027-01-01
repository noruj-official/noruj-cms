import assert from "node:assert/strict";
import test from "node:test";
import { journalHref, publicRoute, resolveCollection } from "../src/lib/shared/journal.ts";
import { getEntryPath } from "../src/lib/shared/seo.ts";

test("public journal keeps the feed ID and resolves both article routes", () => {
	const source = { id: "studio", slug: "studio", kind: "collection", label: "Studio", postCount: 1 };
	const route = publicRoute(source);
	assert.equal(source.slug, "studio");
	assert.equal(route.id, "studio");
	assert.equal(route.postCount, 1);
	assert.equal(route.label, "Learning Journal");
	assert.equal(route.slug, "journal");
	assert.equal(resolveCollection([route], "studio"), route);
	assert.equal(resolveCollection([route], "journal"), route);
	assert.equal(resolveCollection([route], "missing"), undefined);
	assert.equal(getEntryPath({ routeSlug: source.slug, slug: "project-driven-learning-system-noruj" }),
		"/journal/project-driven-learning-system-noruj");
	const other = { ...source, slug: "notes" };
	assert.equal(publicRoute(other), other);
});

test("only local Studio links are canonicalized and retain filters and fragments", () => {
	assert.equal(journalHref("/studio"), "/journal");
	assert.equal(journalHref("/studio/post?x=1#heading"), "/journal/post?x=1#heading");
	assert.equal(journalHref("/studio?category=software"), "/journal?category=software");
	for (const href of ["/studio-tools", "/about", "https://example.org/studio", "/journal"]) {
		assert.equal(journalHref(href), href);
	}
});
