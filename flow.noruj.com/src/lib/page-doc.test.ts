import { describe, expect, it } from 'vitest';
import { docIsBlank, docStats, headingsOf, previewOf, toPreviewBlocks } from './page-doc.js';

const text = (t: string, marks?: { type: string }[]) => ({ type: 'text', text: t, ...(marks ? { marks } : {}) });
const p = (...c: object[]) => ({ type: 'paragraph', content: c });
const h = (level: number, t: string) => ({ type: 'heading', attrs: { level }, content: [text(t)] });
const doc = (...c: object[]) => ({ type: 'doc', content: c });

describe('headingsOf', () => {
	it('lists H1-H3 in document order, including nested ones, and skips H4+', () => {
		const d = doc(h(1, 'One'), p(text('body')), { type: 'blockquote', content: [h(2, 'Quoted')] }, h(4, 'Deep'), h(3, 'Three'));
		expect(headingsOf(d)).toEqual([
			{ level: 1, text: 'One' },
			{ level: 2, text: 'Quoted' },
			{ level: 3, text: 'Three' }
		]);
	});
	it('joins formatted runs and tolerates garbage', () => {
		expect(headingsOf(doc({ type: 'heading', attrs: { level: 2 }, content: [text('Bo'), text('ld', [{ type: 'bold' }])] })))
			.toEqual([{ level: 2, text: 'Bold' }]);
		expect(headingsOf(null)).toEqual([]);
		expect(headingsOf({ type: 'doc', content: 'nope' })).toEqual([]);
		expect(headingsOf(doc({ type: 'heading', attrs: { level: 'x' } }))).toEqual([]);
	});
	it('is bounded for absurdly deep or wide documents', () => {
		let deep: object = h(1, 'bottom');
		for (let i = 0; i < 50_000; i++) deep = { type: 'blockquote', content: [deep] };
		expect(() => headingsOf(doc(deep))).not.toThrow();
		expect(headingsOf(doc(...Array.from({ length: 1000 }, (_, i) => h(1, `h${i}`)))).length).toBe(300);
	});
});

describe('docStats / docIsBlank / previewOf', () => {
	it('counts words and rounds reading time up (200 wpm)', () => {
		expect(docStats(doc(p()))).toEqual({ words: 0, minutes: 0 });
		expect(docStats(doc(p(text('one two  three'))))).toEqual({ words: 3, minutes: 1 });
		const words = Array.from({ length: 410 }, () => 'w').join(' ');
		expect(docStats(doc(p(text(words))))).toEqual({ words: 410, minutes: 3 });
		expect(docStats(doc(p(text('one')), p(text('two'))))).toEqual({ words: 2, minutes: 1 }); // blocks are separate words
	});
	it('knows a blank document from one with content', () => {
		expect(docIsBlank(doc(p()))).toBe(true);
		expect(docIsBlank(doc())).toBe(true);
		expect(docIsBlank({ type: 'doc' })).toBe(true);
		expect(docIsBlank(doc(p(text('x'))))).toBe(false);
		expect(docIsBlank(doc({ type: 'image', attrs: { src: '/api/files/a/b' } }))).toBe(false); // an image is content
		expect(docIsBlank(doc({ type: 'horizontalRule' }))).toBe(false);
	});
	it('previews the first heading, else the first words, trimmed', () => {
		expect(previewOf(doc(p(text('intro')), h(2, 'Real title')))).toBe('Real title');
		expect(previewOf(doc(h(1, ''), p(text('fallback text'))))).toBe('fallback text');
		expect(previewOf(doc(p()))).toBe('');
		expect(previewOf(doc(p(text('x'.repeat(500))))).length).toBeLessThanOrEqual(120);
	});
});

describe('toPreviewBlocks', () => {
	it('flattens lists, tasks, quotes, code and rules', () => {
		const d = doc(
			h(1, 'Title'),
			{ type: 'bulletList', content: [{ type: 'listItem', content: [p(text('a')), { type: 'orderedList', content: [{ type: 'listItem', content: [p(text('nested'))] }] }] }] },
			{ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [p(text('done'))] }, { type: 'taskItem', attrs: { checked: false }, content: [p(text('todo'))] }] },
			{ type: 'blockquote', content: [p(text('said'))] },
			{ type: 'codeBlock', content: [text('x < 1')] },
			{ type: 'horizontalRule' }
		);
		const b = toPreviewBlocks(d);
		expect(b[0]).toMatchObject({ kind: 'text', style: 'h1' });
		expect(b[1]).toMatchObject({ kind: 'text', marker: '•', depth: 0 });
		expect(b[2]).toMatchObject({ kind: 'text', marker: '1.', depth: 1 });
		expect(b[3]).toMatchObject({ marker: '☑', checked: true });
		expect(b[4]).toMatchObject({ marker: '☐', checked: false });
		expect(b[5]).toMatchObject({ quote: true });
		expect(b[6]).toMatchObject({ kind: 'code', text: 'x < 1' });
		expect(b[7]).toMatchObject({ kind: 'hr' });
	});
	it('only passes through images served from our own file route, and never keeps link URLs', () => {
		const key = '/api/files/user-1/0b6cbb05-0c63-4d3f-9c8a-0123456789ab';
		const b = toPreviewBlocks(
			doc(
				{ type: 'image', attrs: { src: key, alt: 'ok' } },
				{ type: 'image', attrs: { src: 'javascript:alert(1)', alt: 'bad' } },
				{ type: 'image', attrs: { src: 'https://evil.example/x.png' } },
				p(text('click', [{ type: 'link', attrs: { href: 'javascript:alert(1)' } } as never]))
			)
		);
		expect(b[0]).toMatchObject({ kind: 'image', src: key });
		expect(b[1]).toMatchObject({ kind: 'image', src: null });
		expect(b[2]).toMatchObject({ kind: 'image', src: null });
		expect(JSON.stringify(b[3])).not.toContain('javascript');
		expect(b[3]).toMatchObject({ runs: [{ text: 'click', link: true }] });
	});
	it('renders pageMention and subPage safely as text runs', () => {
		const b = toPreviewBlocks(
			doc(
				p(text('See '), { type: 'pageMention', attrs: { id: 'abc', label: 'Roadmap' } }, text(' and '), { type: 'pageMention', attrs: { id: 'def' } }),
				{ type: 'subPage', attrs: { id: 'sub-1', label: 'Specs' } },
				{ type: 'subPage', attrs: { id: 'sub-2' } }
			)
		);
		expect(b[0]).toMatchObject({
			kind: 'text',
			runs: [{ text: 'See ' }, { text: '@Roadmap', link: true }, { text: ' and ' }, { text: '@Page', link: true }]
		});
		expect(b[1]).toMatchObject({ kind: 'text', runs: [{ text: '📄 Specs', link: true }] });
		expect(b[2]).toMatchObject({ kind: 'text', runs: [{ text: '📄 Sub-page', link: true }] });
	});
	it('is bounded for deep and huge documents', () => {
		let deep: object = p(text('bottom'));
		for (let i = 0; i < 30_000; i++) deep = { type: 'blockquote', content: [deep] };
		expect(() => toPreviewBlocks(doc(deep))).not.toThrow();
		expect(toPreviewBlocks(doc(...Array.from({ length: 10_000 }, () => p(text('x'))))).length).toBe(4000);
		expect(toPreviewBlocks(undefined)).toEqual([]);
	});
});
