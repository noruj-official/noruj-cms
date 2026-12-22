import { describe, expect, it } from 'vitest';
import { ApiError } from '../api.js';
import { classifyFailure, loadEmbedded } from '../components/database/embed/embed-state.js';
import { docToHtml } from '../html-export.js';
import { docToMarkdown, importMarkdown, markdownToDoc, type DocNode } from '../markdown.js';
import { toPreviewBlocks } from '../page-doc.js';
import { extractDocText } from '../search-text.js';
import { docToText } from '../text-export.js';
import { databaseNode, databasePlaceholder, DATABASE_VIEW, isEmbeddable, parseDatabasePlaceholder, validViewId } from './database-embed.js';
import { docLinksTo, linkedPageIds } from './page-links.js';

const A = '3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b';
const B = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const text = (t: string): DocNode => ({ type: 'text', text: t });
const p = (...content: DocNode[]): DocNode => (content.length ? { type: 'paragraph', content } : { type: 'paragraph' });
const embed = (id: unknown, view?: unknown): DocNode => ({ type: DATABASE_VIEW, attrs: { id, ...(view === undefined ? {} : { view }) } });
const doc = (...content: DocNode[]) => ({ type: 'doc', content });

describe('database-embed helpers', () => {
	it('accepts only a lowercase uuid as the database id and a plain id as the view', () => {
		expect(databaseNode(A, 'v1')).toEqual({ type: DATABASE_VIEW, attrs: { id: A, view: 'v1' } });
		expect(databaseNode(A)).toEqual({ type: DATABASE_VIEW, attrs: { id: A } });
		expect(databaseNode(A, 'bad view!')).toEqual({ type: DATABASE_VIEW, attrs: { id: A } });
		expect(databaseNode(A.toUpperCase())).toBeNull();
		expect(databaseNode('"><script>')).toBeNull();
		expect(validViewId('a'.repeat(41))).toBeNull();
		expect(validViewId('x_y-1')).toBe('x_y-1');
		expect(isEmbeddable({ kind: 'database' })).toBe(true);
		expect(isEmbeddable({ kind: 'doc' })).toBe(false);
	});

	it('writes and reads the [[database:<id>]] placeholder', () => {
		expect(databasePlaceholder(A)).toBe(`[[database:${A}]]`);
		expect(databasePlaceholder('nope')).toBe('');
		expect(parseDatabasePlaceholder(`  [[database:${A}]] `)).toBe(A);
		expect(parseDatabasePlaceholder(`see [[database:${A}]]`)).toBeNull();
		expect(parseDatabasePlaceholder(`[[database:${A.toUpperCase()}]]`)).toBeNull();
		expect(parseDatabasePlaceholder(`[[page:${A}]]`)).toBeNull();
	});
});

describe('Markdown', () => {
	it('exports an embed as a paragraph of its own and never anything but a well-formed id', () => {
		expect(docToMarkdown(doc(p(text('before')), embed(A), p(text('after'))))).toBe(`before\n\n[[database:${A}]]\n\nafter\n`);
		expect(docToMarkdown(doc(embed(`${A}\n# injected`), embed('x'), embed(undefined), p(text('z'))))).toBe('z\n');
	});

	it('imports a paragraph that is only the placeholder as an embed again (the round trip), and keeps other text as text', () => {
		const out = docToMarkdown(doc(p(text('Intro')), embed(A, 'v1'), p(text('Outro'))));
		const { doc: back } = importMarkdown(out);
		expect(back.content).toEqual([p(text('Intro')), { type: DATABASE_VIEW, attrs: { id: A } }, p(text('Outro'))]); // the tab is not part of Markdown
		expect(docToMarkdown(back)).toBe(`Intro\n\n[[database:${A}]]\n\nOutro\n`);

		const inline = markdownToDoc(`See [[database:${A}]] here\n\n[[database:not-an-id]]\n\n[[database:${A.toUpperCase()}]]\n`);
		expect(JSON.stringify(inline)).not.toContain(DATABASE_VIEW);
		expect(inline.content).toHaveLength(3);
	});

	it('a placeholder inside a quote or a list item becomes an embed that the editor schema accepts there', () => {
		const quote = markdownToDoc(`> [[database:${A}]]\n`);
		expect(quote.content[0]).toEqual({ type: 'blockquote', content: [{ type: DATABASE_VIEW, attrs: { id: A } }] });
		const list = markdownToDoc(`- [[database:${A}]]\n`);
		const item = list.content[0]!.content![0]!;
		expect(item.content![0]).toEqual({ type: 'paragraph' }); // a list item starts with a paragraph
		expect(item.content![1]).toEqual({ type: DATABASE_VIEW, attrs: { id: A } });
	});
});

