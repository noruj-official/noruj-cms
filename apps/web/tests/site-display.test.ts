import assert from "node:assert/strict";
import test from "node:test";
import { resolveCmsUrl } from "../src/lib/server/resolve-cms-url.ts";
import { isSeededHome, youtubeIdentity } from "../src/lib/server/site-display.ts";

test("runtime CMS binding overrides build defaults, with localhost only for local development", () => {
	assert.equal(resolveCmsUrl("https://cms.example.org/", "http://localhost:5173", false), "https://cms.example.org");
	assert.equal(resolveCmsUrl(undefined, "https://cms.example.org", false), "https://cms.example.org");
	assert.equal(resolveCmsUrl(undefined, undefined, true), "http://localhost:5173");
	assert.throws(() => resolveCmsUrl(undefined, undefined, false), /CMS_API_URL/);
});

test("the configured YouTube channel wins over stale social URLs, including on subsequent edits", () => {
	const oldUrl = "https://youtube.com/@old";
	assert.deepEqual(youtubeIdentity("@new", oldUrl), { youtubeHandle: "@new", youtubeUrl: "https://www.youtube.com/@new" });
	assert.equal(youtubeIdentity("newer", oldUrl).youtubeHandle, "@newer");
	assert.deepEqual(youtubeIdentity("", oldUrl), { youtubeHandle: "@old", youtubeUrl: oldUrl });
	assert.deepEqual(youtubeIdentity("", ""), { youtubeHandle: "YouTube", youtubeUrl: "" });
});

test("only an untouched generated Home snapshot gives way to live site content", () => {
	const seed = { isSystem: true, slug: "home", createdAt: 10, updatedAt: 10, blocks: [{ id: "home_hero" }] };
	assert.equal(isSeededHome(seed), true);
	assert.equal(isSeededHome({ ...seed, updatedAt: 20 }), false);
	assert.equal(isSeededHome({ ...seed, isSystem: false }), false);
	assert.equal(isSeededHome({ ...seed, blocks: [{ id: "custom" }] }), false);
});
