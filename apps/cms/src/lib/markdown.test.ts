import { describe, expect, it } from 'vitest';
import { docToMarkdown, importMarkdown, markdownToDoc, pageToMarkdown, type DocNode } from './markdown.js';

// ---------------------------------------------------------------------------------------------- helpers

const text = (t: string, ...marks: (string | { type: string; attrs?: Record<string, unknown> })[]): DocNode => ({
	type: 'text',
	text: t,
	...(marks.length ? { marks: marks.map((m) => (typeof m === 'string' ? { type: m } : m)) } : {})
});
const p = (...content: DocNode[]): DocNode => (content.length ? { type: 'paragraph', content } : { type: 'paragraph' });
const doc = (...content: DocNode[]) => ({ type: 'doc', content });
const h = (level: number, t: string): DocNode => ({ type: 'heading', attrs: { level }, content: [text(t)] });
const li = (...content: DocNode[]): DocNode => ({ type: 'listItem', content });
const ul = (...items: DocNode[]): DocNode => ({ type: 'bulletList', content: items });
const link = (href: string) => ({ type: 'link', attrs: { href } });

const md = (...content: DocNode[]) => docToMarkdown(doc(...content));

const BLOCKS = new Set(['paragraph', 'heading', 'blockquote', 'bulletList', 'orderedList', 'taskList', 'codeBlock', 'horizontalRule', 'image', 'table']);
const MARKS = new Set(['bold', 'italic', 'strike', 'code', 'link']);

