import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import css from 'highlight.js/lib/languages/css';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import markdown from 'highlight.js/lib/languages/markdown';
import plaintext from 'highlight.js/lib/languages/plaintext';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';
import { Marked, type Tokens } from 'marked';

hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('ts', typescript);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('js', javascript);
hljs.registerLanguage('python', python);
hljs.registerLanguage('py', python);
hljs.registerLanguage('rust', rust);
hljs.registerLanguage('rs', rust);
hljs.registerLanguage('c', c);
hljs.registerLanguage('cpp', cpp);
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('sh', bash);
hljs.registerLanguage('shell', bash);
hljs.registerLanguage('zsh', bash);
hljs.registerLanguage('json', json);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('html', xml);
hljs.registerLanguage('svelte', xml);
hljs.registerLanguage('css', css);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('yaml', yaml);
hljs.registerLanguage('yml', yaml);
hljs.registerLanguage('markdown', markdown);
hljs.registerLanguage('md', markdown);
hljs.registerLanguage('plaintext', plaintext);
hljs.registerLanguage('text', plaintext);
hljs.registerLanguage('txt', plaintext);

export const CODE_LANGUAGES = [
	{ id: 'typescript', label: 'TypeScript' },
	{ id: 'javascript', label: 'JavaScript' },
	{ id: 'python', label: 'Python' },
	{ id: 'c', label: 'C' },
	{ id: 'cpp', label: 'C++' },
	{ id: 'rust', label: 'Rust' },
	{ id: 'bash', label: 'Bash / Shell' },
	{ id: 'json', label: 'JSON' },
	{ id: 'html', label: 'HTML / Svelte' },
	{ id: 'css', label: 'CSS' },
	{ id: 'sql', label: 'SQL' },
	{ id: 'yaml', label: 'YAML' },
	{ id: 'markdown', label: 'Markdown' },
	{ id: 'plaintext', label: 'Plain Text' }
] as const;

const SAFE_URL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

export function escapeHtml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

export function sanitizeUrl(raw: string | null | undefined): string | null {
	if (!raw) return null;
	const trimmed = raw.trim();
	if (!trimmed) return null;
	if (trimmed.startsWith('/') || trimmed.startsWith('#')) return trimmed;
	try {
		const url = new URL(trimmed);
		return SAFE_URL_PROTOCOLS.has(url.protocol) ? trimmed : null;
	} catch {
		return null;
	}
}

function highlightCode(code: string, rawLang?: string): { html: string; lang: string } {
	const lang = rawLang?.trim().toLowerCase().split(/\s+/)[0] ?? '';
	if (lang && hljs.getLanguage(lang)) {
		return {
			html: hljs.highlight(code, { language: lang, ignoreIllegals: true }).value,
			lang
		};
	}
	return {
		html: escapeHtml(code),
		lang: lang || 'plaintext'
	};
}

const mdParser = new Marked({
	gfm: true,
	breaks: true,
	renderer: {
		html({ text }: Tokens.HTML | Tokens.Tag): string {
			return escapeHtml(text);
		},
		code({ text, lang }: Tokens.Code): string {
			const { html, lang: resolvedLang } = highlightCode(text, lang);
			const safeLang = escapeHtml(resolvedLang);
			return `<div class="code-block" data-lang="${safeLang}"><div class="code-block-head"><span>${safeLang}</span><button type="button" class="code-copy-btn" aria-label="Copy ${safeLang} code">Copy</button></div><pre><code class="hljs language-${safeLang}">${html}</code></pre></div>`;
		},
		link({ href, title, tokens }: Tokens.Link): string {
			const text = this.parser.parseInline(tokens);
			const safeHref = sanitizeUrl(href);
			if (!safeHref) return text;
			const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
			const isExternal = /^https?:\/\//i.test(safeHref);
			const relAttr = isExternal ? ` target="_blank" rel="noopener noreferrer"` : '';
			return `<a href="${escapeHtml(safeHref)}"${titleAttr}${relAttr}>${text}</a>`;
		},
		image({ href, title, text }: Tokens.Image): string {
			const safeSrc = sanitizeUrl(href);
			if (!safeSrc) return escapeHtml(text);
			const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
			return `<img src="${escapeHtml(safeSrc)}" alt="${escapeHtml(text)}"${titleAttr} loading="lazy" />`;
		}
	}
});

export function renderMarkdown(md: string): string {
	if (!md.trim()) return '';
	return mdParser.parse(md, { async: false });
}
