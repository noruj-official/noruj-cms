// Conversion between the editor's document JSON (Tiptap/ProseMirror) and Markdown. Pure and isomorphic: no DOM, no
// Node or Workers APIs, so it runs in the browser, in the Worker and in unit tests.
//
//  - docToMarkdown / pageToMarkdown : document JSON  -> Markdown      (this file)
//  - markdownToDoc / importMarkdown : Markdown       -> document JSON  (markdown-parse.ts, re-exported below)
//
// Links to other pages (`pageMention`, `subPage`) hold only the page id, and an export has no way to look a title up, so
// they leave as the placeholder `[[page:<id>]]` (inline for a mention, a paragraph of its own for a sub-page card). The
// importer keeps that text as plain text: ids are only meaningful inside the workspace that wrote them, and a pure
// function cannot tell whether such a page exists. Nothing is lost silently and nothing can point at the wrong page.
//
// An embedded database (`databaseView`) leaves as `[[database:<id>]]`, a paragraph of its own. Unlike a page link it comes
// back as an embed when a paragraph is exactly that placeholder: an embed fetches through the signed-in user's own data, so
// an id from another workspace shows "Database unavailable" and can never show anything that is not the reader's.
//
// Both directions are defensive: they accept arbitrary JSON/text, never throw on odd input, run in time linear in the
// input size (bounded recursion, work budgets, no backtracking-prone regular expressions) and never emit anything the
// editor schema would reject. Unknown nodes degrade to their text content; nothing is silently dropped.

import { databasePlaceholder } from './editor/database-embed.js';
import { validPageId } from './editor/page-links.js';
import { safeHref } from './markdown-parse.js';
import { extractDocText } from './search-text.js';

export type DocMark = { type: string; attrs?: Record<string, unknown> };
export type DocNode = { type: string; attrs?: Record<string, unknown>; content?: DocNode[]; marks?: DocMark[]; text?: string };
export type DocJson = { type: 'doc'; content: DocNode[] };

export { importMarkdown, markdownToDoc, type MarkdownImport, type MarkdownImportOptions } from './markdown-parse.js';

/** Containers nested deeper than this are flattened to their text. */
const MAX_DEPTH = 40;
/** Upper bound on nodes visited per export (a document is capped at 1.5 MB, so this is never reached legitimately). */
const MAX_NODES = 500_000;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const typeOf = (n: unknown): string => (isObj(n) && typeof n.type === 'string' ? n.type : '');
const kidsOf = (n: unknown): unknown[] => (isObj(n) && Array.isArray(n.content) ? n.content : []);
const attrsOf = (n: unknown): Obj => (isObj(n) && isObj(n.attrs) ? n.attrs : {});

// Only ASCII whitespace is trimmed on purpose: JS trim() also eats NBSP, which we use to protect indentation.
const isAsciiWs = (c: number) => c === 32 || c === 9 || c === 10 || c === 13;
function trimAscii(s: string): string {
	let a = 0;
	let b = s.length;
	while (a < b && isAsciiWs(s.charCodeAt(a))) a++;
	while (b > a && isAsciiWs(s.charCodeAt(b - 1))) b--;
	return a === 0 && b === s.length ? s : s.slice(a, b);
}
const isWsCode = (c: number) => c === 32 || c === 9 || c === 10 || c === 13 || c === 12 || c === 11 || c === 0xa0;

type Ctx = { budget: number };
type Mode = 'block' | 'line' | 'cell';
/** `kind`: what a block is, so containers can join neighbours correctly. */
type Block = { text: string; kind?: 'p' | 'list' | 'olist' };

// ------------------------------------------------------------------------------------------------ public API

/** Markdown for an editor document. Returns '' for an empty document, otherwise text ending in one newline. */
export function docToMarkdown(doc: unknown): string {
	const ctx: Ctx = { budget: MAX_NODES };
	const nodes = Array.isArray(doc) ? doc : typeOf(doc) === 'doc' ? kidsOf(doc) : isObj(doc) ? [doc] : [];
	const text = joinBlocks(renderBlocks(nodes, ctx, 0), false);
	return text ? `${text}\n` : '';
}

/** A whole page: the title as a level-1 heading followed by the body (omitted when the title is blank). */
export function pageToMarkdown(title: string, doc: unknown): string {
	const body = docToMarkdown(doc);
	const heading = atxHeading(1, renderInline([{ type: 'text', text: title }], { budget: 1000 }, 'line'));
	if (!heading) return body;
	return body ? `${heading}\n\n${body}` : `${heading}\n`;
}