/** What the editor schema needs: no empty text nodes, items start with a paragraph, only known nodes and marks. */
function assertValid(node: DocNode, parent = 'root'): void {
	switch (node.type) {
		case 'doc':
			expect(node.content?.length, 'doc has a block').toBeGreaterThan(0);
			for (const c of node.content!) {
				expect(BLOCKS.has(c.type), `top-level ${c.type}`).toBe(true);
				assertValid(c, 'doc');
			}
			return;
		case 'text': {
			expect(typeof node.text === 'string' && node.text.length > 0, 'non-empty text node').toBe(true);
			const names = (node.marks ?? []).map((m) => m.type);
			for (const m of node.marks ?? []) {
				expect(MARKS.has(m.type), `mark ${m.type}`).toBe(true);
				if (m.type === 'link') expect(String(m.attrs?.href)).toMatch(/^(https?:\/\/|mailto:)/i);
			}
			if (names.includes('code')) expect(names, 'code excludes other marks').toEqual(['code']);
			expect(new Set(names).size).toBe(names.length);
			return;
		}
		case 'hardBreak':
			return;
		case 'image':
			expect(String(node.attrs?.src)).toMatch(/^\/api\/files\//);
			return;
		case 'paragraph':
		case 'heading':
		case 'codeBlock':
			for (const c of node.content ?? []) {
				expect(['text', 'hardBreak'].includes(c.type), `${node.type} > ${c.type}`).toBe(true);
				assertValid(c, node.type);
			}
			return;
		case 'blockquote':
			expect(node.content?.length, 'blockquote is not empty').toBeGreaterThan(0);
			for (const c of node.content!) assertValid(c, 'blockquote');
			return;
		case 'bulletList':
		case 'orderedList':
		case 'taskList': {
			expect(node.content?.length).toBeGreaterThan(0);
			for (const c of node.content!) {
				expect(c.type).toBe(node.type === 'taskList' ? 'taskItem' : 'listItem');
				expect(c.content![0]!.type, 'item starts with a paragraph').toBe('paragraph');
				for (const k of c.content!) assertValid(k, c.type);
			}
			return;
		}
		case 'table':
			for (const row of node.content!) {
				expect(row.type).toBe('tableRow');
				for (const cell of row.content!) {
					expect(['tableHeader', 'tableCell']).toContain(cell.type);
					expect(cell.content![0]!.type).toBe('paragraph');
					for (const k of cell.content!) assertValid(k, 'cell');
				}
			}
			return;
		case 'horizontalRule':
			return;
		default:
			throw new Error(`unexpected node ${node.type} in ${parent}`);
	}
}

const imp = (src: string, opts?: Parameters<typeof importMarkdown>[1]) => {
	const r = importMarkdown(src, opts);
	assertValid(r.doc as DocNode);
	return r;
};
const body = (src: string, opts?: Parameters<typeof importMarkdown>[1]) => imp(src, opts).doc.content;

// ---------------------------------------------------------------------------------------------- export

describe('docToMarkdown: blocks', () => {
	it('is empty for an empty document and for junk', () => {
		expect(docToMarkdown(doc(p()))).toBe('');
		expect(docToMarkdown(doc())).toBe('');
		expect(docToMarkdown(null)).toBe('');
		expect(docToMarkdown(42)).toBe('');
		expect(docToMarkdown('x')).toBe('');
		expect(docToMarkdown({ type: 'doc', content: [null, 1, 'x', [], {}] })).toBe('');
	});

	it('writes headings, clamping levels 4-6 to 3', () => {
		expect(md(h(1, 'One'), h(2, 'Two'), h(3, 'Three'), h(4, 'Four'), h(6, 'Six'))).toBe('# One\n\n## Two\n\n### Three\n\n### Four\n\n### Six\n');
		expect(md({ type: 'heading', content: [text('no level')] })).toBe('# no level\n');
		expect(md(h(2, ''))).toBe('');
	});

	it('writes paragraphs separated by a blank line and skips empty ones', () => {
		expect(md(p(text('a')), p(), p(text('b')))).toBe('a\n\nb\n');
	});

	it('writes a hard break as a backslash line break and drops one at the end of a paragraph', () => {
		expect(md(p(text('a'), { type: 'hardBreak' }, text('b')))).toBe('a\\\nb\n');
		expect(md(p(text('a'), { type: 'hardBreak' }))).toBe('a\n');
	});

	it('writes bullet, ordered (with start) and task lists, nested', () => {
		const nested = ul(li(p(text('a')), ul(li(p(text('a1'))), li(p(text('a2'))))), li(p(text('b'))));
		expect(md(nested)).toBe('- a\n  - a1\n  - a2\n- b\n');
		const ordered = { type: 'orderedList', attrs: { start: 3 }, content: [li(p(text('x'))), li(p(text('y')))] };
		expect(md(ordered)).toBe('3. x\n4. y\n');
		const tasks = {
			type: 'taskList',
			content: [
				{ type: 'taskItem', attrs: { checked: true }, content: [p(text('done'))] },
				{ type: 'taskItem', attrs: { checked: false }, content: [p(text('todo'))] }
			]
		};
		expect(md(tasks)).toBe('- [x] done\n- [ ] todo\n');
	});

	it('indents ordered-list continuation by the marker width and separates multi-paragraph items', () => {
		const items = Array.from({ length: 10 }, (_, i) => li(i === 9 ? p(text('ten')) : p(text(`n${i}`))));
		const out = md({ type: 'orderedList', content: [...items.slice(0, 9), li(p(text('ten')), p(text('more')))] });
		expect(out).toContain('10. ten\n\n    more');
	});

	it('uses a different marker for lists that follow each other so they do not merge', () => {
		const out = md(ul(li(p(text('a')))), ul(li(p(text('b')))));
		expect(out).toBe('- a\n\n* b\n');
		expect(markdownToDoc(out).content).toHaveLength(2);
	});

	it('writes blockquotes, nested', () => {
		expect(md({ type: 'blockquote', content: [p(text('q')), { type: 'blockquote', content: [p(text('inner'))] }] })).toBe('> q\n>\n> > inner\n');
	});

	it('writes fenced code with the language and a fence longer than any backtick run inside', () => {
		const code = (t: string, language: unknown = null): DocNode => ({ type: 'codeBlock', attrs: { language }, content: t ? [text(t)] : undefined } as DocNode);
		expect(md(code('let a = 1;\nlet b = 2;', 'ts'))).toBe('```ts\nlet a = 1;\nlet b = 2;\n```\n');
		expect(md(code('use ``` fences'))).toBe('````\nuse ``` fences\n````\n');
		expect(md(code(''))).toBe('```\n```\n');
		expect(md(code('x', 'bad lang`\n'))).toBe('```\nx\n```\n'); // an unsafe language name is dropped
	});

	it('writes a horizontal rule', () => {
		expect(md(p(text('a')), { type: 'horizontalRule' }, p(text('b')))).toBe('a\n\n---\n\nb\n');
	});

	it('flattens deep structures instead of overflowing the stack', () => {
		let node: DocNode = p(text('deep'));
		for (let i = 0; i < 20_000; i++) node = { type: 'blockquote', content: [node] };
		const out = md(node);
		expect(out).toContain('deep');
		const cyclic: Record<string, unknown> = { type: 'blockquote', content: [] };
		(cyclic.content as unknown[]).push(cyclic, { type: 'paragraph', content: [{ type: 'text', text: 'loop' }] });
		expect(() => md(cyclic as DocNode)).not.toThrow();
	});
});

describe('docToMarkdown: inline', () => {
	it('writes bold, italic, strike and inline code', () => {
		expect(md(p(text('a '), text('b', 'bold'), text(' '), text('i', 'italic'), text(' '), text('s', 'strike'), text(' '), text('c', 'code')))).toBe('a **b** *i* ~~s~~ `c`\n');
	});

	it('nests marks and merges neighbours that share a mark', () => {
		expect(md(p(text('x', 'bold'), text('y', 'bold', 'italic'), text('z', 'bold')))).toBe('**x*y*z**\n');
		expect(md(p(text('both', 'bold', 'italic')))).toBe('***both***\n');
	});

	it('moves whitespace outside of delimiters and drops empty marks', () => {
		expect(md(p(text('a'), text(' b ', 'bold'), text('c')))).toBe('a **b** c\n');
		expect(md(p(text('a'), text('  ', 'bold'), text('b')))).toBe('a  b\n');
	});

	it('keeps http(s) and mailto links and turns everything else into plain text', () => {
		expect(md(p(text('site', link('https://example.com/a?b=1&c=2'))))).toBe('[site](https://example.com/a?b=1&c=2)\n');
		expect(md(p(text('mail', link('mailto:me@example.com'))))).toBe('[mail](mailto:me@example.com)\n');
		for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'ftp://x', '/relative', 'JaVaScRiPt:alert(1)', ' javascript:x', 'https://a b']) {
			const out = md(p(text('click', link(bad))));
			expect(out, bad).toBe('click\n');
		}
	});

	it('escapes parentheses and spaces in link targets', () => {
		expect(md(p(text('w', link('https://en.wikipedia.org/wiki/Foo_(bar)'))))).toBe('[w](https://en.wikipedia.org/wiki/Foo_\\(bar\\))\n');
	});

	it('ignores marks that have no Markdown form but keeps the text', () => {
		expect(md(p(text('u', 'underline'), text(' '), text('h', { type: 'highlight', attrs: { color: 'yellow' } }), text(' '), text('c', { type: 'textColor', attrs: { color: 'red' } })))).toBe('u h c\n');
		expect(md({ type: 'paragraph', attrs: { textAlign: 'center' }, content: [text('centred')] })).toBe('centred\n');
	});

	it('escapes characters that would be read as formatting', () => {
		expect(md(p(text('1 * 2 _ [x] <b> ~~ \\ `')))).toBe('1 \\* 2 \\_ \\[x\\] \\<b> \\~\\~ \\\\ \\`\n');
		expect(md(p(text('snake_case_name')))).toBe('snake_case_name\n');
	});

	it('escapes line starts that would become headings, quotes, lists, rules or code', () => {
		expect(md(p(text('# not a heading')))).toBe('\\# not a heading\n');
		expect(md(p(text('> not a quote')))).toBe('\\> not a quote\n');
		expect(md(p(text('- not a list')))).toBe('\\- not a list\n');
		expect(md(p(text('+ not a list')))).toBe('\\+ not a list\n');
		expect(md(p(text('1. not a list')))).toBe('1\\. not a list\n');
		expect(md(p(text('---')))).toBe('\\---\n');
		expect(md(p(text('===')))).toBe('\\===\n');
		expect(md(p(text('    spaced')))).not.toMatch(/^ {4}/);
		expect(md(p(text('#hashtag 2024. is fine')))).toBe('#hashtag 2024. is fine\n');
	});

	it('writes images with their relative file URL and falls back to the alt text otherwise', () => {
		const img = (src: string, alt = 'pic'): DocNode => ({ type: 'image', attrs: { src, alt } });
		expect(md(img('/api/files/user1234/0b0f2d9c-5b53-4b8f-8f3c-0d1e7a3b1c11', 'a [cat]'))).toBe('![a \\[cat\\]](/api/files/user1234/0b0f2d9c-5b53-4b8f-8f3c-0d1e7a3b1c11)\n');
		expect(md(img('https://example.com/x.png'))).toBe('![pic](https://example.com/x.png)\n');
		expect(md(img('data:image/png;base64,AAAA'))).toBe('pic\n');
		expect(md(img('javascript:alert(1)'))).toBe('pic\n');
		expect(md(img('/api/files/../../etc/passwd'))).toBe('pic\n');
		expect(md(p(text('before '), img('/api/files/k1/k2'), text(' after')))).toBe('before ![pic](/api/files/k1/k2) after\n');
	});

	it('writes inline code with backticks and padding where needed', () => {
		expect(md(p(text('a`b', 'code')))).toBe('``a`b``\n');
		expect(md(p(text('`x`', 'code')))).toBe('`` `x` ``\n');
		expect(md(p(text(' pad ', 'code')))).toBe('`  pad  `\n');
	});
});

