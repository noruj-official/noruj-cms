// Editor document (ProseMirror/Tiptap JSON) -> one self-contained HTML file. Pure and isomorphic. Everything that comes
// from the document is escaped; links are http(s)/mailto only; the only resources are the user's own images, written
// as relative `/api/files/<key>` references; the output has no scripts and no external resources. Documents are
// untrusted input: recursion and the work done are bounded, unknown nodes keep their text, and nothing here throws.

import { extractDocText } from './search-text.js';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const typeOf = (n: unknown): string => (isObj(n) && typeof n.type === 'string' ? n.type : '');
const kidsOf = (n: unknown): unknown[] => (isObj(n) && Array.isArray(n.content) ? n.content : []);
const attrsOf = (n: unknown): Obj => (isObj(n) && isObj(n.attrs) ? n.attrs : {});

const MAX_DEPTH = 40;
const MAX_NODES = 500_000;
type Ctx = { budget: number };

export function escapeHtml(s: string): string {
	return s.replace(/[&<>"']/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;'));
}

/** http(s) and mailto links only; anything else (javascript:, data:, relative) is not a link. */
export function safeLink(v: unknown): string | null {
	if (typeof v !== 'string' || v.length > 2048) return null;
	const s = v.trim();
	if (!/^(https?:|mailto:)/i.test(s)) return null;
	try {
		const u = new URL(s);
		return u.protocol === 'http:' || u.protocol === 'https:' || u.protocol === 'mailto:' ? s : null;
	} catch {
		return null;
	}
}

const FILE_SRC = /^\/api\/files\/[A-Za-z0-9_-]{8,64}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const oneOf = (allowed: readonly string[], v: unknown): string | null => (typeof v === 'string' && allowed.includes(v) ? v : null);
const TEXT_COLORS = ['gray', 'red', 'orange', 'green', 'blue', 'purple'];
const HIGHLIGHTS = ['yellow', 'green', 'blue', 'pink', 'purple'];

/** A short emoji-like string for a callout icon: no control characters, at most 16 of them. */
function cleanIcon(v: unknown): string {
	if (typeof v !== 'string') return '💡';
	let out = '';
	for (const ch of v) if (ch >= ' ' && ch !== '\u007f' && out.length < 16) out += ch;
	return out.trim() || '💡';
}

/** The text of any node (used for nodes this file does not know): its own text, else the text below it. */
function plainText(node: unknown, ctx: Ctx, depth = 0): string {
	if (!isObj(node) || ctx.budget-- <= 0 || depth > MAX_DEPTH) return '';
	if (typeof node.text === 'string') return node.text;
	const kids = kidsOf(node);
	const parts = kids.map((k) => plainText(k, ctx, depth + 1));
	return kids.some((k) => BLOCKS.has(typeOf(k))) ? parts.filter(Boolean).join(' ') : parts.join('');
}
const BLOCKS = new Set(['paragraph', 'heading', 'blockquote', 'callout', 'details', 'bulletList', 'orderedList', 'taskList', 'listItem', 'taskItem', 'table', 'codeBlock', 'horizontalRule', 'databaseView']);

/** An embedded database reads as one line: "Database: <title>" (the server adds the title as `attrs.label`), or "[database]". */
function databaseLine(node: Obj): string {
	const label = attrsOf(node).label;
	return `Database: ${typeof label === 'string' && label.trim() ? label.trim().slice(0, 300) : '[database]'}`;
}

/** What an unknown inline node (a page mention, a sub-page chip, ...) reads as: a label it carries, its text, or "[page]". */
function chipText(node: Obj, ctx: Ctx): string {
	const a = attrsOf(node);
	for (const key of ['label', 'title', 'text', 'name']) if (typeof a[key] === 'string' && a[key].trim()) return a[key].trim().slice(0, 300);
	return plainText(node, ctx).trim().slice(0, 300) || (/page|mention|link/i.test(typeOf(node)) ? '[page]' : '');
}

// ------------------------------------------------------------------------------------------------ inline

function image(node: Obj, inline: boolean): string {
	const a = attrsOf(node);
	const alt = typeof a.alt === 'string' ? a.alt.slice(0, 300) : '';
	const src = typeof a.src === 'string' && FILE_SRC.test(a.src) ? a.src : null;
	if (!src) {
		const chip = `<span class="chip">[image${alt ? `: ${escapeHtml(alt)}` : ''}]</span>`; // external and inline images are not exported
		return inline ? chip : `<p>${chip}</p>`;
	}
	const align = oneOf(['left', 'center', 'right'], a.align) ?? 'center';
	const size = oneOf(['small', 'medium', 'full'], a.size) ?? 'medium';
	const img = `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy">`;
	return inline ? img : `<figure class="img img-${align} img-${size}">${img}</figure>`;
}

function inline(nodes: unknown[], ctx: Ctx): string {
	let out = '';
	for (const node of nodes) {
		if (ctx.budget-- <= 0) break;
		if (!isObj(node)) continue;
		const type = typeOf(node);
		if (type === 'hardBreak') out += '<br>';
		else if (type === 'image') out += image(node, true);
		else if (type === 'text' || typeof node.text === 'string') out += marked(String(node.text ?? ''), node.marks);
		else {
			const t = chipText(node, ctx);
			if (t) out += `<span class="chip">${escapeHtml(t)}</span>`;
		}
	}
	return out;
}

function marked(text: string, marks: unknown): string {
	if (text === '') return '';
	let html = escapeHtml(text);
	const have = new Map<string, Obj>();
	for (const m of Array.isArray(marks) ? marks : []) if (isObj(m) && typeof m.type === 'string' && !have.has(m.type)) have.set(m.type, m);
	if (have.has('code')) html = `<code>${html}</code>`;
	if (have.has('underline')) html = `<u>${html}</u>`;
	if (have.has('strike')) html = `<s>${html}</s>`;
	if (have.has('italic')) html = `<em>${html}</em>`;
	if (have.has('bold')) html = `<strong>${html}</strong>`;
	const color = oneOf(HIGHLIGHTS, attrsOf(have.get('highlight')).color);
	if (have.has('highlight') && color) html = `<mark class="hl-${color}">${html}</mark>`;
	const tc = oneOf(TEXT_COLORS, attrsOf(have.get('textColor')).color);
	if (have.has('textColor') && tc) html = `<span class="tc-${tc}">${html}</span>`;
	const href = have.has('link') ? safeLink(attrsOf(have.get('link')).href) : null;
	if (href) html = `<a href="${escapeHtml(href)}" rel="noopener noreferrer nofollow">${html}</a>`;
	return html;
}

// ------------------------------------------------------------------------------------------------ blocks

const align = (node: unknown): string => {
	const a = oneOf(['center', 'right'], attrsOf(node).textAlign);
	return a ? ` class="ta-${a}"` : '';
};
const span = (v: unknown): number => {
	const n = Math.trunc(Number(v));
	return Number.isFinite(n) && n > 1 ? Math.min(n, 100) : 1;
};

function blocks(nodes: unknown[], ctx: Ctx, depth: number): string {
	let out = '';
	let run: unknown[] = []; // stray inline nodes between blocks share one paragraph
	const flush = () => {
		if (run.length === 0) return;
		const html = inline(run, ctx);
		if (html) out += `<p>${html}</p>\n`;
		run = [];
	};
	for (const node of nodes) {
		if (ctx.budget-- <= 0) break;
		const t = typeOf(node);
		if (t === 'text' || t === 'hardBreak') {
			run.push(node);
			continue;
		}
		flush();
		if (isObj(node)) out += block(node, ctx, depth);
	}
	flush();
	return out;
}

function block(node: Obj, ctx: Ctx, depth: number): string {
	const type = typeOf(node);
	if (depth > MAX_DEPTH) {
		const t = extractDocText(node, 200_000); // absurdly deep: the text, flattened (iteratively)
		return t ? `<p>${escapeHtml(t)}</p>\n` : '';
	}
	const kids = kidsOf(node);
	switch (type) {
		case 'paragraph': {
			const html = inline(kids, ctx);
			return html ? `<p${align(node)}>${html}</p>\n` : '';
		}
		case 'heading': {
			const level = Math.min(6, Math.max(1, Math.trunc(Number(attrsOf(node).level)) || 1)) + 1; // the page title is the <h1>
			const html = inline(kids, ctx);
			return html ? `<h${Math.min(level, 6)}${align(node)}>${html}</h${Math.min(level, 6)}>\n` : '';
		}
		case 'blockquote':
			return `<blockquote>\n${blocks(kids, ctx, depth + 1)}</blockquote>\n`;
		case 'callout':
			return `<aside class="callout"><div class="callout-icon" aria-hidden="true">${escapeHtml(cleanIcon(attrsOf(node).icon))}</div><div class="callout-body">\n${blocks(kids, ctx, depth + 1)}</div></aside>\n`;
		case 'bulletList':
			return `<ul>\n${items(kids, ctx, depth)}</ul>\n`;
		case 'orderedList': {
			const start = Math.trunc(Number(attrsOf(node).start));
			return `<ol${Number.isFinite(start) && start > 1 && start < 1_000_000 ? ` start="${start}"` : ''}>\n${items(kids, ctx, depth)}</ol>\n`;
		}
		case 'taskList':
			return `<ul class="tasks">\n${items(kids, ctx, depth)}</ul>\n`;
		case 'listItem':
		case 'taskItem':
			return `<ul>\n${items([node], ctx, depth)}</ul>\n`; // a stray item outside a list
		case 'details': {
			const summary = kids.find((k) => typeOf(k) === 'detailsSummary');
			const body = kids.find((k) => typeOf(k) === 'detailsContent');
			const rest = kids.filter((k) => k !== summary && k !== body);
			const open = attrsOf(node).open === true ? ' open' : '';
			return `<details${open}><summary>${inline(kidsOf(summary), ctx) || 'Toggle'}</summary>\n${blocks([...kidsOf(body), ...rest], ctx, depth + 1)}</details>\n`;
		}
		case 'detailsSummary':
			return `<p>${inline(kids, ctx)}</p>\n`;
		case 'detailsContent':
			return blocks(kids, ctx, depth + 1);
		case 'codeBlock': {
			let source = '';
			for (const k of kids) source += isObj(k) && typeof k.text === 'string' ? k.text : isObj(k) ? extractDocText(k, 100_000) : '';
			const lang = typeof attrsOf(node).language === 'string' && /^[A-Za-z0-9_+#.-]{1,40}$/.test(attrsOf(node).language as string) ? ` class="language-${attrsOf(node).language}"` : '';
			return `<pre><code${lang}>${escapeHtml(source)}</code></pre>\n`;
		}
		case 'horizontalRule':
			return '<hr>\n';
		case 'databaseView':
			return `<p><span class="chip">${escapeHtml(databaseLine(node))}</span></p>\n`;
		case 'image':
			return `${image(node, false)}\n`;
		case 'table':
			return table(node, ctx, depth);
		case 'doc':
			return blocks(kids, ctx, depth + 1);
		default: {
			// unknown node: keep what it says (as blocks when it holds blocks, otherwise as one paragraph)
			if (kids.length === 0) {
				const t = typeof node.text === 'string' ? escapeHtml(node.text) : chipText(node, ctx);
				return t ? `<p>${typeof node.text === 'string' ? t : `<span class="chip">${escapeHtml(t)}</span>`}</p>\n` : '';
			}
			const hasBlocks = kids.some((k) => BLOCKS.has(typeOf(k)) || (isObj(k) && kidsOf(k).some((g) => BLOCKS.has(typeOf(g)))));
			if (hasBlocks) return blocks(kids, ctx, depth + 1);
			const html = inline(kids, ctx);
			return html ? `<p>${html}</p>\n` : '';
		}
	}
}

function items(nodes: unknown[], ctx: Ctx, depth: number): string {
	let out = '';
	for (const item of nodes) {
		if (ctx.budget-- <= 0) break;
		if (!isObj(item)) continue;
		const t = typeOf(item);
		if (t === 'taskItem') {
			const checked = attrsOf(item).checked === true;
			out += `<li class="task"><input type="checkbox" disabled${checked ? ' checked' : ''}><div>\n${blocks(kidsOf(item), ctx, depth + 1)}</div></li>\n`;
		} else out += `<li>${blocks(kidsOf(item), ctx, depth + 1)}</li>\n`;
	}
	return out;
}

function table(node: Obj, ctx: Ctx, depth: number): string {
	let rows = '';
	let stray = ''; // text that is not where a table keeps its text (a document the editor would not write): kept, after the table
	for (const row of kidsOf(node)) {
		if (typeOf(row) !== 'tableRow') {
			const t = plainText(row, ctx).trim();
			if (t) stray += `<p>${escapeHtml(t)}</p>\n`;
			continue;
		}
		let cells = '';
		for (const cell of kidsOf(row)) {
			const t = typeOf(cell);
			if (t !== 'tableCell' && t !== 'tableHeader') {
				const s = plainText(cell, ctx).trim();
				if (s) stray += `<p>${escapeHtml(s)}</p>\n`;
				continue;
			}
			const a = attrsOf(cell);
			const tag = t === 'tableHeader' ? 'th' : 'td';
			const cs = span(a.colspan);
			const rs = span(a.rowspan);
			cells += `<${tag}${cs > 1 ? ` colspan="${cs}"` : ''}${rs > 1 ? ` rowspan="${rs}"` : ''}>${blocks(kidsOf(cell), ctx, depth + 1)}</${tag}>`;
		}
		rows += `<tr>${cells}</tr>\n`;
	}
	return (rows ? `<div class="table-wrap"><table>\n${rows}</table></div>\n` : '') + stray;
}

// ------------------------------------------------------------------------------------------------ public API

/** The HTML for the content of a document (no <html> wrapper). */
export function docToHtml(doc: unknown): string {
	const ctx: Ctx = { budget: MAX_NODES };
	const nodes = typeOf(doc) === 'doc' ? kidsOf(doc) : Array.isArray(doc) ? doc : isObj(doc) ? [doc] : [];
	return blocks(nodes, ctx, 0);
}

const STYLE = `
:root{color-scheme:light dark;--fg:#171717;--muted:#525252;--bg:#fff;--line:#d4d4d4;--soft:#f5f5f5;--link:#1d4ed8}
@media (prefers-color-scheme:dark){:root{--fg:#f5f5f5;--muted:#a3a3a3;--bg:#0a0a0a;--line:#404040;--soft:#171717;--link:#93c5fd}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
article{max-width:46rem;margin:0 auto;padding:2.5rem 1.25rem 4rem}
.page-title{font-size:2.1rem;line-height:1.2;margin:0 0 1.5rem}
h2{font-size:1.7rem;margin:2rem 0 .5rem}h3{font-size:1.35rem;margin:1.6rem 0 .4rem}h4,h5,h6{font-size:1.1rem;margin:1.2rem 0 .3rem}
p{margin:.55rem 0}a{color:var(--link)}
ul,ol{padding-left:1.5rem;margin:.55rem 0}li>p{margin:.15rem 0}
ul.tasks{list-style:none;padding-left:.25rem}.task{display:flex;gap:.55rem;align-items:flex-start}.task>input{margin-top:.45rem}.task>div{min-width:0}
blockquote{margin:.8rem 0;padding:.1rem 0 .1rem 1rem;border-left:4px solid var(--line);color:var(--muted)}
code{background:var(--soft);border-radius:4px;padding:.1em .35em;font:.9em ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
pre{background:var(--soft);border:1px solid var(--line);border-radius:8px;padding:.9rem 1rem;overflow:auto}pre code{background:none;padding:0}
hr{border:0;border-top:1px solid var(--line);margin:1.6rem 0}
.callout{display:flex;gap:.75rem;background:var(--soft);border:1px solid var(--line);border-radius:8px;padding:.75rem 1rem;margin:.9rem 0}.callout-icon{font-size:1.3rem;line-height:1.5}.callout-body{min-width:0;flex:1}
details{margin:.6rem 0;border:1px solid var(--line);border-radius:8px;padding:.35rem .9rem}summary{cursor:pointer;font-weight:600;padding:.25rem 0}
.table-wrap{overflow-x:auto;margin:.9rem 0}table{border-collapse:collapse;width:100%}th,td{border:1px solid var(--line);padding:.4rem .65rem;text-align:left;vertical-align:top}th{background:var(--soft)}td p,th p{margin:0}
figure{margin:1rem 0}img{max-width:100%;height:auto;border-radius:6px}.img-center{text-align:center}.img-right{text-align:right}.img-small img{max-width:15rem}.img-medium img{max-width:30rem}
.chip{background:var(--soft);border:1px solid var(--line);border-radius:6px;padding:.05em .4em;font-size:.95em}
.ta-center{text-align:center}.ta-right{text-align:right}
mark{border-radius:3px;padding:0 .1em;color:inherit}.hl-yellow{background:#fde68a80}.hl-green{background:#bbf7d080}.hl-blue{background:#bfdbfe80}.hl-pink{background:#fbcfe880}.hl-purple{background:#e9d5ff80}
.tc-gray{color:#737373}.tc-red{color:#dc2626}.tc-orange{color:#ea580c}.tc-green{color:#16a34a}.tc-blue{color:#2563eb}.tc-purple{color:#9333ea}
@media print{article{max-width:none;padding:0}}
`.trim();

/**
 * A complete HTML document for a page: the title as the first heading, then the content. Self-contained (inline style,
 * no scripts, no external resources); the user's images are relative references to `/api/files/<key>`.
 */
export function pageToHtml(title: string, doc: unknown): string {
	const name = title.trim();
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(name || 'Untitled')}</title>
<style>${STYLE}</style>
</head>
<body>
<article>
${name ? `<h1 class="page-title">${escapeHtml(name)}</h1>\n` : ''}${docToHtml(doc)}</article>
</body>
</html>
`;
}