/** `# text`; a trailing run of # after a space would be read back as a closing sequence, so the last one is escaped. */
function atxHeading(level: number, text: string): string {
	if (!text) return '';
	let j = text.length;
	while (j > 0 && text.charCodeAt(j - 1) === 35) j--;
	if (j < text.length && (j === 0 || text.charCodeAt(j - 1) === 32)) text = `${text.slice(0, -1)}\\#`;
	return `${'#'.repeat(level)} ${text}`;
}

// ------------------------------------------------------------------------------------------------ blocks

/** Blocks separated by a blank line; `tight` lets a nested bullet list follow its paragraph directly (list items). */
function joinBlocks(blocks: Block[], tight: boolean): string {
	let out = '';
	for (let i = 0; i < blocks.length; i++) {
		const b = blocks[i]!;
		if (i > 0) out += tight && blocks[i - 1]!.kind === 'p' && b.kind === 'list' ? '\n' : '\n\n';
		out += b.text;
	}
	return out;
}

const family = (type: string): 'bullet' | 'ordered' | null =>
	type === 'bulletList' || type === 'taskList' || type === 'details' ? 'bullet' : type === 'orderedList' ? 'ordered' : null;

function renderBlocks(nodes: unknown[], ctx: Ctx, depth: number): Block[] {
	const out: Block[] = [];
	let run: unknown[] = []; // stray inline nodes at block level share one paragraph
	let prevFamily: 'bullet' | 'ordered' | null = null;
	let prevAlt = false;
	const flush = () => {
		if (run.length === 0) return;
		const text = renderInline(run, ctx, 'block');
		if (text) out.push({ text, kind: 'p' });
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
		if (!isObj(node)) continue;
		const fam = family(t);
		// Two lists in a row would merge into one when read back, so the second one uses the other marker character.
		const alt: boolean = fam !== null && fam === prevFamily ? !prevAlt : false;
		prevFamily = fam;
		prevAlt = alt;
		for (const b of renderBlock(node, ctx, depth, alt)) out.push(b);
	}
	flush();
	return out;
}

function renderBlock(node: Obj, ctx: Ctx, depth: number, alt: boolean): Block[] {
	const type = typeOf(node);
	if (depth > MAX_DEPTH) return textBlock(node);
	const attrs = attrsOf(node);
	switch (type) {
		case 'paragraph': {
			const text = renderInline(kidsOf(node), ctx, 'block');
			return text ? [{ text, kind: 'p' }] : [];
		}
		case 'heading': {
			const level = Math.min(3, Math.max(1, Math.trunc(Number(attrs.level)) || 1));
			const text = atxHeading(level, renderInline(kidsOf(node), ctx, 'line'));
			return text ? [{ text, kind: 'p' }] : [];
		}
		case 'blockquote':
			return [{ text: quote(joinBlocks(renderBlocks(kidsOf(node), ctx, depth + 1), false)) }];
		case 'callout': {
			const icon = cleanIcon(attrs.icon);
			const blocks = renderBlocks(kidsOf(node), ctx, depth + 1);
			if (icon) {
				if (blocks[0]?.kind === 'p' && !blocks[0].text.startsWith('#')) blocks[0] = { text: `${icon} ${blocks[0].text}`, kind: 'p' };
				else blocks.unshift({ text: icon, kind: 'p' });
			}
			return [{ text: quote(joinBlocks(blocks, false)) }];
		}
		case 'bulletList':
		case 'taskList':
		case 'orderedList':
			return [renderList(node, type, ctx, depth, alt)];
		case 'details': {
			// Markdown has no collapsible block: a bullet whose first line is the summary, the body indented below it.
			const parts = kidsOf(node);
			const summary = parts.find((p) => typeOf(p) === 'detailsSummary');
			const body = parts.find((p) => typeOf(p) === 'detailsContent');
			const blocks: Block[] = [];
			const summaryText = summary ? renderInline(kidsOf(summary), ctx, 'line') : '';
			if (summaryText) blocks.push({ text: summaryText, kind: 'p' });
			if (body) for (const b of renderBlocks(kidsOf(body), ctx, depth + 1)) blocks.push(b);
			if (blocks.length === 0) return [];
			return [{ text: renderItem(`${alt ? '*' : '-'} `, 2, blocks), kind: 'list' }];
		}
		case 'codeBlock': {
			const text = codeText(node);
			const lang = cleanLanguage(attrs.language);
			let longest = 0;
			let run = 0;
			for (let i = 0; i < text.length; i++) {
				run = text.charCodeAt(i) === 96 ? run + 1 : 0;
				if (run > longest) longest = run;
			}
			const fence = '`'.repeat(Math.max(3, longest + 1));
			return [{ text: `${fence}${lang}\n${text}${text ? '\n' : ''}${fence}` }];
		}
		case 'horizontalRule':
			return [{ text: '---' }];
		case 'subPage': {
			const ref = pageRef(attrs.id);
			return ref ? [{ text: ref, kind: 'p' }] : [];
		}
		case 'databaseView': {
			const ref = databasePlaceholder(attrs.id);
			return ref ? [{ text: ref, kind: 'p' }] : [];
		}
		case 'image': {
			const text = renderInline([node], ctx, 'block');
			return text ? [{ text, kind: 'p' }] : [];
		}
		case 'table':
			return renderTable(node, ctx);
		case 'listItem':
		case 'taskItem':
		case 'detailsContent':
		case 'doc':
			return renderBlocks(kidsOf(node), ctx, depth + 1); // stray container: keep its content
		default:
			return fallback(node, ctx, depth);
	}
}