describe('docToMarkdown: nodes the editor adds', () => {
	it('writes a callout as a blockquote that starts with its emoji', () => {
		expect(md({ type: 'callout', attrs: { icon: '💡' }, content: [p(text('Tip')), p(text('more'))] })).toBe('> 💡 Tip\n>\n> more\n');
		expect(md({ type: 'callout', attrs: { icon: '⚠️' }, content: [h(2, 'Heads up')] })).toBe('> ⚠️\n>\n> ## Heads up\n');
		expect(md({ type: 'callout', content: [p(text('no icon attr'))] })).toBe('> no icon attr\n');
	});

	it('writes a details block as a bullet: summary first, content indented', () => {
		const d: DocNode = {
			type: 'details',
			content: [
				{ type: 'detailsSummary', content: [text('More')] },
				{ type: 'detailsContent', content: [p(text('hidden')), ul(li(p(text('x'))))] }
			]
		};
		expect(md(d)).toBe('- More\n\n  hidden\n  - x\n');
		expect(md({ type: 'details', content: [{ type: 'detailsSummary', content: [text('Only a summary')] }, { type: 'detailsContent', content: [p()] }] })).toBe('- Only a summary\n');
	});

	it('writes tables as GFM with the first row as header and cells flattened to inline text', () => {
		const cell = (type: string, ...c: DocNode[]): DocNode => ({ type, content: c.length ? c : [p()] });
		const table: DocNode = {
			type: 'table',
			content: [
				{ type: 'tableRow', content: [cell('tableHeader', p(text('Name'))), cell('tableHeader', p(text('Note')))] },
				{ type: 'tableRow', content: [cell('tableCell', p(text('a|b', 'bold'))), cell('tableCell', p(text('one')), p(text('two')), ul(li(p(text('three')))))] },
				{ type: 'tableRow', content: [cell('tableCell')] }
			]
		};
		expect(md(table)).toBe('| Name | Note |\n| --- | --- |\n| **a\\|b** | one two three |\n|  |  |\n');
	});

	it('survives a table without rows or cells', () => {
		expect(md({ type: 'table', content: [] })).toBe('');
		expect(md({ type: 'table', content: [{ type: 'tableRow', content: [] }] })).toBe('');
	});

	it('keeps the text of unknown nodes and marks, never throwing', () => {
		expect(md({ type: 'columns', content: [{ type: 'column', content: [p(text('left'))] }, { type: 'column', content: [p(text('right'))] }] })).toBe('left\n\nright\n');
		expect(md({ type: 'mystery', content: [text('inline '), text('text', { type: 'sparkle' })] })).toBe('inline text\n');
		expect(md({ type: 'embed', text: 'visible' } as DocNode)).toBe('visible\n');
		expect(md({ type: 'embed', attrs: { url: 'https://x' } })).toBe('');
		expect(md(p(text('a'), { type: 'mention', content: [text('@bob')] }, text('c')))).toBe('a@bobc\n');
		expect(md({ type: 'toggle', content: [{ type: 'toggleSummary', content: [text('s')] }, { type: 'toggleBody', content: [p(text('b'))] }] })).toBe('s\n\nb\n');
	});
});

