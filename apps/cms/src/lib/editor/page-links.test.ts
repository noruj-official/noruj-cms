import { describe, expect, it } from 'vitest';
import { docLinksTo, linkedPageIds, validPageId } from './page-links.js';

const A = '3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b';
const B = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

const para = (...content: unknown[]) => ({ type: 'paragraph', content });
const mention = (id: unknown) => ({ type: 'pageMention', attrs: { id } });
const sub = (id: unknown) => ({ type: 'subPage', attrs: { id } });
const doc = (...content: unknown[]) => ({ type: 'doc', content });

describe('validPageId', () => {
	it('accepts only a lowercase uuid', () => {
		expect(validPageId(A)).toBe(A);
		expect(validPageId(A.toUpperCase())).toBeNull();
		expect(validPageId(`${A} `)).toBeNull();
		expect(validPageId(`${A}'; DROP TABLE pages;--`)).toBeNull();
		expect(validPageId('')).toBeNull();
		expect(validPageId(null)).toBeNull();
		expect(validPageId(42)).toBeNull();
		expect(validPageId({ id: A })).toBeNull();
	});
});

describe('docLinksTo', () => {
	it('finds an inline mention anywhere, also deep inside lists, quotes and tables', () => {
		const nested = doc({ type: 'bulletList', content: [{ type: 'listItem', content: [para({ type: 'text', text: 'see ' }, mention(A))] }] });
		expect(docLinksTo(doc(para(mention(A))), A)).toBe(true);
		expect(docLinksTo(nested, A)).toBe(true);
		expect(docLinksTo(doc({ type: 'blockquote', content: [para(mention(A))] }), A)).toBe(true);
	});

	it('finds a sub-page card', () => {
		expect(docLinksTo(doc(sub(A)), A)).toBe(true);
		expect(docLinksTo(doc(sub(B)), A)).toBe(false);
	});

	it('does not match text, other attributes or other node types that merely contain the id', () => {
		expect(docLinksTo(doc(para({ type: 'text', text: `https://x.test/p/${A}` })), A)).toBe(false);
		expect(docLinksTo(doc({ type: 'image', attrs: { src: `/api/files/${A}`, id: A } }), A)).toBe(false);
		expect(docLinksTo(doc({ type: 'paragraph', attrs: { id: A } }), A)).toBe(false);
		expect(docLinksTo(doc(para({ type: 'text', text: A, marks: [{ type: 'link', attrs: { href: `/p/${A}` } }] })), A)).toBe(false);
		expect(docLinksTo(doc({ type: 'pageMention', attrs: { href: A } }), A)).toBe(false);
		expect(docLinksTo(doc(mention(A.toUpperCase())), A)).toBe(false);
	});

	it('survives garbage and very deep documents without throwing', () => {
		for (const bad of [null, undefined, 3, 'text', [], {}, { content: 'x' }, doc(null, 7, 'x', [])]) expect(docLinksTo(bad, A)).toBe(false);
		expect(docLinksTo(doc(para(mention(A))), 'not-an-id')).toBe(false);
		let deep: unknown = para(mention(A));
		for (let i = 0; i < 100_000; i++) deep = { type: 'blockquote', content: [deep] };
		expect(docLinksTo(doc(deep), A)).toBe(true);
	});
});

describe('linkedPageIds', () => {
	it('lists each linked page once, in document order, ignoring malformed ids', () => {
		const d = doc(para(mention(B), mention(A), mention(B)), sub(A), sub('nope'), mention(undefined));
		expect(linkedPageIds(d)).toEqual([B, A]);
		expect(linkedPageIds(doc(para({ type: 'text', text: 'none' })))).toEqual([]);
	});
});
