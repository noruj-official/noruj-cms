import { describe, expect, it } from 'vitest';
import { extractDocText, fold, makeSnippet, parseQuery, rowSearchText, rowTitle, segments } from './search-text.js';

describe('fold / parseQuery', () => {
	it('lowercases Unicode and normalises composed/decomposed forms', () => {
		expect(fold('ÄÖÜ Straße')).toBe('äöü straße');
		expect(fold('cafe\u0301')).toBe(fold('caf\u00e9'));
	});

	it('splits on whitespace, folds, de-duplicates and bounds the word list', () => {
		expect(parseQuery('  Hello   WORLD hello ')).toEqual(['hello', 'world']);
		expect(parseQuery('a b c d e f g h')).toHaveLength(6);
		expect(parseQuery('x'.repeat(500))[0]).toHaveLength(64);
		expect(parseQuery('   ')).toEqual([]);
	});
});

describe('extractDocText', () => {
	const doc = {
		type: 'doc',
		content: [
			{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Plan' }] },
			{ type: 'paragraph', content: [{ type: 'text', text: 'un' }, { type: 'text', marks: [{ type: 'bold' }], text: 'believ' }, { type: 'text', text: 'able' }, { type: 'hardBreak' }, { type: 'text', text: 'next line' }] },
			{ type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }] }, { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'two' }] }] }] },
			{ type: 'image', attrs: { src: '/api/files/secret-key/abc' } }
		]
	};

	it('joins inline marks without gaps and separates blocks, line breaks and list items', () => {
		expect(extractDocText(doc)).toBe('Plan unbelievable next line one two');
	});

	it('never indexes attributes such as image URLs', () => {
		expect(extractDocText(doc)).not.toContain('secret-key');
	});

	it('tolerates garbage and respects the character cap', () => {
		expect(extractDocText(null)).toBe('');
		expect(extractDocText('text')).toBe('');
		expect(extractDocText({ type: 'doc', content: [1, null, 'x', { text: 5 }, { type: 'text', text: 'ok' }] })).toBe('ok');
		const big = { type: 'doc', content: Array.from({ length: 50 }, () => ({ type: 'paragraph', content: [{ type: 'text', text: 'word '.repeat(100) }] })) };
		expect(extractDocText(big, 1000).length).toBeLessThanOrEqual(1000);
	});

	it('survives absurdly deep nesting without overflowing the stack', () => {
		let node: Record<string, unknown> = { type: 'text', text: 'deep' };
		for (let i = 0; i < 100_000; i++) node = { type: 'blockquote', content: [node] };
		expect(() => extractDocText(node)).not.toThrow();
	});
});

describe('extractDocText: editor blocks', () => {
	const t = (text: string, marks?: unknown[]) => ({ type: 'text', text, ...(marks ? { marks } : {}) });
	const para = (...c: unknown[]) => ({ type: 'paragraph', content: c });

	it('indexes every table cell, keeping neighbouring cells apart', () => {
		const doc = {
			type: 'doc',
			content: [
				{
					type: 'table',
					content: [
						{ type: 'tableRow', content: [{ type: 'tableHeader', attrs: { colspan: 1 }, content: [para(t('Name'))] }, { type: 'tableHeader', content: [para(t('Role'))] }] },
						{ type: 'tableRow', content: [{ type: 'tableCell', content: [para(t('Ada'))] }, { type: 'tableCell', content: [para(t('Engi')), para(t('neer'))] }] }
					]
				}
			]
		};
		expect(extractDocText(doc)).toBe('Name Role Ada Engi neer');
		// Search terms are matched per word, so cell text is findable by any of its words.
		const text = extractDocText(doc).toLowerCase();
		for (const w of parseQuery('ada role')) expect(text).toContain(w);
	});

	it('indexes callouts (not their icon) and toggles, open or closed', () => {
		const doc = {
			type: 'doc',
			content: [
				{ type: 'callout', attrs: { icon: '💡' }, content: [para(t('Remember '), t('this', [{ type: 'bold' }])), para(t('and that'))] },
				{ type: 'details', attrs: { open: false }, content: [{ type: 'detailsSummary', content: [t('Why collapse?')] }, { type: 'detailsContent', content: [para(t('Hidden body text'))] }] },
				{ type: 'details', attrs: { open: true }, content: [{ type: 'detailsSummary' }, { type: 'detailsContent', content: [para(t('Only a body'))] }] }
			]
		};
		const text = extractDocText(doc);
		expect(text).toBe('Remember this and that Why collapse? Hidden body text Only a body');
		expect(text).not.toContain('💡');
		expect(text).not.toContain('open');
	});

	it('does not index attributes of the new blocks (language, colours, alignment, sizes)', () => {
		const doc = {
			type: 'doc',
			content: [
				{ type: 'codeBlock', attrs: { language: 'python' }, content: [t('print(1)')] },
				para(t('coloured', [{ type: 'textColor', attrs: { color: 'purple' } }, { type: 'highlight', attrs: { color: 'pink' } }])),
				{ type: 'paragraph', attrs: { textAlign: 'center' }, content: [t('centred')] },
				{ type: 'image', attrs: { src: '/api/files/k/1', alt: 'a chart', align: 'right', size: 'small' } }
			]
		};
		const text = extractDocText(doc);
		expect(text).toBe('print(1) coloured centred');
		for (const word of ['python', 'purple', 'pink', 'center', 'small', 'chart']) expect(text).not.toContain(word);
	});

	it('finds text inside nested structures, and stays bounded for a huge table', () => {
		const nested = { type: 'doc', content: [{ type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'callout', content: [{ type: 'details', content: [{ type: 'detailsSummary', content: [t('deep')] }] }] }] }] }] }] };
		expect(extractDocText(nested)).toBe('deep');
		const cell = { type: 'tableCell', content: [para(t('cell '.repeat(50)))] };
		const huge = { type: 'doc', content: [{ type: 'table', content: Array.from({ length: 400 }, () => ({ type: 'tableRow', content: Array.from({ length: 10 }, () => cell) })) }] };
		expect(extractDocText(huge, 5000).length).toBeLessThanOrEqual(5000);
	});
});