/** Unknown node: its text content survives (as blocks when it holds blocks, otherwise as one paragraph). */
function fallback(node: Obj, ctx: Ctx, depth: number): Block[] {
	const kids = kidsOf(node);
	if (kids.length === 0) {
		const t = typeof node.text === 'string' ? renderInline([node], ctx, 'block') : '';
		return t ? [{ text: t, kind: 'p' }] : [];
	}
	const inline = kids.some((k) => {
		const t = typeOf(k);
		return t === 'text' || t === 'hardBreak' || (isObj(k) && typeof k.text === 'string');
	});
	if (inline) {
		const text = renderInline(kids, ctx, 'block');
		return text ? [{ text, kind: 'p' }] : [];
	}
	return renderBlocks(kids, ctx, depth + 1);
}

/** Last resort for absurdly deep structures: the text, flattened. */
function textBlock(node: Obj): Block[] {
	const text = escapeText(extractDocText(node, 200_000), 'line');
	return text ? [{ text, kind: 'p' }] : [];
}

function quote(body: string): string {
	if (!body) return '>';
	return body
		.split('\n')
		.map((l) => (l ? `> ${l}` : '>'))
		.join('\n');
}

/** One list item: `marker` + first line, continuation lines indented by `indent`. */
function renderItem(marker: string, indent: number, blocks: Block[]): string {
	const body = joinBlocks(blocks, true);
	if (!body) return marker.trimEnd();
	const pad = ' '.repeat(indent);
	return body
		.split('\n')
		.map((l, i) => (i === 0 ? marker + l : l ? pad + l : ''))
		.join('\n');
}

function renderList(node: Obj, type: string, ctx: Ctx, depth: number, alt: boolean): Block {
	const items = kidsOf(node).filter((k) => isObj(k) && (typeOf(k) === 'listItem' || typeOf(k) === 'taskItem'));
	const attrs = attrsOf(node);
	const start = type === 'orderedList' ? Math.min(999_999_000, Math.max(0, Math.trunc(Number(attrs.start)) || 1)) : 0;
	const lines: string[] = [];
	items.forEach((item, i) => {
		let marker: string;
		let indent = 2;
		if (type === 'orderedList') {
			marker = `${start + i}${alt ? ')' : '.'} `;
			indent = marker.length;
		} else if (type === 'taskList') marker = `${alt ? '*' : '-'} [${attrsOf(item).checked === true ? 'x' : ' '}] `;
		else marker = `${alt ? '*' : '-'} `;
		lines.push(renderItem(marker, indent, renderBlocks(kidsOf(item), ctx, depth + 1)));
	});
	return { text: lines.join('\n'), kind: type === 'orderedList' ? 'olist' : 'list' };
}

function renderTable(node: Obj, ctx: Ctx): Block[] {
	const rows: string[][] = [];
	for (const row of kidsOf(node)) {
		if (typeOf(row) !== 'tableRow') continue;
		const cells: string[] = [];
		for (const cell of kidsOf(row)) {
			const t = typeOf(cell);
			if (t === 'tableCell' || t === 'tableHeader') cells.push(cellText(cell, ctx));
		}
		rows.push(cells);
	}
	let cols = 0;
	for (const r of rows) if (r.length > cols) cols = r.length;
	if (rows.length === 0 || cols === 0) return [];
	const line = (cells: string[]) => `| ${Array.from({ length: cols }, (_, i) => cells[i] ?? '').join(' | ')} |`;
	const out = [line(rows[0]!), `| ${Array.from({ length: cols }, () => '---').join(' | ')} |`];
	for (let i = 1; i < rows.length; i++) out.push(line(rows[i]!));
	return [{ text: out.join('\n') }];
}

