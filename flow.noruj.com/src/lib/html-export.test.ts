import { describe, expect, it } from 'vitest';
import { bold, bullets, callout, code, codeBlock, doc, h, hr, numbered, p, table, tasks, text, toggle } from './templates/blocks.js';
import { BUILTIN_TEMPLATES } from './templates/builtin.js';
import { docToHtml, escapeHtml, pageToHtml, safeLink } from './html-export.js';

const KEY = 'user-1234567/0123abcd-0123-4abc-8abc-0123456789ab';
const ALLOWED_ATTRS = new Set(['class', 'src', 'alt', 'loading', 'href', 'rel', 'colspan', 'rowspan', 'start', 'open', 'type', 'disabled', 'checked', 'aria-hidden', 'lang', 'charset', 'name', 'content']);
const ALLOWED_TAGS = new Set('html head meta title style body article h1 h2 h3 h4 h5 h6 p br a strong em s u code pre mark span ul ol li input blockquote aside div details summary table tr th td figure img hr'.split(' '));

/** Every tag of the output must be well formed and on the allow-list, with allow-listed, quoted attributes only. */
function expectSafeMarkup(html: string) {
	const tag = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[a-zA-Z-]+(?:="[^"<>]*")?)*)\s*>/g;
	for (const m of html.replace(/<style>[\s\S]*?<\/style>/, '<style></style>').matchAll(tag)) {
		expect(ALLOWED_TAGS.has(m[2]!.toLowerCase()), `tag ${m[2]}`).toBe(true);
		for (const a of m[3]!.matchAll(/\s+([a-zA-Z-]+)(?:="[^"<>]*")?/g)) expect(ALLOWED_ATTRS.has(a[1]!), `attribute ${a[1]} on ${m[2]}`).toBe(true);
	}
	const stripped = html.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<!doctype html>/i, '').replace(tag, '');
	expect(stripped.includes('<'), 'a stray "<" outside a well-formed tag').toBe(false);
	expect(stripped.includes('>'), 'a stray ">" outside a well-formed tag').toBe(false);
	expect(html).not.toMatch(/<script/i);
	expect(html).not.toMatch(/(href|src)="\s*(javascript|data|vbscript):/i);
}

describe('escapeHtml / safeLink', () => {
	it('escapes the five characters that matter', () => {
		expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe('&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
	});
	it('links: http(s) and mailto only', () => {
		for (const ok of ['https://example.com/a?b=1', 'HTTP://example.com', 'mailto:me@example.test']) expect(safeLink(ok)).toBe(ok);
		for (const bad of ['javascript:alert(1)', ' javascript:alert(1)', 'data:text/html,x', '//evil.test', '/api/files/x', 'ftp://x', '', 5, null, undefined, 'https://' + 'a'.repeat(3000)]) expect(safeLink(bad)).toBeNull();
	});
});

describe('pageToHtml', () => {
	it('is a complete document with a title, a style block and no script or external resource', () => {
		const html = pageToHtml('My page', doc(p('Hello')));
		expect(html.startsWith('<!doctype html>\n<html lang="en">')).toBe(true);
		expect(html).toContain('<meta charset="utf-8">');
		expect(html).toContain('<title>My page</title>');
		expect(html).toContain('<h1 class="page-title">My page</h1>');
		expect(html).toContain('<p>Hello</p>');
		expect(html.match(/<style>/g)).toHaveLength(1);
		expect(html).not.toMatch(/<script|<link|@import|url\(|https?:\/\//i);
		expectSafeMarkup(html);
	});

	it('an untitled page still gets a title element, and no empty heading', () => {
		const html = pageToHtml('  ', doc(p('x')));
		expect(html).toContain('<title>Untitled</title>');
		expect(html).not.toContain('page-title"');
	});

	it('a hostile title and hostile text are escaped everywhere', () => {
		const evil = `</title><script>alert(1)</script><img src=x onerror=alert(1)>"'&`;
		const html = pageToHtml(evil, doc(p(evil), h(1, evil), codeBlock(evil, 'js'), callout('💡', evil), toggle(evil, evil), table([evil], [evil]), bullets(evil), tasks(evil)));
		expectSafeMarkup(html);
		expect(html).not.toContain('<script');
		expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
		expect(html.match(/<title>[^<]*<\/title>/)).not.toBeNull();
	});

	it('hostile attribute values cannot break out: links, languages, icons, images, colours', () => {
		const badLink = { type: 'text', text: 'click', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] };
		const quoteLink = { type: 'text', text: 'q', marks: [{ type: 'link', attrs: { href: 'https://a.test/"><script>alert(1)</script>' } }] };
		const colour = { type: 'text', text: 'c', marks: [{ type: 'textColor', attrs: { color: 'red" onmouseover="x' } }, { type: 'highlight', attrs: { color: '"><b>' } }] };
		const d = doc(
			{ type: 'paragraph', content: [badLink, quoteLink, colour] },
			{ type: 'codeBlock', attrs: { language: 'js"><script>' }, content: [text('x')] },
			{ type: 'callout', attrs: { icon: '"><script>alert(1)</script>' }, content: [p('c')] },
			{ type: 'image', attrs: { src: 'https://evil.test/a.png', alt: '"><script>' } },
			{ type: 'image', attrs: { src: `/api/files/${KEY}" onerror="x`, alt: 'y' } },
			{ type: 'paragraph', attrs: { textAlign: 'center" onclick="x' }, content: [text('t')] }
		);
		const html = pageToHtml('t', d);
		expectSafeMarkup(html);
		expect(html).not.toContain('href="javascript');
		expect(html).toContain('click'); // the text of an unsafe link stays
		expect(html).toContain('href="https://a.test/&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;"');
		expect(html).not.toContain('class="language-js');
		expect(html).not.toContain('tc-red"');
		expect(html).not.toContain('<img');
	});

	it('handles every block and mark the editor has', () => {
		const html = docToHtml(
			doc(
				h(1, 'One'),
				h(2, 'Two'),
				h(3, 'Three'),
				p(bold('b'), { type: 'text', text: 'u', marks: [{ type: 'underline' }, { type: 'strike' }, { type: 'italic' }] }, code('c'), { type: 'text', text: 'h', marks: [{ type: 'highlight', attrs: { color: 'yellow' } }, { type: 'textColor', attrs: { color: 'blue' } }] }),
				{ type: 'paragraph', attrs: { textAlign: 'right' }, content: [text('r')] },
				bullets('a', ['b ', bold('c')]),
				numbered('x', 'y'),
				{ type: 'orderedList', attrs: { start: 4 }, content: [{ type: 'listItem', content: [p('four')] }] },
				tasks('open', ['done', true]),
				callout('⚠️', 'careful'),
				toggle('Summary', 'Body'),
				{ type: 'details', attrs: { open: true }, content: [{ type: 'detailsSummary', content: [text('S')] }, { type: 'detailsContent', content: [p('B')] }] },
				{ type: 'blockquote', content: [p('quoted')] },
				codeBlock('const a = 1 < 2;', 'js'),
				hr(),
				table(['H1', 'H2'], ['a', 'b']),
				{ type: 'image', attrs: { src: `/api/files/${KEY}`, alt: 'A "pic"', align: 'left', size: 'small' } }
			)
		);
		expectSafeMarkup(html);
		expect(html).toContain('<h2>One</h2>');
		expect(html).toContain('<h3>Two</h3>');
		expect(html).toContain('<h4>Three</h4>');
		expect(html).toContain('<strong>b</strong>');
		expect(html).toContain('<em><s><u>u</u></s></em>');
		expect(html).toContain('<code>c</code>');
		expect(html).toContain('<mark class="hl-yellow">');
		expect(html).toContain('class="tc-blue"');
		expect(html).toContain('<p class="ta-right">r</p>');
		expect(html).toContain('<ul>\n<li><p>a</p>\n</li>');
		expect(html).toContain('<ol start="4">');
		expect(html).toContain('<li class="task"><input type="checkbox" disabled><div>');
		expect(html).toContain('<input type="checkbox" disabled checked>');
		expect(html).toContain('<aside class="callout"><div class="callout-icon" aria-hidden="true">⚠️</div>');
		expect(html).toContain('<details><summary>Summary</summary>');
		expect(html).toContain('<details open><summary>S</summary>');
		expect(html).toContain('<blockquote>');
		expect(html).toContain('<pre><code class="language-js">const a = 1 &lt; 2;</code></pre>');
		expect(html).toContain('<hr>');
		expect(html).toContain('<th><p>H1</p>\n</th>');
		expect(html).toContain(`<figure class="img img-left img-small"><img src="/api/files/${KEY}" alt="A &quot;pic&quot;" loading="lazy"></figure>`);
	});

	it('table spans are numbers, and rows without cells are skipped', () => {
		const d = doc({
			type: 'table',
			content: [
				{ type: 'tableRow', content: [{ type: 'tableCell', attrs: { colspan: 2, rowspan: '3' }, content: [p('wide')] }, { type: 'tableCell', attrs: { colspan: 'x"y', rowspan: 99999 }, content: [p('odd')] }] },
				{ type: 'tableRow', content: [] },
				{ type: 'paragraph' }
			]
		});
		const html = docToHtml(d);
		expect(html).toContain('<td colspan="2" rowspan="3">');
		expect(html).toContain('<td rowspan="100">');
		expectSafeMarkup(html);
		expect(docToHtml(doc({ type: 'table', content: [] }))).toBe('');
	});

	it('text that is not where a table keeps it is kept after the table; an image that is not exported is a paragraph, not a bare chip', () => {
		const html = docToHtml(doc({ type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p('cell')] }, p('stray <in> row')] }, p('stray in table')] }, { type: 'image', attrs: { src: 'https://evil.test/x.png', alt: 'remote' } }));
		expectSafeMarkup(html);
		expect(html).toContain('<td><p>cell</p>');
		expect(html).toContain('<p>stray &lt;in&gt; row</p>');
		expect(html).toContain('<p>stray in table</p>');
		expect(html).toContain('<p><span class="chip">[image: remote]</span></p>');
		expect(docToHtml(doc({ type: 'table', content: [p('only stray')] }))).toBe('<p>only stray</p>\n');
	});

	it('mention and sub-page chips read as their text, else "[page]"; unknown nodes keep their text', () => {
		const d = doc(
			{ type: 'paragraph', content: [text('See '), { type: 'pageMention', attrs: { id: 'abc', label: 'Roadmap <b>' } }, text(' and '), { type: 'pageMention', attrs: { id: 'abc' } }, { type: 'inlineThing', content: [text('inner')] }] },
			{ type: 'subPage', attrs: { id: 'x' } },
			{ type: 'subPage', attrs: { id: 'x', title: 'Child page' } },
			{ type: 'mysteryBlock', content: [p('inside a mystery'), { type: 'bulletList', content: [{ type: 'listItem', content: [p('nested')] }] }] },
			{ type: 'mysteryText', content: [text('plain '), text('inline')] },
			{ type: 'wholeNewThing' }
		);
		const html = docToHtml(d);
		expectSafeMarkup(html);
		expect(html).toContain('<span class="chip">Roadmap &lt;b&gt;</span>');
		expect(html).toContain('<span class="chip">[page]</span>');
		expect(html).toContain('<span class="chip">inner</span>');
		expect(html).toContain('Child page');
		expect(html).toContain('inside a mystery');
		expect(html).toContain('nested');
		expect(html).toContain('<p>plain inline</p>');
	});

	it('never throws on garbage, and stays bounded on absurdly deep or wide input', () => {
		for (const junk of [null, undefined, 5, 'x', [], {}, { type: 'doc' }, { type: 'doc', content: 'no' }, { type: 'doc', content: [null, 1, 'x', [], { content: 7 }, { type: 5 }] }, { type: 'doc', content: [{ type: 'table', content: [null, { type: 'tableRow', content: [1, { type: 'tableCell', content: 'x' }] }] }] }]) {
			expect(() => pageToHtml('t', junk)).not.toThrow();
		}
		let deep: Record<string, unknown> = { type: 'paragraph', content: [text('bottom')] };
		for (let i = 0; i < 20_000; i++) deep = { type: i % 2 ? 'blockquote' : 'callout', content: [deep] };
		const t0 = Date.now();
		const html = pageToHtml('deep', { type: 'doc', content: [deep] });
		expect(html).toContain('bottom');
		expect(Date.now() - t0).toBeLessThan(3000);
		const wide = { type: 'doc', content: Array.from({ length: 100_000 }, () => ({ type: 'paragraph', content: [text('w')] })) };
		expect(() => pageToHtml('wide', wide)).not.toThrow();
	});

	it('exports every built-in template with its headings and cell text', () => {
		for (const t of BUILTIN_TEMPLATES) {
			if (t.kind !== 'doc') continue;
			const html = pageToHtml(t.title, t.content);
			expectSafeMarkup(html);
			expect(html).toMatch(/<h[2-4]>/);
			expect(html.length).toBeGreaterThan(800);
		}
	});
});
