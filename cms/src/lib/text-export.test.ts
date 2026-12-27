import { describe, expect, it } from 'vitest';
import { bold, bullets, callout, codeBlock, doc, h, hr, numbered, p, quote, table, tasks, text, toggle } from './templates/blocks.js';
import { BUILTIN_TEMPLATES } from './templates/builtin.js';
import type { DocNode } from './templates/blocks.js';
import { docToText, pageToText } from './text-export.js';

describe('pageToText', () => {
	it('puts the underlined title first and ends with one newline', () => {
		expect(pageToText('My page', doc(p('Hello')))).toBe('My page\n=======\n\nHello\n');
		expect(pageToText('Only a title', doc())).toBe('Only a title\n============\n');
		expect(pageToText('', doc(p('No title')))).toBe('No title\n');
		expect(pageToText('', doc())).toBe('');
	});

	it('headings, paragraphs, rules and quotes', () => {
		expect(docToText(doc(h(1, 'Big'), p('one ', bold('two')), h(2, 'Mid'), h(3, 'Small'), hr(), quote('wise words', 'more')))).toBe(
			['Big\n===', 'one two', 'Mid\n---', 'Small', '--------', '> wise words\n>\n> more'].join('\n\n') + '\n'
		);
	});

	it('lists: bullets, numbers, tasks and nesting', () => {
		const nested = { type: 'bulletList', content: [{ type: 'listItem', content: [p('parent'), { type: 'bulletList', content: [{ type: 'listItem', content: [p('child')] }] }] }] };
		expect(docToText(doc(bullets('a', 'b'), numbered('x', 'y'), tasks('open', ['done', true]), nested))).toBe(
			['- a\n- b', '1. x\n2. y', '[ ] open\n[x] done', '- parent\n  - child'].join('\n\n') + '\n'
		);
		expect(docToText(doc({ type: 'orderedList', attrs: { start: 7 }, content: [{ type: 'listItem', content: [p('seven')] }] }))).toBe('7. seven\n');
	});

	it('callouts, toggles, code and tables', () => {
		const t = docToText(doc(callout('💡', 'Remember this'), toggle('More', 'hidden text'), codeBlock('a = 1\nb = 2', 'python'), table(['Name', 'Qty'], ['Apples', '3'], ['Pears', ''])));
		expect(t).toBe(['> 💡 Remember this', '+ More\n  hidden text', '    a = 1\n    b = 2', 'Name   | Qty\n-------+----\nApples | 3\nPears  |'].join('\n\n') + '\n');
	});

	it('links keep their address, images and chips read as words', () => {
		const link = (t: string, href: string) => ({ type: 'text', text: t, marks: [{ type: 'link', attrs: { href } }] });
		const d = doc(
			{ type: 'paragraph', content: [link('site', 'https://example.com/a'), text(' | '), link('https://same.test', 'https://same.test'), text(' | '), link('bad', 'javascript:alert(1)')] },
			{ type: 'image', attrs: { src: '/api/files/x/y', alt: 'A chart' } },
			{ type: 'image', attrs: { src: '/api/files/x/y' } },
			{ type: 'paragraph', content: [text('See '), { type: 'pageMention', attrs: { label: 'Roadmap' } }, text(' and '), { type: 'pageMention', attrs: { id: 'q' } }] },
			{ type: 'subPage', attrs: { id: 'q' } }
		);
		expect(docToText(d)).toBe(['site (https://example.com/a) | https://same.test | bad', '[image: A chart]', '[image]', 'See Roadmap and [page]', '[page]'].join('\n\n') + '\n');
	});

	it('text stays text: nothing is escaped, hostile content is just characters', () => {
		const evil = '<script>alert(1)</script> & "quotes"';
		expect(pageToText(evil, doc(p(evil)))).toContain(`${evil}\n`);
	});

	it('unknown nodes keep their text and never throw', () => {
		const d = doc({ type: 'mystery', content: [p('inside'), bullets('item')] }, { type: 'mysteryInline', content: [text('x'), text('y')] }, { type: 'nothing' });
		expect(docToText(d)).toBe('inside\n\n- item\n\nxy\n');
		for (const junk of [null, undefined, 5, 'x', [], {}, { type: 'doc', content: [null, 1, { content: 7 }, { type: 'table', content: [null, { type: 'tableRow', content: [1] }] }] }]) {
			expect(() => pageToText('t', junk)).not.toThrow();
		}
	});

	it('stays bounded on very deep and very wide input', () => {
		let deep: DocNode = p('bottom');
		for (let i = 0; i < 20_000; i++) deep = { type: i % 2 ? 'blockquote' : 'bulletList', content: [i % 2 ? deep : { type: 'listItem', content: [deep] }] };
		const t0 = Date.now();
		expect(() => pageToText('deep', doc(deep))).not.toThrow();
		expect(Date.now() - t0).toBeLessThan(3000);
		expect(() => pageToText('wide', { type: 'doc', content: Array.from({ length: 100_000 }, () => p('w')) })).not.toThrow();
	});

	it('keeps the text of a document nested far deeper than it will indent, and text that is not where a table keeps it', () => {
		let deep: DocNode = p('deepest text');
		for (let i = 0; i < 200; i++) deep = { type: 'blockquote', content: [deep] };
		expect(pageToText('d', doc(deep))).toContain('deepest text');
		const t = pageToText('t', doc({ type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p('cell')] }, p('stray in row')] }, p('stray in table')] }));
		for (const s of ['cell', 'stray in row', 'stray in table']) expect(t).toContain(s);
		expect(pageToText('t', doc({ type: 'table', content: [p('only stray')] }))).toContain('only stray');
	});

	it('exports every built-in template with readable structure', () => {
		for (const t of BUILTIN_TEMPLATES) {
			if (t.kind !== 'doc') continue;
			const out = pageToText(t.title, t.content);
			expect(out.endsWith('\n') && !out.endsWith('\n\n'), t.id).toBe(true);
			expect(out.length, t.id).toBeGreaterThan(200);
			expect(out, t.id).not.toMatch(/[<>]\w+>|\[object|undefined/);
		}
	});
});