/** A table cell flattened to one line of inline text. */
function cellText(cell: unknown, ctx: Ctx): string {
	const parts: string[] = [];
	for (const child of kidsOf(cell)) {
		if (ctx.budget-- <= 0) break;
		const t = typeOf(child);
		const text =
			t === 'paragraph' || t === 'heading' ? renderInline(kidsOf(child), ctx, 'cell') : t === 'text' ? renderInline([child], ctx, 'cell') : escapeText(extractDocText(child, 50_000), 'cell');
		if (text) parts.push(text);
	}
	return parts.join(' ');
}

function codeText(node: Obj): string {
	let out = '';
	for (const k of kidsOf(node)) {
		if (isObj(k) && typeof k.text === 'string') out += k.text;
		else if (isObj(k)) out += extractDocText(k, 100_000);
	}
	return out.replace(/\r\n?/g, '\n').replace(/\u0000/g, '');
}

function cleanLanguage(v: unknown): string {
	return typeof v === 'string' && /^[A-Za-z0-9_+#.-]{1,40}$/.test(v) ? v : '';
}

function cleanIcon(v: unknown): string {
	if (typeof v !== 'string') return '';
	let out = '';
	for (const ch of v) if (ch >= ' ' && ch !== '\u007f' && out.length < 16) out += ch;
	return trimAscii(out);
}

// ------------------------------------------------------------------------------------------------ inline

type Layer = { key: string; open: string; close: string };
type Part =
	| { kind: 'text'; text: string; key: string; layers: Layer[]; code: boolean }
	| { kind: 'break' }
	| { kind: 'image'; alt: string; src: string }
	| { kind: 'ref'; text: string };
type Tok = { k: 't' | 'o' | 'c' | 'r'; s: string };

const MARK_ALIASES: Record<string, 'bold' | 'italic' | 'strike' | 'code'> = {
	bold: 'bold',
	strong: 'bold',
	italic: 'italic',
	em: 'italic',
	strike: 'strike',
	s: 'strike',
	del: 'strike',
	code: 'code'
};
const DELIMITERS = { bold: '**', italic: '*', strike: '~~' } as const;

/** The placeholder a link to a page is exported as, or '' when the id is not a page id. */
function pageRef(id: unknown): string {
	const valid = validPageId(id);
	return valid ? `[[page:${valid}]]` : '';
}

/** Image sources that can stay images in Markdown: files stored by this app, or ordinary web images. */
function safeImageSrc(v: unknown): string | null {
	if (typeof v !== 'string' || v.length > 2048) return null;
	if (v.startsWith('/api/files/')) return /^\/api\/files\/[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/.test(v) ? v : null;
	return safeHref(v) && !/^mailto:/i.test(v) ? v : null;
}

/** Link destination as it is written between the parentheses: parentheses escaped, anything unsafe percent-encoded. */
function encodeDestination(url: string): string {
	let out = '';
	for (const ch of url) {
		const c = ch.charCodeAt(0);
		if (ch === '(' || ch === ')') out += `\\${ch}`;
		else if (c <= 32 || c === 127 || ch === '<' || ch === '>' || ch === '\\') out += `%${c.toString(16).toUpperCase().padStart(2, '0')}`;
		else out += ch;
	}
	return out;
}

function collectParts(nodes: unknown[], ctx: Ctx, mode: Mode): Part[] {
	const parts: Part[] = [];
	const push = (p: Part) => {
		const last = parts[parts.length - 1];
		if (p.kind === 'text' && last?.kind === 'text' && last.key === p.key) last.text += p.text;
		else parts.push(p);
	};
	for (const node of nodes) {
		if (ctx.budget-- <= 0) break;
		if (!isObj(node)) continue;
		const type = typeOf(node);
		if (type === 'hardBreak') {
			push(mode === 'block' ? { kind: 'break' } : { kind: 'text', text: ' ', key: '', layers: [], code: false });
			continue;
		}
		if (type === 'pageMention') {
			const ref = pageRef(attrsOf(node).id);
			if (ref) push({ kind: 'ref', text: ref });
			continue;
		}
		if (type === 'image') {
			const attrs = attrsOf(node);
			const alt = typeof attrs.alt === 'string' ? attrs.alt : '';
			const src = safeImageSrc(attrs.src);
			// An image Markdown cannot carry (data:, javascript:, ...) falls back to its alt text.
			if (src && mode === 'block') push({ kind: 'image', alt, src });
			else if (alt) push({ kind: 'text', text: alt, key: '', layers: [], code: false });
			continue;
		}
		let text = typeof node.text === 'string' ? node.text : '';
		if (!text && type !== 'text') text = extractDocText(node, 50_000); // unknown inline node: its text, unformatted
		if (!text) continue;
		const layers: Layer[] = [];
		let code = false;
		if (type === 'text' && Array.isArray(node.marks)) {
			let link: Layer | null = null;
			const have = new Set<string>();
			for (const m of node.marks) {
				const name = typeOf(m);
				if (name === 'link') {
					const href = safeHref(attrsOf(m).href);
					if (href && !link) link = { key: `link:${href}`, open: '[', close: `](${encodeDestination(href)})` };
				} else if (MARK_ALIASES[name]) have.add(MARK_ALIASES[name]!);
				// every other mark (underline, highlight, textColor, ...) has no Markdown form: the text stays plain
			}
			code = have.has('code');
			if (link) layers.push(link);
			if (have.has('bold')) layers.push({ key: 'bold', open: DELIMITERS.bold, close: DELIMITERS.bold });
			if (have.has('italic')) layers.push({ key: 'italic', open: DELIMITERS.italic, close: DELIMITERS.italic });
			if (have.has('strike')) layers.push({ key: 'strike', open: DELIMITERS.strike, close: DELIMITERS.strike });
		}
		push({ kind: 'text', text, key: `${layers.map((l) => l.key).join('|')}${code ? '|code' : ''}`, layers, code });
	}
	return parts;
}

function renderInline(nodes: unknown[], ctx: Ctx, mode: Mode): string {
	const parts = collectParts(nodes, ctx, mode);
	// A break at either end of a paragraph means nothing in Markdown.
	while (parts[0]?.kind === 'break') parts.shift();
	while (parts[parts.length - 1]?.kind === 'break') parts.pop();

	const toks: Tok[] = [];
	const open: Layer[] = [];
	let lineStart = mode === 'block';

	const pushText = (s: string) => {
		if (!s) return;
		// Whitespace right after an opening delimiter would stop it from opening, so it moves in front of it.
		let i = toks.length;
		while (i > 0 && toks[i - 1]!.k === 'o') i--;
		if (i < toks.length) {
			let n = 0;
			while (n < s.length && isWsCode(s.charCodeAt(n))) n++;
			if (n > 0) {
				toks.splice(i, 0, { k: 't', s: s.slice(0, n) });
				s = s.slice(n);
			}
		}
		if (s) toks.push({ k: 't', s });
	};
	const pushClose = (layer: Layer) => {
		// Whitespace right before a closing delimiter would stop it from closing, so it moves behind it.
		let tail = '';
		const last = toks[toks.length - 1];
		if (last?.k === 't') {
			let e = last.s.length;
			while (e > 0 && isWsCode(last.s.charCodeAt(e - 1))) e--;
			if (e < last.s.length) {
				tail = last.s.slice(e);
				last.s = last.s.slice(0, e);
				if (!last.s) toks.pop();
			}
		}
		if (toks[toks.length - 1]?.k === 'o') toks.pop(); // nothing was inside: drop the empty pair
		else toks.push({ k: 'c', s: layer.close });
		if (tail) toks.push({ k: 't', s: tail });
	};
	const closeTo = (n: number) => {
		while (open.length > n) pushClose(open.pop()!);
	};

	for (const part of parts) {
		if (part.kind === 'break') {
			closeTo(0);
			toks.push({ k: 'r', s: '\\\n' });
			lineStart = true;
			continue;
		}
		if (part.kind === 'ref') {
			closeTo(0);
			toks.push({ k: 'r', s: part.text });
			lineStart = false;
			continue;
		}
		if (part.kind === 'image') {
			closeTo(0);
			toks.push({ k: 'r', s: `![${escapeAlt(part.alt)}](${encodeDestination(part.src)})` });
			lineStart = false;
			continue;
		}
		let k = 0;
		while (k < open.length && k < part.layers.length && open[k]!.key === part.layers[k]!.key) k++;
		closeTo(k);
		for (let j = k; j < part.layers.length; j++) {
			const layer = part.layers[j]!;
			const prev = toks[toks.length - 1];
			// "!" right before a link would turn it into an image
			if (layer.open === '[' && prev?.k === 't' && prev.s.endsWith('!')) prev.s = `${prev.s.slice(0, -1)}\\!`;
			open.push(layer);
			toks.push({ k: 'o', s: layer.open });
		}
		let text: string;
		if (part.code) text = codeSpan(part.text, mode);
		else {
			text = escapeText(part.text, mode);
			if (lineStart && open.length === 0) text = escapeLineStart(text);
		}
		if (open.length > 0 || firstNonSpace(text) !== -1) lineStart = false;
		pushText(text);
	}
	closeTo(0);
	let out = '';
	for (const t of toks) out += t.s;
	return trimAscii(out);
}

const firstNonSpace = (s: string): number => {
	for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) !== 32 && s.charCodeAt(i) !== 9) return i;
	return -1;
};

