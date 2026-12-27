import assert from "node:assert/strict";
import test from "node:test";
import { renderMarkdown } from "../src/lib/server/markdown.ts";
import { parseEnv } from "../src/lib/shared/env.ts";
import { contactInputSchema, labEntryInputSchema } from "../src/lib/shared/schemas.ts";
import { formatDuration, parseIsoDuration } from "../src/lib/shared/youtube.ts";
import {
	escapeXml,
	formatCanonicalUrl,
	getEntryPath,
	getEntryRouteSlug,
	toAbsoluteUrl,
	truncateDescription,
} from "../src/lib/shared/seo.ts";

test("parseEnv trims values and applies defaults", () => {
	const env = parseEnv({
		PUBLIC_BASE_URL: "  https://example.com  ",
		YOUTUBE_API_KEY: "  ",
		ADMIN_EMAIL: "owner@example.com",
	});
	assert.equal(env.PUBLIC_BASE_URL, "https://example.com");
	assert.equal(env.YOUTUBE_API_KEY, undefined);
	assert.equal(env.ADMIN_EMAIL, "owner@example.com");
});

test("parseIsoDuration and formatDuration handle YouTube ISO-8601 durations", () => {
	assert.equal(parseIsoDuration("PT15M5S"), 905);
	assert.equal(parseIsoDuration("PT1H2M3S"), 3723);
	assert.equal(parseIsoDuration("invalid"), null);

	assert.equal(formatDuration("PT15M5S"), "15:05");
	assert.equal(formatDuration("PT1H2M3S"), "1:02:03");
	assert.equal(formatDuration("invalid"), "");
});

test("labEntryInputSchema validates required fields and defaults", () => {
	const parsed = labEntryInputSchema.parse({
		title: "Test Build",
		category: "robotics",
	});
	assert.equal(parsed.status, "draft");
	assert.equal(parsed.featured, false);
	assert.deepEqual(parsed.components, []);
});

test("contactInputSchema rejects short messages", () => {
	const res = contactInputSchema.safeParse({
		name: "Noor",
		email: "owner@example.com",
		message: "hi",
		topic: "general",
	});
	assert.equal(res.success, false);
});

test("renderMarkdown renders GFM, syntax-highlighted code blocks, and sanitizes XSS", () => {
	assert.equal(renderMarkdown("   "), "");
	const html = renderMarkdown("# Hello\n\n- item\n\n[Docs](https://example.com)");
	assert.match(html, /<h1>Hello<\/h1>/);
	assert.match(html, /<li>item<\/li>/);
	assert.match(html, /href="https:\/\/example\.com"/);

	const xss = renderMarkdown(
		[
			"<script>alert(1)</script>",
			"<img src=x onerror=alert(1)>",
			"[click](javascript:alert(1))",
			"![pic](data:text/html,xss)",
		].join("\n\n"),
	);
	assert.doesNotMatch(xss, /<script/i);
	assert.doesNotMatch(xss, /<img/i);
	assert.doesNotMatch(xss, /href=/i);
	assert.match(xss, /&lt;script&gt;/);
	assert.match(xss, />click<\/p>/);

	const codeHtml = renderMarkdown("```ts\nconst x: number = 42;\n```");
	assert.match(codeHtml, /class="code-block" data-lang="ts"/);
	assert.match(codeHtml, /class="code-copy-btn"/);
	assert.match(codeHtml, /class="hljs language-ts"/);
	assert.match(codeHtml, /hljs-keyword|hljs-number/);
});

test("labEntryInputSchema rejects unsafe URL schemes", () => {
	assert.throws(() =>
		labEntryInputSchema.parse({
			title: "Bad Link",
			category: "software",
			youtubeUrl: "javascript:alert(1)",
		}),
	);
	assert.throws(() =>
		labEntryInputSchema.parse({
			title: "Bad Repo",
			category: "software",
			repoUrl: "data:text/html,hi",
		}),
	);
	assert.throws(() =>
		labEntryInputSchema.parse({
			title: "Bad Cover",
			category: "software",
			coverUrl: "javascript:alert(1)",
		}),
	);
	const ok = labEntryInputSchema.parse({
		title: "Good Entry",
		category: "software",
		youtubeUrl: "https://www.youtube.com/watch?v=GGVKcAL6mmQ",
		repoUrl: "https://github.com/example/noruj-cms",
		coverUrl: "/images/noor-portrait.webp",
	});
	assert.equal(ok.coverUrl, "/images/noor-portrait.webp");
});

test("seo helpers escape XML, normalize URLs, and resolve canonical entry paths", () => {
	assert.equal(escapeXml(`a & b <c> "d" 'e'`), "a &amp; b &lt;c&gt; &quot;d&quot; &apos;e&apos;");
	assert.equal(toAbsoluteUrl("/images/test.webp", "https://example.com/"), "https://example.com/images/test.webp");
	assert.equal(toAbsoluteUrl("https://cdn.example.com/a.png", "https://example.com"), "https://cdn.example.com/a.png");
	assert.equal(formatCanonicalUrl("/", "https://example.com"), "https://example.com/");
	assert.equal(formatCanonicalUrl("/lab/", "https://example.com"), "https://example.com/lab");
	assert.equal(getEntryRouteSlug({ routeSlug: "blog", routeId: "custom-1" }), "blog");
	assert.equal(getEntryRouteSlug({ routeSlug: null, routeId: "notes" }), "notes");
	assert.equal(getEntryRouteSlug({}), "lab");
	assert.equal(getEntryPath({ slug: "esp32-power", routeSlug: "builds" }), "/builds/esp32-power");
	assert.equal(getEntryPath({ slug: "esp32-power" }), "/lab/esp32-power");
	assert.equal(truncateDescription("Short summary"), "Short summary");
	const longText = "A very long description ".repeat(12);
	const truncated = truncateDescription(longText, 80);
	assert.ok(truncated.length <= 80);
	assert.ok(truncated.endsWith("…"));
});
