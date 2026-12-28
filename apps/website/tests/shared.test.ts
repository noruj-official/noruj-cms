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
import {
	buildFaqJsonLd,
	extractYouTubeId,
	isValidPageSlug,
	sanitizeBlockUrl,
	sanitizePageBlocks,
} from "../../../packages/ui/src/blocks.ts";
import { validateCustomNodes } from "../../../packages/ui/src/custom-blocks.ts";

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

test("sanitizeBlockUrl allows safe schemes and rejects dangerous ones", () => {
	assert.equal(sanitizeBlockUrl("https://example.com/path"), "https://example.com/path");
	assert.equal(sanitizeBlockUrl("/about"), "/about");
	assert.equal(sanitizeBlockUrl("#faq"), "#faq");
	assert.equal(sanitizeBlockUrl("mailto:hi@example.com", { allowMailto: true }), "mailto:hi@example.com");
	assert.equal(sanitizeBlockUrl("mailto:hi@example.com"), "");
	assert.equal(sanitizeBlockUrl("javascript:alert(1)"), "");
	assert.equal(sanitizeBlockUrl("data:text/html,xss"), "");
	assert.equal(sanitizeBlockUrl("//evil.example/x"), "");
});

test("extractYouTubeId parses IDs and YouTube URLs", () => {
	assert.equal(extractYouTubeId("dQw4w9WgXcQ"), "dQw4w9WgXcQ");
	assert.equal(extractYouTubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), "dQw4w9WgXcQ");
	assert.equal(extractYouTubeId("https://youtu.be/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
	assert.equal(extractYouTubeId("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
	assert.equal(extractYouTubeId("https://example.com/not-youtube"), "");
});

test("isValidPageSlug enforces format and reserved slugs", () => {
	assert.equal(isValidPageSlug("pricing"), true);
	assert.equal(isValidPageSlug("case-studies-2026"), true);
	assert.equal(isValidPageSlug("api"), false);
	assert.equal(isValidPageSlug("lab"), false);
	assert.equal(isValidPageSlug("Bad Slug"), false);
	assert.equal(isValidPageSlug(""), false);
});

test("sanitizePageBlocks drops invalid blocks and sanitizes unsafe URLs", () => {
	const blocks = sanitizePageBlocks([
		{ id: "h1", type: "hero", headline: "Hi", primaryHref: "javascript:alert(1)", imageUrl: "/img.webp" },
		{ id: "bad", type: "unknown_block" },
		{ id: "e1", type: "embed", youtubeUrl: "https://youtu.be/dQw4w9WgXcQ", title: "Demo" },
	]);
	assert.equal(blocks.length, 2);
	assert.equal(blocks[0]?.type, "hero");
	if (blocks[0]?.type === "hero") {
		assert.equal(blocks[0].primaryHref, "");
		assert.equal(blocks[0].imageUrl, "/img.webp");
	}
	assert.equal(blocks[1]?.type, "embed");
	if (blocks[1]?.type === "embed") {
		assert.equal(blocks[1].youtubeId, "dQw4w9WgXcQ");
	}
});

test("buildFaqJsonLd builds FAQPage schema for visible FAQ blocks only", () => {
	assert.equal(buildFaqJsonLd([]), null);
	const blocks = sanitizePageBlocks([
		{
			id: "f1",
			type: "faq",
			hidden: false,
			items: [
				{ id: "q1", question: "How fast?", answer: "Edge cached." },
				{ id: "q2", question: " ", answer: "Ignored." },
			],
		},
		{
			id: "f2",
			type: "faq",
			hidden: true,
			items: [{ id: "q3", question: "Hidden?", answer: "Should not appear." }],
		},
	]);
	const ld = buildFaqJsonLd(blocks) as { "@type": string; mainEntity: Array<{ name: string }> } | null;
	assert.ok(ld);
	assert.equal(ld["@type"], "FAQPage");
	assert.equal(ld.mainEntity.length, 1);
	assert.equal(ld.mainEntity[0]?.name, "How fast?");
});

test("validateCustomNodes supports new UI nodes, responsive style tokens, and reports stripped fields", () => {
	const res = validateCustomNodes([
		{
			id: "sec1",
			type: "section",
			style: {
				bgGradient: "linear-gradient(135deg, #111827, #1f2937)",
				textColor: "#f9fafb",
				shadow: "md",
				columnsTablet: 2,
				columnsMobile: 1,
				opacity: 95,
				minHeight: "240px",
				hoverEffect: "lift",
			},
			children: [
				{
					id: "acc1",
					type: "accordion",
					props: {
						accordionItems: [{ title: "How does it work?", body: "Via declarative AST." }],
					},
				},
				{
					id: "stat1",
					type: "stat",
					props: { value: "99.9%", label: "Uptime", detail: "Edge hosted" },
				},
				{
					id: "code1",
					type: "code_block",
					props: { title: "Config", language: "json", code: '{"ok":true}' },
				},
				{
					id: "tbl1",
					type: "table",
					props: { headers: ["Plan", "Price"], rows: [["Free", "$0"]] },
				},
			],
		},
	]);
	assert.equal(res.warnings.length, 0);
	assert.equal(res.nodeCount, 5);
	assert.equal(res.maxDepth, 2);
	assert.equal(res.nodes[0]?.style?.bgGradient, "linear-gradient(135deg, #111827, #1f2937)");
	assert.equal(res.nodes[0]?.style?.columnsTablet, 2);
	assert.equal(res.nodes[0]?.style?.columnsMobile, 1);
	assert.equal(res.nodes[0]?.style?.hoverEffect, "lift");
	assert.equal(res.nodes[0]?.children?.length, 4);

	const bad = validateCustomNodes([
		{
			id: "bad1",
			type: "link",
			props: { text: "Oops", href: "javascript:alert(1)", html: "<script>x</script>" },
			style: { bgColor: "url(https://evil.test/x)", unknownStyle: "123" },
		},
		{
			id: "bad2",
			type: "raw_html",
		},
	]);
	assert.ok(bad.warnings.some((w) => w.includes("invalid href")));
	assert.ok(bad.warnings.some((w) => w.includes("missing or invalid href")));
	assert.ok(bad.warnings.some((w) => w.includes('unknown prop "html"')));
	assert.ok(bad.warnings.some((w) => w.includes("invalid bgColor")));
	assert.ok(bad.warnings.some((w) => w.includes('unknown style key "unknownStyle"')));
	assert.ok(bad.warnings.some((w) => w.includes('Unknown node type "raw_html"')));
});