const isAlnum = (ch: string | undefined): boolean => ch !== undefined && /[\p{L}\p{N}]/u.test(ch);

/** Escapes the characters that would otherwise be read as formatting. */
function escapeText(s: string, mode: Mode): string {
	return s.replace(/[\\`*_[\]<~|\r\n\u0000]/g, (ch, offset: number, whole: string) => {
		switch (ch) {
			case '_':
				return isAlnum(whole[offset - 1]) && isAlnum(whole[offset + 1]) ? '_' : '\\_';
			case '|':
				return mode === 'cell' ? '\\|' : '|';
			case '\r':
			case '\n':
				return ' ';
			case '\u0000':
				return '';
			default:
				return `\\${ch}`;
		}
	});
}

const escapeAlt = (s: string): string => s.replace(/[\\[\]\r\n]/g, (ch) => (ch === '\r' || ch === '\n' ? ' ' : `\\${ch}`));

/** Escapes what would turn the start of a line into a heading, quote, list item, thematic break or code block. */
function escapeLineStart(s: string): string {
	let lead = 0;
	while (lead < s.length && s.charCodeAt(lead) === 32) lead++;
	if (lead >= 4) s = '\u00a0'.repeat(lead) + s.slice(lead); // 4 spaces would start an indented code block
	lead = Math.min(lead, 3);
	const c = s[lead];
	const at = (i: number) => s.charCodeAt(i);
	const endOrSpace = (i: number) => i >= s.length || at(i) === 32 || at(i) === 9;
	const esc = (i: number) => `${s.slice(0, i)}\\${s.slice(i)}`;
	if (c === '#') {
		let i = lead;
		while (i < s.length && at(i) === 35 && i - lead < 7) i++;
		if (i - lead <= 6 && endOrSpace(i)) return esc(lead);
	} else if (c === '>') return esc(lead);
	else if (c === '-' || c === '+') {
		if (endOrSpace(lead + 1)) return esc(lead);
		if (c === '-') {
			let i = lead;
			while (i < s.length && at(i) === 45) i++;
			if (i >= s.length && i - lead >= 2) return esc(lead); // "---" would be a thematic break or a setext underline
		}
	} else if (c === '=') {
		let i = lead;
		while (i < s.length && at(i) === 61) i++;
		if (i >= s.length) return esc(lead);
	} else if (c !== undefined && c >= '0' && c <= '9') {
		let i = lead;
		while (i < s.length && at(i) >= 48 && at(i) <= 57) i++;
		if (i - lead <= 9 && (at(i) === 46 || at(i) === 41) && endOrSpace(i + 1)) return esc(i);
	}
	return s;
}

function codeSpan(text: string, mode: Mode): string {
	let t = text.replace(/[\r\n]+/g, ' ').replace(/\u0000/g, '');
	if (mode === 'cell') t = t.replace(/\|/g, '\\|');
	if (!t) return '';
	let longest = 0;
	let run = 0;
	for (let i = 0; i < t.length; i++) {
		run = t.charCodeAt(i) === 96 ? run + 1 : 0;
		if (run > longest) longest = run;
	}
	const fence = '`'.repeat(longest + 1);
	const pad = t[0] === '`' || t[t.length - 1] === '`' || (t[0] === ' ' && t[t.length - 1] === ' ' && firstNonSpace(t) !== -1);
	return pad ? `${fence} ${t} ${fence}` : `${fence}${t}${fence}`;
}
