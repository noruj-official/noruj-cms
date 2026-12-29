import assert from "node:assert/strict";
import test from "node:test";
import { matchesPreview, previewPath } from "../../../packages/ui/src/preview-path.ts";

test("preview URLs resolve page and chrome slots including renamed video routes", () => {
	for (const [slug, path] of Object.entries({home: "/", about: "/about", examples: "/examples", _header: "/", _footer: "/", _blog: "/studio", _videos: "/watch"})) {
		assert.equal(previewPath(slug, "watch"), path);
		assert.equal(matchesPreview(slug.startsWith("_") ? "chrome" : "page", slug, path, "watch"), true);
	}
});
test("preview cannot cross resource types or paths", () => {
	assert.equal(matchesPreview("chrome", "_blog", "/lab", "videos"), false);
	assert.equal(matchesPreview("chrome", "_blog", "/blog", "videos"), false);
	assert.equal(matchesPreview("page", "_header", "/", "videos"), false);
	assert.equal(matchesPreview("chrome", "_videos", "/", "videos"), false);
	assert.equal(matchesPreview("page", "about", "/example", "videos"), false);
	assert.equal(matchesPreview("entry", "home", "/", "videos"), false);
});
