import { describe, expect, it } from 'vitest';
import { bold, bullets, callout, code, codeBlock, doc, h, hr, numbered, p, table, tasks, text, toggle } from './blocks.js';
import { BUILTIN_TEMPLATES } from './builtin.js';
import { isEmptyPreview, previewBlocks } from './preview.js';

describe('previewBlocks', () => {
	it('understands every block the editor has', () => {
		const b = previewBlocks(
			doc(h(1, 'One'), h(2, 'Two'), h(3, 'Three'), p('a ', bold('b'), code('c')), bullets('x'), numbered('y'), tasks(['t', true], 'u'), callout('💡', 'c'), toggle('S', 'body'), table(['H'], ['v']), codeBlock('x = 1', 'js'), hr(), { type: 'blockquote', content: [p('q')] })
		);
		expect(b.map((x) => x.t)).toEqual(['h1', 'h2', 'h3', 'p', 'list', 'list', 'tasks', 'callout', 'toggle', 'table', 'code', 'hr', 'quote']);
		expect(b[3]).toEqual({ t: 'p', runs: [{ text: 'a ' }, { text: 'b', bold: true }, { text: 'c', code: true }] });
		expect(b[6]).toMatchObject({ t: 'tasks', items: [{ checked: true }, { checked: false }] });
		expect(b[8]).toMatchObject({ t: 'toggle', summary: [{ text: 'S' }] });
		expect(b[9]).toEqual({ t: 'table', rows: [{ header: true, cells: [[{ text: 'H' }]] }, { header: false, cells: [[{ text: 'v' }]] }] });
	});

	it('images keep only this app\u2019s own files', () => {
		const ok = '/api/files/user-1234567/0123abcd-0123-4abc-8abc-0123456789ab';
		const b = previewBlocks(doc({ type: 'image', attrs: { src: ok, alt: 'a' } }, { type: 'image', attrs: { src: 'https://evil.test/x.png', alt: 'b' } }, { type: 'image', attrs: { src: 'javascript:alert(1)' } }));
		expect(b).toEqual([{ t: 'image', src: ok, alt: 'a' }, { t: 'image', src: null, alt: 'b' }, { t: 'image', src: null, alt: '' }]);
	});

	it('unknown nodes keep their text and garbage never throws', () => {
		const b = previewBlocks(doc({ type: 'mystery', content: [p('inside')] }, { type: 'mysteryInline', content: [text('plain')] }, { type: 'pageMention', attrs: { label: 'Roadmap' } }));
		expect(b).toEqual([{ t: 'p', runs: [{ text: 'inside' }] }, { t: 'p', runs: [{ text: 'plain' }] }, { t: 'p', runs: [{ text: 'Roadmap' }] }]);
		for (const junk of [null, undefined, 3, 'x', [], {}, { type: 'doc', content: [null, 1, { type: 'table', content: [1, { type: 'tableRow', content: 'x' }] }] }]) expect(() => previewBlocks(junk)).not.toThrow();
	});

	it('is bounded for deep and for huge documents', () => {
		let deep: Record<string, unknown> = p('bottom');
		for (let i = 0; i < 5000; i++) deep = { type: 'blockquote', content: [deep] };
		expect(() => previewBlocks({ type: 'doc', content: [deep] })).not.toThrow();
		const wide = previewBlocks({ type: 'doc', content: Array.from({ length: 50_000 }, () => p('w')) });
		expect(wide.length).toBeLessThanOrEqual(400);
	});

	it('an empty or blank document is empty; every built-in document is not', () => {
		expect(isEmptyPreview(previewBlocks(doc()))).toBe(true);
		expect(isEmptyPreview(previewBlocks(doc(p(), p('  '))))).toBe(true);
		for (const t of BUILTIN_TEMPLATES) if (t.kind === 'doc') expect(isEmptyPreview(previewBlocks(t.content)), t.id).toBe(false);
	});
});