describe('docToMarkdown: links to other pages', () => {
	const A = '3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b';
	const B = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
	const mention = (id: unknown): DocNode => ({ type: 'pageMention', attrs: { id } });
	const subPage = (id: unknown): DocNode => ({ type: 'subPage', attrs: { id } });

	it('exports a mention as a [[page:<id>]] placeholder in the middle of its sentence', () => {
		expect(md(p(text('See '), mention(A), text(' for details.')))).toBe(`See [[page:${A}]] for details.\n`);
		expect(md(p(mention(A)))).toBe(`[[page:${A}]]\n`);
		expect(md(p(text('a', 'bold'), mention(A), text('b', 'bold')))).toBe(`**a**[[page:${A}]]**b**\n`);
	});

	it('exports a sub-page card as a paragraph of its own and keeps its neighbours', () => {
		expect(md(p(text('before')), subPage(B), p(text('after')))).toBe(`before\n\n[[page:${B}]]\n\nafter\n`);
		expect(md(ul(li(p(text('x'), mention(A)))))).toBe(`- x[[page:${A}]]\n`);
	});

	it('works inside table cells and headings, on one line', () => {
		const cell: DocNode = { type: 'tableCell', content: [p(mention(A))] };
		const head: DocNode = { type: 'tableHeader', content: [p(text('h'))] };
		expect(md({ type: 'table', content: [{ type: 'tableRow', content: [head] }, { type: 'tableRow', content: [cell] }] })).toBe(`| h |\n| --- |\n| [[page:${A}]] |\n`);
		expect(md({ type: 'heading', attrs: { level: 2 }, content: [text('Go to '), mention(A)] })).toBe(`## Go to [[page:${A}]]\n`);
	});

	it('never writes anything but a well-formed id (no title, no free text)', () => {
		expect(md(p(text('x'), mention('not an id'), mention(undefined), mention(`${A}\n# injected`), text('y')))).toBe('xy\n');
		expect(md(subPage('"><script>'), p(text('z')))).toBe('z\n');
		expect(md(p(mention(A.toUpperCase())))).toBe('');
	});

	it('the importer keeps the placeholder as plain text: it never invents a link or a mention', () => {
		const { doc: imported } = importMarkdown(`See [[page:${A}]] here\n\n[[page:${B}]]\n`);
		const json = JSON.stringify(imported);
		expect(json).not.toContain('pageMention');
		expect(json).not.toContain('subPage');
		expect(json).not.toContain('"link"');
		expect(imported.content.map((b) => (b.content ?? []).map((c) => c.text).join(''))).toEqual([`See [[page:${A}]] here`, `[[page:${B}]]`]);
	});

	it('a page with links exports with its title and re-imports as visible text (a later export escapes it, as any literal text)', () => {
		const out = pageToMarkdown('Index', doc(p(text('Read '), mention(A)), subPage(B)));
		expect(out).toBe(`# Index\n\nRead [[page:${A}]]\n\n[[page:${B}]]\n`);
		const { doc: back, title } = importMarkdown(out);
		expect(title).toBe('Index');
		expect(docToMarkdown(back)).toBe(`Read \\[\\[page:${A}\\]\\]\n\n\\[\\[page:${B}\\]\\]\n`);
	});
});

describe('pageToMarkdown', () => {
	it('puts the title first as a level-1 heading', () => {
		expect(pageToMarkdown('My *page*', doc(p(text('body'))))).toBe('# My \\*page\\*\n\nbody\n');
		expect(pageToMarkdown('', doc(p(text('body'))))).toBe('body\n');
		expect(pageToMarkdown('Only title', doc(p()))).toBe('# Only title\n');
		expect(pageToMarkdown('Multi\nline', doc())).toBe('# Multi line\n');
		expect(pageToMarkdown('C #', doc())).toBe('# C \\#\n');
	});
});

// ---------------------------------------------------------------------------------------------- import

