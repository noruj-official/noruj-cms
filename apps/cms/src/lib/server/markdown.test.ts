import { describe, expect, it } from 'vitest';
import { CODE_LANGUAGES, escapeHtml, renderMarkdown, sanitizeUrl } from './markdown.js';

describe('server markdown renderer', () => {
	it('returns empty string for empty or whitespace-only input', () => {
		expect(renderMarkdown('')).toBe('');
		expect(renderMarkdown('   \n\t  ')).toBe('');
	});

	it('renders GFM headings, lists, and safe links', () => {
		const md = [
			'# Hello World',
			'',
			'- Item one',
			'- Item two',
			'',
			'[Docs](https://example.com/docs "Documentation")',
			'[Internal](/lab/post)',
			'[Anchor](#section)'
		].join('\n');

		const html = renderMarkdown(md);
		expect(html).toContain('<h1>Hello World</h1>');
		expect(html).toContain('<ul>');
		expect(html).toContain('<li>Item one</li>');
		expect(html).toContain('<li>Item two</li>');
		expect(html).toContain(
			'<a href="https://example.com/docs" title="Documentation" target="_blank" rel="noopener noreferrer">Docs</a>'
		);
		expect(html).toContain('<a href="/lab/post">Internal</a>');
		expect(html).toContain('<a href="#section">Anchor</a>');
	});

	it('escapes raw HTML and blocks unsafe URL protocols', () => {
		const md = [
			'<script>alert("xss")</script>',
			'<img src=x onerror=alert(1)>',
			'[bad js](javascript:alert(1))',
			'[bad data](data:text/html,<script>alert(1)</script>)',
			'![bad img](javascript:alert(1))'
		].join('\n\n');

		const html = renderMarkdown(md);
		expect(html).not.toContain('<script>');
		expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
		expect(html).not.toContain('<img src=x');
		expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
		expect(html).not.toContain('href="javascript:');
		expect(html).not.toContain('href="data:');
		expect(html).not.toContain('src="javascript:');
		expect(html).toContain('bad js');
		expect(html).toContain('bad data');
		expect(html).toContain('bad img');
	});

	it('renders syntax-highlighted code blocks with copy button wrapper', () => {
		const md = '```ts\nconst answer: number = 42;\n```';
		const html = renderMarkdown(md);

		expect(html).toContain('class="code-block"');
		expect(html).toContain('data-lang="ts"');
		expect(html).toContain('class="code-copy-btn"');
		expect(html).toContain('aria-label="Copy ts code"');
		expect(html).toContain('class="hljs language-ts"');
		expect(html).toContain('hljs-keyword');
	});

	it('escapes unknown language code blocks safely', () => {
		const md = '```unknownlang\n<div>hello</div>\n```';
		const html = renderMarkdown(md);

		expect(html).toContain('class="hljs language-unknownlang"');
		expect(html).toContain('&lt;div&gt;hello&lt;/div&gt;');
	});

	it('exports helpers and all 14 configured code languages', () => {
		expect(CODE_LANGUAGES).toHaveLength(14);
		expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
			'&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;'
		);
		expect(sanitizeUrl('https://example.com')).toBe('https://example.com');
		expect(sanitizeUrl('mailto:test@example.com')).toBe('mailto:test@example.com');
		expect(sanitizeUrl('javascript:alert(1)')).toBeNull();
		expect(sanitizeUrl('data:text/plain,hi')).toBeNull();
	});
});
