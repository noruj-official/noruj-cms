import { describe, expect, it } from 'vitest';
import { inlineOf, looksLikeMarkdown, markdownFeatures, markdownPasteContent } from './markdown-paste.js';

describe('looksLikeMarkdown', () => {
	it('needs two different Markdown features', () => {
		expect(looksLikeMarkdown('# Title\n\n- one\n- two')).toBe(true);
		expect(looksLikeMarkdown('Some **bold** text and a [link](https://example.com)')).toBe(true);
		expect(looksLikeMarkdown('> quote\n\n1. first\n2. second')).toBe(true);
		expect(looksLikeMarkdown('```js\nconst a = 1;\n```\n\nand `inline` code')).toBe(true);
		expect(looksLikeMarkdown('| a | b |\n| --- | --- |\n| 1 | 2 |\n\n# Heading')).toBe(true);
		expect(looksLikeMarkdown('- [ ] todo\n- [x] done\n\n## Next')).toBe(true);
	});

	it('leaves ordinary text and single features alone', () => {
		expect(looksLikeMarkdown('Just a sentence, with a - dash and a * star.')).toBe(false);
		expect(looksLikeMarkdown('- one\n- two\n- three')).toBe(false); // one feature: a list
		expect(looksLikeMarkdown('# only a heading')).toBe(false);
		expect(looksLikeMarkdown('some **bold** only')).toBe(false);
		expect(looksLikeMarkdown('2 * 3 * 4 and 5 > 3')).toBe(false);
		expect(looksLikeMarkdown('')).toBe(false);
		expect(looksLikeMarkdown('hi')).toBe(false);
		expect(looksLikeMarkdown('[not a link] (really)')).toBe(false);
	});

	it('does not count Markdown-looking lines inside a fenced code block', () => {
		const text = '```\n# comment\n- not a list\n```';
		expect([...markdownFeatures(text)]).toEqual(['fence']);
		expect(looksLikeMarkdown(text)).toBe(false);
	});

	it('does not treat javascript:, data: or relative targets as links', () => {
		expect(markdownFeatures('[x](javascript:alert(1))').has('link')).toBe(false);
	});

	it('is fast on hostile input (no line is scanned past its cap, no pattern backtracks)', () => {
		const t0 = performance.now();
		looksLikeMarkdown('|'.repeat(900_000));
		looksLikeMarkdown(('**a ' + '*'.repeat(500) + '\n').repeat(2000));
		looksLikeMarkdown('[' .repeat(900) + '\n' + '`'.repeat(900) + '\n' + '- '.repeat(400));
		expect(performance.now() - t0).toBeLessThan(1500);
		expect(looksLikeMarkdown('# a\n- b\n'.repeat(200_000))).toBe(false); // beyond the paste cap
	});
});

describe('markdownPasteContent', () => {
	it('converts to the editor nodes and keeps a leading level-1 heading as a heading', () => {
		const blocks = markdownPasteContent('# Title\n\nSome *text*\n\n- a\n- b')!;
		expect(blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'bulletList']);
		expect(blocks[0]!.attrs).toEqual({ level: 1 });
	});

	it('produces only node types the editor knows', () => {
		const known = new Set(['paragraph', 'heading', 'blockquote', 'bulletList', 'orderedList', 'taskList', 'codeBlock', 'horizontalRule', 'image', 'table']);
		const blocks = markdownPasteContent('# T\n\n> q\n\n1. a\n\n- [x] t\n\n```\ncode\n```\n\n---\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n![x](https://evil.test/a.png) [<script>](javascript:alert(1))')!;
		for (const b of blocks) expect(known.has(b.type), b.type).toBe(true);
		expect(JSON.stringify(blocks)).not.toContain('javascript:');
		expect(JSON.stringify(blocks)).not.toContain('evil.test'); // remote images are dropped by the importer
	});

	it('returns null when nothing is left', () => {
		expect(markdownPasteContent('')).toBeNull();
	});

	it('a single paragraph can be inserted inline', () => {
		const one = markdownPasteContent('see **this** and [that](https://example.com)')!;
		expect(inlineOf(one)!.map((n) => n.type)).toEqual(['text', 'text', 'text', 'text']);
		expect(inlineOf(markdownPasteContent('# h\n\ntext')!)).toBeNull();
	});
});