describe('importMarkdown: blocks', () => {
	it('gives an empty document a single empty paragraph', () => {
		expect(markdownToDoc('')).toEqual(doc(p()));
		expect(markdownToDoc('\n\n   \n')).toEqual(doc(p()));
		expect(markdownToDoc(undefined as unknown as string)).toEqual(doc(p()));
	});

	it('reads headings and clamps levels 4-6 to 3', () => {
		const out = body('intro\n\n# a\n\n## b\n\n### c\n\n#### d\n\n###### f\n\n####### seven\n\n#hash');
		expect(out.map((n) => (n.type === 'heading' ? n.attrs!.level : n.type))).toEqual(['paragraph', 1, 2, 3, 3, 3, 'paragraph', 'paragraph']);
		expect(body('## Closing ##')[0]).toEqual(h(2, 'Closing'));
		expect(body('#')[0]).toEqual({ type: 'heading', attrs: { level: 1 } });
	});

	it('reads setext headings', () => {
		expect(body('intro\n\nTitle\n=====\n\nSub\n---')).toEqual([p(text('intro')), h(1, 'Title'), h(2, 'Sub')]);
	});

	it('joins soft line breaks with a space and reads hard breaks (backslash, two spaces, <br>)', () => {
		expect(body('one\ntwo')).toEqual([p(text('one two'))]);
		expect(body('one\\\ntwo')).toEqual([p(text('one'), { type: 'hardBreak' }, text('two'))]);
		expect(body('one  \ntwo')).toEqual([p(text('one'), { type: 'hardBreak' }, text('two'))]);
		expect(body('one<br>two<BR/>three')).toEqual([p(text('one'), { type: 'hardBreak' }, text('two'), { type: 'hardBreak' }, text('three'))]);
		expect(body('escaped\\\\\nbackslash')).toEqual([p(text('escaped\\ backslash'))]);
		expect(body('ends with a backslash\\')).toEqual([p(text('ends with a backslash\\'))]);
	});

	it('reads thematic breaks in all spellings', () => {
		expect(body('a\n\n---\n\n***\n\n___\n\n- - -')).toEqual([p(text('a')), ...Array.from({ length: 4 }, () => ({ type: 'horizontalRule' }))]);
	});

	it('reads blockquotes: nested, lazy continuation, and with other blocks inside', () => {
		expect(body('> a\n> b')).toEqual([{ type: 'blockquote', content: [p(text('a b'))] }]);
		expect(body('> a\nlazy')).toEqual([{ type: 'blockquote', content: [p(text('a lazy'))] }]);
		expect(body('> a\n>\n> > inner')).toEqual([{ type: 'blockquote', content: [p(text('a')), { type: 'blockquote', content: [p(text('inner'))] }] }]);
		expect(body('> # head\n> - item')[0]!.content!.map((n) => n.type)).toEqual(['heading', 'bulletList']);
		expect(body('>')).toEqual([{ type: 'blockquote', content: [p()] }]);
		expect(body('> a\n\n> b')).toHaveLength(2);
	});

	it('reads fenced code (backticks and tildes, language, unterminated) and indented code', () => {
		expect(body('```ts\nlet a = 1;\n\nlet b;\n```')).toEqual([{ type: 'codeBlock', attrs: { language: 'ts' }, content: [text('let a = 1;\n\nlet b;')] }]);
		expect(body('~~~\nplain\n~~~')).toEqual([{ type: 'codeBlock', attrs: { language: null }, content: [text('plain')] }]);
		expect(body('````\n```\ninside\n```\n````')[0]!.content![0]!.text).toBe('```\ninside\n```');
		expect(body('```js\nno end')[0]).toEqual({ type: 'codeBlock', attrs: { language: 'js' }, content: [text('no end')] });
		expect(body('```\n```')[0]).toEqual({ type: 'codeBlock', attrs: { language: null } });
		expect(body('```{.python .numberLines}\nx\n```')[0]!.attrs!.language).toBeNull();
		// the editor's own language names; common spellings are mapped onto them, unknown ones are kept, "text" is none
		const lang = (info: string) => body('```' + info + '\nx\n```')[0]!.attrs!.language;
		expect(['typescript', 'TSX', 'Javascript', 'py', 'sh', 'rs', 'JSONC', 'htm'].map(lang)).toEqual(['ts', 'ts', 'js', 'python', 'bash', 'rust', 'json', 'html']);
		expect(['text', 'plaintext', 'go', 'c++', 'constructor', '__proto__'].map(lang)).toEqual([null, null, 'go', 'c++', 'constructor', '__proto__']);
		expect(body('    indented\n\n      more\n\nafter')).toEqual([{ type: 'codeBlock', attrs: { language: null }, content: [text('indented\n\n  more')] }, p(text('after'))]);
		expect(body('```\n<b>*not* parsed</b>\n```')[0]!.content![0]!.text).toBe('<b>*not* parsed</b>');
	});

	it('reads bullet, ordered and task lists, nested', () => {
		const out = body('- a\n- b\n  - c\n    - d\n- e');
		expect(out).toHaveLength(1);
		expect(out[0]!.type).toBe('bulletList');
		expect(out[0]!.content).toHaveLength(3);
		expect(out[0]!.content![1]!.content![1]!.content![0]!.content![1]!.type).toBe('bulletList');

		const ordered = body('3. x\n4. y\n5) z');
		expect(ordered[0]).toMatchObject({ type: 'orderedList', attrs: { start: 3 } });
		expect(ordered[0]!.content).toHaveLength(2);
		expect(ordered[1]).toMatchObject({ type: 'orderedList', attrs: { start: 5 } }); // another delimiter = another list

		expect(body('- [ ] todo\n- [x] done\n- [X] also done')[0]).toEqual({
			type: 'taskList',
			content: [
				{ type: 'taskItem', attrs: { checked: false }, content: [p(text('todo'))] },
				{ type: 'taskItem', attrs: { checked: true }, content: [p(text('done'))] },
				{ type: 'taskItem', attrs: { checked: true }, content: [p(text('also done'))] }
			]
		});
	});

	it('splits a list that mixes tasks and plain items into separate lists', () => {
		expect(body('- a\n- [ ] b\n- [x] c\n- d').map((n) => n.type)).toEqual(['bulletList', 'taskList', 'bulletList']);
	});

	it('handles loose lists, multi-paragraph items, lazy continuation and empty items', () => {
		expect(body('- a\n\n- b')).toHaveLength(1);
		const item = body('- first\n\n  second\n- next')[0]!.content![0]!;
		expect(item.content).toEqual([p(text('first')), p(text('second'))]);
		expect(body('- a\ncontinued')[0]!.content![0]!.content).toEqual([p(text('a continued'))]);
		expect(body('-\n- b')[0]!.content![0]).toEqual({ type: 'listItem', content: [p()] });
		expect(body('1.\n2. x')[0]!.content).toHaveLength(2);
	});

	it('keeps a paragraph before an item first, so the editor schema is satisfied', () => {
		const item = body('- # heading\n- ```\n  code\n  ```')[0]!.content!;
		expect(item[0]!.content!.map((n) => n.type)).toEqual(['paragraph', 'heading']);
		expect(item[1]!.content!.map((n) => n.type)).toEqual(['paragraph', 'codeBlock']);
	});

	it('does not treat a number or dash inside a paragraph as a list', () => {
		expect(body('born in\n2024. Great year')).toEqual([p(text('born in 2024. Great year'))]);
		expect(body('a\n-b')).toEqual([p(text('a -b'))]);
	});

	it('reads GFM tables with alignment, escaped pipes, short and long rows', () => {
		const out = body('| a | b |\n|:--|--:|\n| 1 | x\\|y |\n| 2 |\n| 3 | 4 | extra |');
		const t = out[0]!;
		expect(t.type).toBe('table');
		expect(t.content!.map((r) => r.content!.length)).toEqual([2, 2, 2, 2]);
		expect(t.content![0]!.content!.every((c) => c.type === 'tableHeader')).toBe(true);
		expect(t.content![1]!.content![1]!.content![0]).toEqual(p(text('x|y')));
		expect(t.content![2]!.content![1]!.content![0]).toEqual(p());
		expect(body('a | b\n--|--\n1 | 2')[0]!.type).toBe('table');
		expect(body('| a | b |\n| --- |\n| 1 | 2 |')[0]!.type).toBe('paragraph'); // header and delimiter disagree
		expect(body('| a | b |\n| --- | --- |\n\nafter')).toHaveLength(2);
	});

	it('can leave tables as text when the editor has no table extension', () => {
		const out = body('| a | b |\n| --- | --- |\n| 1 | 2 |', { tables: false });
		expect(out.every((n) => n.type !== 'table')).toBe(true);
	});

	it('removes HTML comments and keeps other HTML as visible text', () => {
		expect(body('<!-- gone -->\n\ntext')).toEqual([p(text('text'))]);
		expect(body('<!--\nmulti\nline\n-->\n\ntext')).toEqual([p(text('text'))]);
		expect(body('<!-- never closed\n\ntext')).toHaveLength(2);
		expect(body('<div onclick="x()">hi</div>')).toEqual([p(text('<div onclick="x()">hi</div>'))]);
	});

	it('accepts CRLF, CR and a BOM', () => {
		expect(body('\uFEFF# T\r\n\r\ntext\rmore')).toEqual([p(text('text more'))]);
		expect(imp('\uFEFF# T\r\n').title).toBe('T');
	});

	it('removes NUL characters', () => {
		expect(body('a\u0000b')).toEqual([p(text('ab'))]);
	});
});