describe('HTML, plain text and version previews', () => {
	it('reads as "Database: <title>" when the server labelled it, else as "[database]"; never as markup', () => {
		const labelled: DocNode = { type: DATABASE_VIEW, attrs: { id: A, label: 'Q3 <b>plan</b>' } };
		const html = docToHtml(doc(labelled, embed(B)));
		expect(html).toContain('<span class="chip">Database: Q3 &lt;b&gt;plan&lt;/b&gt;</span>');
		expect(html).toContain('<span class="chip">Database: [database]</span>');
		expect(html).not.toContain('<b>plan</b>');
		expect(docToText(doc(p(text('hi')), labelled, embed(B)))).toBe('hi\n\nDatabase: Q3 <b>plan</b>\n\nDatabase: [database]\n');
	});

	it('shows in a read-only version preview and stays out of search text', () => {
		const blocks = toPreviewBlocks(doc(p(text('a')), embed(A)));
		expect(blocks).toHaveLength(2);
		expect(blocks[1]).toMatchObject({ kind: 'text', runs: [{ text: 'Embedded database', italic: true }] });
		expect(extractDocText(doc(p(text('a')), embed(A, 'v1'), p(text('b'))))).toBe('a b');
	});
});

describe('backlinks', () => {
	it('a document that embeds a database links to it, anywhere in the tree, by its id attribute only', () => {
		expect(docLinksTo(doc(embed(A)), A)).toBe(true);
		expect(docLinksTo(doc({ type: 'blockquote', content: [embed(A)] }), A)).toBe(true);
		expect(docLinksTo(doc(embed(B)), A)).toBe(false);
		expect(docLinksTo(doc(embed('x'), p(text(A))), A)).toBe(false);
		expect(linkedPageIds(doc(embed(A), p({ type: 'pageMention', attrs: { id: B } }), embed(A)))).toEqual([A, B]);
	});
});

describe('loading an embedded database', () => {
	const page = (over: Record<string, unknown> = {}) => ({ id: A, kind: 'database', trashed_at: null, schema: { properties: [], views: [] }, ...over }) as never;
	const api = (getPage: () => Promise<unknown>, listRows: () => Promise<unknown>) => ({ getPage, listRows }) as never;

	it('returns the page and its rows', async () => {
		const r = await loadEmbedded(A, api(async () => page(), async () => []));
		expect(r.ok).toBe(true);
	});

	it('a missing database, another user\u2019s database (both 404), a document and a trashed database are unavailable', async () => {
		const notFound = async () => {
			throw new ApiError(404, 'page not found');
		};
		expect(await loadEmbedded(A, api(notFound, notFound))).toEqual({ ok: false, failure: { kind: 'unavailable', reason: 'missing' } });
		expect(await loadEmbedded(A, api(async () => page({ kind: 'doc' }), async () => []))).toEqual({ ok: false, failure: { kind: 'unavailable', reason: 'not-database' } });
		expect(await loadEmbedded(A, api(async () => page({ trashed_at: 5 }), notFound))).toEqual({ ok: false, failure: { kind: 'unavailable', reason: 'trashed' } });
		const conflict = async () => {
			throw new ApiError(409, 'database is in the trash');
		};
		expect(await loadEmbedded(A, api(async () => page(), conflict))).toEqual({ ok: false, failure: { kind: 'unavailable', reason: 'trashed' } });
	});

	it('never asks the server about an id that is not a page id', async () => {
		let asked = false;
		const spy = async () => {
			asked = true;
			return page();
		};
		expect(await loadEmbedded('../../x', api(spy, spy))).toEqual({ ok: false, failure: { kind: 'unavailable', reason: 'invalid' } });
		expect(asked).toBe(false);
	});

	it('a network or server failure is an error to retry, not "unavailable"', () => {
		expect(classifyFailure(new TypeError('Failed to fetch'))).toEqual({ kind: 'error', message: 'Could not reach the server.' });
		expect(classifyFailure(new ApiError(500, 'boom'))).toEqual({ kind: 'error', message: 'boom' });
		expect(classifyFailure(new ApiError(401, 'x')).kind).toBe('error');
	});
});