describe('rows', () => {
	const props = [
		{ id: 'title', type: 'title' },
		{ id: 'status', type: 'select' },
		{ id: 'notes', type: 'text' },
		{ id: 'est', type: 'number' },
		{ id: 'done', type: 'checkbox' },
		{ id: 'due', type: 'date' }
	];
	it('indexes typed values, not option ids or checkboxes', () => {
		const values = { title: 'Write docs', status: 'opt123', notes: 'for the API', est: 5, done: true, due: '2026-12-31' };
		expect(rowSearchText(props, values)).toBe('Write docs for the API 5 2026-12-31');
		expect(rowTitle(props, values)).toBe('Write docs');
		expect(rowTitle(props, {})).toBe('');
	});
});

describe('makeSnippet / segments', () => {
	const text = 'The quick brown fox jumps over the lazy dog. '.repeat(10) + 'A Needle in the haystack. ' + 'tail '.repeat(40);

	it('excerpts around the first match, keeps original case and marks truncation', () => {
		const s = makeSnippet(text, ['needle']);
		expect(s).toContain('Needle');
		expect(s.startsWith('…')).toBe(true);
		expect(s.endsWith('…')).toBe(true);
		expect(s.length).toBeLessThan(200);
	});

	it('falls back to the start of the text when nothing matches, and handles empty text', () => {
		expect(makeSnippet(text, ['zzz']).startsWith('The quick')).toBe(true);
		expect(makeSnippet('', ['a'])).toBe('');
		expect(makeSnippet('short', ['zzz'])).toBe('short');
	});

	it('splits into highlight segments safely, including regex metacharacters', () => {
		expect(segments('Hello World', ['world'])).toEqual([{ text: 'Hello ', hit: false }, { text: 'World', hit: true }]);
		expect(segments('a.b (c)', ['.', '(c)'])).toEqual([{ text: 'a', hit: false }, { text: '.', hit: true }, { text: 'b ', hit: false }, { text: '(c)', hit: true }]);
		expect(segments('<b>x</b>', ['x'])[1]).toEqual({ text: 'x', hit: true });
		expect(segments('nothing', [])).toEqual([{ text: 'nothing', hit: false }]);
	});
});

describe('extractDocText: links to other pages', () => {
	const ID = '3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b';
	const t = (text: string) => ({ type: 'text', text });

	it('adds nothing for a mention or a sub-page card (titles change, ids are not words) and keeps the text around them', () => {
		const doc = {
			type: 'doc',
			content: [
				{ type: 'paragraph', content: [t('Ask '), { type: 'pageMention', attrs: { id: ID } }, t(' about it')] },
				{ type: 'paragraph', content: [t('glued'), { type: 'pageMention', attrs: { id: ID } }, t('words')] },
				{ type: 'subPage', attrs: { id: ID } },
				{ type: 'paragraph', content: [t('last')] }
			]
		};
		const text = extractDocText(doc);
		expect(text).toBe('Ask about it glued words last');
		expect(text).not.toContain(ID);
		expect(text.toLowerCase()).not.toContain('page');
	});
});