describe('importMarkdown: title', () => {
	it('uses the first level-1 heading and removes it from the body when it comes first', () => {
		const r = imp('# My *title*\n\nbody\n\n# Later');
		expect(r.title).toBe('My title');
		expect(r.doc.content).toEqual([p(text('body')), { type: 'heading', attrs: { level: 1 }, content: [text('Later')] }]);
	});

	it('keeps the heading in the body when something precedes it', () => {
		const r = imp('intro\n\n# Real title\n\nmore');
		expect(r.title).toBe('Real title');
		expect(r.doc.content).toHaveLength(3);
	});

	it('is null without a level-1 heading, and ignores deeper headings and empty ones', () => {
		expect(imp('## Sub\n\ntext').title).toBeNull();
		expect(imp('#\n\ntext').title).toBeNull();
		expect(imp('text').title).toBeNull();
	});

	it('uses a title from front matter when there is no heading, and hides the front matter', () => {
		const r = imp('---\ntitle: "From front matter"\ntags:\n  - a\n---\n\nbody');
		expect(r.title).toBe('From front matter');
		expect(r.doc.content).toEqual([p(text('body'))]);
		expect(imp('---\ntitle: X\n---\n# Heading wins').title).toBe('Heading wins');
		// not YAML: just a rule, a paragraph and another rule
		expect(imp('---\nthis is prose, not yaml\n---\n').title).toBeNull();
	});

	it('caps the title at 300 characters and normalises whitespace', () => {
		expect(imp(`#   ${'x'.repeat(500)}`).title).toHaveLength(300);
		expect(imp('# a   b').title).toBe('a b');
	});

	it('leaves a placeholder paragraph when the title was the only content', () => {
		expect(imp('# Only').doc.content).toEqual([p()]);
	});
});

describe('importMarkdown: inline', () => {
	it('reads bold, italic, strike and code', () => {
		expect(body('a **b** *c* _d_ __e__ ~~f~~ `g`')).toEqual([
			p(text('a '), text('b', 'bold'), text(' '), text('c', 'italic'), text(' '), text('d', 'italic'), text(' '), text('e', 'bold'), text(' '), text('f', 'strike'), text(' '), text('g', 'code'))
		]);
	});

	it('nests emphasis and handles triple delimiters', () => {
		expect(body('**bold *and italic* bold**')).toEqual([p(text('bold ', 'bold'), text('and italic', 'bold', 'italic'), text(' bold', 'bold'))]);
		expect(body('***both***')).toEqual([p(text('both', 'bold', 'italic'))]);
		expect(body('**a***b*')).toEqual([p(text('a', 'bold'), text('b', 'italic'))]);
	});

	it('does not read intraword underscores, spaced stars or unmatched delimiters as formatting', () => {
		expect(body('snake_case_name and 2 * 3 * 4 and **unclosed and ~single~ ~~x')).toEqual([p(text('snake_case_name and 2 * 3 * 4 and **unclosed and ~single~ ~~x'))]);
	});

	it('reads backslash escapes', () => {
		expect(body('\\*not italic\\* \\# \\[x\\] \\\\ \\q')).toEqual([p(text('*not italic* # [x] \\ \\q'))]);
	});

	it('reads code spans with backticks inside and keeps their content literal', () => {
		expect(body('`` a`b ``')).toEqual([p(text('a`b', 'code'))]);
		expect(body('`*not bold*` and ` `')).toEqual([p(text('*not bold*', 'code'), text(' and '), text(' ', 'code'))]);
		expect(body('`unclosed')).toEqual([p(text('`unclosed'))]);
		expect(body('``one ` two``')).toEqual([p(text('one ` two', 'code'))]);
	});

	it('reads links and keeps only http(s) and mailto targets', () => {
		expect(body('[site](https://example.com/a_(b)?x=1 "title") and [m](mailto:a@b.co)')).toEqual([
			p(text('site', link('https://example.com/a_(b)?x=1')), text(' and '), text('m', link('mailto:a@b.co')))
		]);
		expect(body('[x](<https://example.com/a b>)')).toEqual([p(text('x'))]); // a space makes it unsafe
		for (const bad of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html;base64,AAAA', 'vbscript:x', 'ftp://x', '/relative', '#anchor', 'file:///etc/passwd', '']) {
			expect(body(`[click](${bad})`), bad).toEqual([p(text('click'))]);
		}
		expect(body('[**bold** link](https://x.co)')).toEqual([p(text('bold', link('https://x.co'), 'bold'), text(' link', link('https://x.co')))].map(normaliseMarks));
		expect(body('<https://auto.link/x> and <mailto:a@b.co>')).toEqual([p(text('https://auto.link/x', link('https://auto.link/x')), text(' and '), text('mailto:a@b.co', link('mailto:a@b.co')))]);
		expect(body('[a](b) [c] [d][e] [f]: g')[0]).toEqual(p(text('a [c] [d][e] [f]: g')));
	});

	it('does not nest links', () => {
		const out = body('[a [b](https://inner.co) c](https://outer.co)');
		const marks = (out[0]!.content ?? []).flatMap((n) => (n.marks ?? []).map((m) => m.attrs?.href));
		expect(marks).toEqual(['https://inner.co']);
		expect((out[0]!.content ?? []).map((n) => n.text).join('')).toBe('[a b c](https://outer.co)');
	});

	it('accepts only images stored by this app, drops all others and counts them', () => {
		const r = imp('![ok](/api/files/user1234/0b0f2d9c-5b53-4b8f-8f3c-0d1e7a3b1c11) ![remote](https://example.com/x.png) ![data](data:image/png;base64,AAAA) ![js](javascript:alert(1)) ![up](/api/files/../../etc) ![q](/api/files/a/b?x=1)');
		expect(r.droppedImages).toBe(5);
		expect(r.doc.content).toEqual([{ type: 'image', attrs: { src: '/api/files/user1234/0b0f2d9c-5b53-4b8f-8f3c-0d1e7a3b1c11', alt: 'ok' } }]);
	});

	it('splits a paragraph around an image because the editor image is a block node', () => {
		expect(body('before ![a](/api/files/k1/k2) after')).toEqual([p(text('before')), { type: 'image', attrs: { src: '/api/files/k1/k2', alt: 'a' } }, p(text('after'))]);
		expect(body('![a](/api/files/k1/k2)')).toHaveLength(1);
		expect(importMarkdown('text ![a](/api/files/k1/k2)', { inlineImages: true }).doc.content).toEqual([p(text('text '), { type: 'image', attrs: { src: '/api/files/k1/k2', alt: 'a' } })]);
	});

	it('turns images in headings and table cells into their alt text', () => {
		expect(body('## ![logo](/api/files/k1/k2) Brand')[0]).toEqual(h(2, 'logo Brand'));
	});

	it('does not decode HTML entities or interpret raw HTML', () => {
		expect(body('a &amp; b <script>alert(1)</script>')).toEqual([p(text('a &amp; b <script>alert(1)</script>'))]);
	});

	it('never produces an empty text node', () => {
		for (const src of ['**', '****', '**  **', '[]()', '[](https://x.co)', '``', '` `', '~~~~', '*', '_ _', '![]()', '\\', '<>', '[ ](https://x.co)']) imp(src);
	});
});

// ---------------------------------------------------------------------------------------------- round trips

function normaliseMarks(n: DocNode): DocNode {
	return n;
}

/** Per-character (character, marks) list: whitespace carries no marks, since Markdown cannot mark it. */
function flatChars(nodes: DocNode[] | undefined): string[] {
	const out: string[] = [];
	for (const n of nodes ?? []) {
		if (n.type === 'hardBreak') out.push('\n|');
		else if (n.type === 'text') {
			const sig = (n.marks ?? []).map((m) => (m.type === 'link' ? `link:${m.attrs?.href}` : m.type)).sort().join(',');
			for (const ch of n.text!) out.push(/\s/.test(ch) ? `${ch}|` : `${ch}|${sig}`);
		}
	}
	while (out.length && /^\s/.test(out[0]!)) out.shift();
	while (out.length && /^\s/.test(out[out.length - 1]!)) out.pop();
	return out;
}

describe('round trips', () => {
	const rich = doc(
		h(1, 'Plan'),
		p(text('Plain, '), text('bold', 'bold'), text(', '), text('italic', 'italic'), text(', '), text('struck', 'strike'), text(', '), text('code()', 'code'), text(' and a '), text('link', link('https://example.com/a?b=1')), text('.')),
		p(text('line one'), { type: 'hardBreak' }, text('line two')),
		ul(li(p(text('a')), ul(li(p(text('a1'))), li(p(text('a2'), { type: 'hardBreak' }, text('more'))))), li(p(text('b '), text('bold', 'bold')))),
		{ type: 'orderedList', attrs: { start: 1 }, content: [li(p(text('first')), p(text('second para'))), li(p(text('x')))] },
		{
			type: 'taskList',
			content: [
				{ type: 'taskItem', attrs: { checked: true }, content: [p(text('done'))] },
				{ type: 'taskItem', attrs: { checked: false }, content: [p(text('todo')), { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false }, content: [p(text('sub'))] }] }] }
			]
		},
		{ type: 'blockquote', content: [p(text('quoted')), { type: 'blockquote', content: [p(text('nested'))] }] },
		{ type: 'codeBlock', attrs: { language: 'ts' }, content: [text('const a = `x`;\n\nif (a) {\n  b();\n}')] },
		{ type: 'codeBlock', attrs: { language: null }, content: [text('plain\n```\nfence inside')] },
		{ type: 'horizontalRule' },
		{ type: 'image', attrs: { src: '/api/files/user1234/0b0f2d9c-5b53-4b8f-8f3c-0d1e7a3b1c11', alt: 'a cat' } },
		h(3, 'Deep'),
		p(text('1. not a list, # not a heading, * not italic *, _ and [brackets] <tags> ~ \\ `'))
	);

	it('document -> Markdown -> document is the identity for everything the converter supports', () => {
		const back = markdownToDoc(docToMarkdown(rich));
		// the leading H1 is the title and is lifted out of the body; everything else must be unchanged
		expect(back.content).toEqual(rich.content.slice(1));
	});

	it('Markdown -> document -> Markdown is stable (a second pass changes nothing)', () => {
		const once = docToMarkdown(markdownToDoc(docToMarkdown(rich)));
		const twice = docToMarkdown(markdownToDoc(once));
		expect(twice).toBe(once);
	});

	it('page export -> import returns the same title and body', () => {
		const out = pageToMarkdown('Quarterly *review*: v2', rich.content.slice(1) as unknown as ReturnType<typeof doc>);
		const r = importMarkdown(out);
		expect(r.title).toBe('Quarterly *review*: v2');
		expect(r.doc.content).toEqual(rich.content.slice(1));
	});

	it('formatting that starts and stops inside a word survives', () => {
		const original = p(text('un'), text('believ', 'bold'), text('able, '), text('very', 'italic'), text('ish'));
		expect(docToMarkdown(doc(original))).toBe('un**believ**able, *very*ish\n');
		expect(markdownToDoc(docToMarkdown(doc(original))).content).toEqual([p(text('un'), text('believ', 'bold'), text('able, '), text('very', 'italic'), text('ish'))]);
	});

	it('a "!" before a link is escaped so the link is not read as an image', () => {
		const original = p(text('wow!'), text('here', link('https://example.com')));
		expect(docToMarkdown(doc(original))).toBe('wow\\![here](https://example.com)\n');
		expect(markdownToDoc(docToMarkdown(doc(original))).content).toEqual([p(text('wow!'), text('here', link('https://example.com')))]);
	});

	it('callouts and details come back as a blockquote and a list, with their text intact', () => {
		const out = markdownToDoc(
			md(
				{ type: 'callout', attrs: { icon: '💡' }, content: [p(text('Remember this'))] },
				{ type: 'details', content: [{ type: 'detailsSummary', content: [text('Summary')] }, { type: 'detailsContent', content: [p(text('Hidden body'))] }] }
			)
		);
		expect(out.content.map((n) => n.type)).toEqual(['blockquote', 'bulletList']);
		expect(JSON.stringify(out)).toContain('💡 Remember this');
		expect(JSON.stringify(out)).toContain('Hidden body');
	});

	it('tables survive a round trip', () => {
		const t: DocNode = {
			type: 'table',
			content: [
				{ type: 'tableRow', content: [{ type: 'tableHeader', content: [p(text('A'))] }, { type: 'tableHeader', content: [p(text('B'))] }] },
				{ type: 'tableRow', content: [{ type: 'tableCell', content: [p(text('x|y', 'bold'))] }, { type: 'tableCell', content: [p(text('two'))] }] }
			]
		};
		expect(markdownToDoc(md(t)).content).toEqual([t]);
	});

	// A small seeded generator: random paragraphs of marked text drawn from an alphabet full of Markdown syntax.
	// Whatever is typed must come back character for character, with the same marks.
	it('random paragraphs of tricky text round-trip exactly (escaping fuzz)', () => {
		let seed = 12345;
		const rnd = (n: number) => {
			seed = (seed * 1664525 + 1013904223) >>> 0;
			return seed % n;
		};
		const alnum = 'abXY19';
		const any = 'ab XY19*_`[]()<>#-+!~|\\.:=\t"\'';
		const run = (marked: boolean) => {
			const len = 1 + rnd(7);
			let s = '';
			for (let i = 0; i < len; i++) s += marked ? (i === 0 || i === len - 1 ? alnum[rnd(alnum.length)]! : any[rnd(any.length)]!) : any[rnd(any.length)]!;
			return s;
		};
		const markSets: string[][] = [[], [], ['bold'], ['italic'], ['strike'], ['code'], ['bold', 'italic'], ['link']];
		for (let round = 0; round < 400; round++) {
			const nodes: DocNode[] = [];
			const count = 1 + rnd(4);
			for (let k = 0; k < count; k++) {
				// Runs are separated by a plain space: Markdown cannot express bold/italic changing *inside* a word,
				// where `***a*b*c***` is read differently from how it was written.
				if (k > 0) nodes.push({ type: 'text', text: ' ' });
				const marks = markSets[rnd(markSets.length)]!;
				const t = run(marks.length > 0);
				nodes.push({ type: 'text', text: t, ...(marks.length ? { marks: marks.map((m) => (m === 'link' ? link('https://example.com/x') : { type: m })) } : {}) });
			}
			const original = doc({ type: 'paragraph', content: nodes });
			const written = docToMarkdown(original);
			const back = markdownToDoc(written);
			const a = flatChars(nodes);
			const b = flatChars(back.content.flatMap((n) => (n.type === 'paragraph' ? n.content ?? [] : [])));
			if (a.length === 0) continue;
			expect(back.content.length, `blocks for ${JSON.stringify(written)}`).toBe(1);
			expect(b, `round trip of ${JSON.stringify(written)} from ${JSON.stringify(nodes)}`).toEqual(a);
		}
	});
});

// ---------------------------------------------------------------------------------------------- hostile input

describe('hostile input', () => {
	const MB2 = 2_000_000;
	const rep = (unit: string) => unit.repeat(Math.ceil(MB2 / unit.length)).slice(0, MB2);
	const lineRep = (f: (i: number) => string, n: number) => Array.from({ length: n }, (_, i) => f(i)).join('\n');

	const cases: Record<string, string> = {
		'stars and spaces': rep('*a '),
		'unclosed emphasis pairs': rep('_a*b '),
		'link openers': rep('[a]('),
		'bracket soup': rep('[[[[]]]]'),
		'images': rep('![a]('),
		'backtick runs of growing length': Array.from({ length: 1500 }, (_, i) => '`'.repeat(i + 1) + 'x').join(' ').repeat(2),
		'one backtick': rep('`a'),
		'angle brackets': rep('<a'),
		'quote depth': rep('> '),
		'quote lines': lineRep(() => '>'.repeat(60) + ' x', 30_000),
		'deepening list': lineRep((i) => `${' '.repeat(Math.min(i, 3000))}- x`, 4_000),
		'list marker lines': lineRep(() => '- ', 200_000),
		'nested ordered': lineRep((i) => `${' '.repeat((i % 40) * 2)}${i}. x`, 40_000),
		'pipes': lineRep(() => '| a | b | c |', 100_000),
		'table without end': '| a | b |\n| - | - |\n' + lineRep(() => '| 1 | 2 |', 120_000),
		'comment openers': lineRep(() => '<!-- x', 200_000),
		'fences': lineRep(() => '```', 200_000),
		'one huge line': 'a'.repeat(MB2),
		'one huge line of spaces then text': ' '.repeat(MB2) + 'x',
		'whitespace paragraph lines': lineRep(() => '   \t ', 300_000),
		'tabs': lineRep(() => '\t\t\t\t- x', 100_000),
		'setext candidates': lineRep(() => 'a\n---', 100_000),
		'escapes': rep('\\*\\_'),
		'emphasis nesting': '*a '.repeat(200_000) + '*'.repeat(1000),
		'html-ish': rep('<br'),
		'front matter lookalike': '---\n' + lineRep(() => 'k: v', 150_000)
	};

	for (const [name, src] of Object.entries(cases)) {
		it(`imports ${name} quickly and safely`, () => {
			const input = src.length > MB2 ? src.slice(0, MB2) : src;
			const t0 = performance.now();
			const r = importMarkdown(input);
			const ms = performance.now() - t0;
			expect(r.doc.type).toBe('doc');
			expect(r.doc.content.length).toBeGreaterThan(0);
			expect(ms, `${name} took ${ms.toFixed(0)} ms`).toBeLessThan(4000);
			assertValid(r.doc as DocNode);
		}, 20_000);
	}

	it('exports a document of 200,000 tiny nodes quickly', () => {
		const nodes = Array.from({ length: 200_000 }, (_, i) => p(text(`n${i}`, i % 3 === 0 ? 'bold' : 'italic')));
		const t0 = performance.now();
		const out = docToMarkdown({ type: 'doc', content: nodes });
		expect(performance.now() - t0).toBeLessThan(4000);
		expect(out.length).toBeGreaterThan(1000);
	}, 20_000);

	it('refuses input beyond the hard size limit instead of grinding on it', () => {
		expect(() => importMarkdown('a'.repeat(4_000_001))).toThrow(RangeError);
	});
});
