// Markdown -> editor document JSON (Tiptap/ProseMirror). A CommonMark subset plus GFM tables, task lists and
// strikethrough, written by hand (no dependencies) and built to be safe on hostile input:
//  - every scan is linear: no regular expression here can backtrack badly, and the few that run over untrusted text
//    are anchored and unambiguous;
//  - nesting is capped (blocks) and the inline parser has a global work budget, so a 2 MB file of `[a](` or `*a ` or
//    `> > > ` finishes in milliseconds and simply leaves the excess as plain text;
//  - the output only contains node/mark types the editor knows and never an empty text node;
//  - only http(s)/mailto links survive (anything else keeps its text), and only images stored by this app
//    (`/api/files/<key>`) are accepted: every other image is dropped and counted.

import { databaseNode, parseDatabasePlaceholder } from './editor/database-embed.js';
import type { DocJson, DocMark, DocNode } from './markdown.js';

export type MarkdownImportOptions = {
	/** Emit GFM tables as table/tableRow/tableHeader/tableCell nodes (needs the editor's table extension). Default true. */
	tables?: boolean;
	/** Images are inline nodes. Default false: Tiptap's Image is a block node, so a paragraph is split around it. */
	inlineImages?: boolean;
};
export type MarkdownImport = {
	doc: DocJson;
	/** Text of the first level-1 heading (or a `title:` in front matter), else null. */
	title: string | null;
	/** Images that were not accepted (only `/api/files/...` images are). */
	droppedImages: number;
};

export const MAX_MARKDOWN_CHARS = 4_000_000;
const MAX_BLOCK_DEPTH = 24;
const MAX_INLINE_CHARS = 200_000;
const MAX_DELIMS = 1500;
const MAX_BRACKETS = 1500;
const MAX_URL = 2048;
const MAX_TABLE_COLS = 100;

type Budget = { n: number };
type P = { tables: boolean; inlineImages: boolean; budget: Budget; dropped: number };

// ------------------------------------------------------------------------------------------------ public API

/** Markdown -> document. Never throws on odd input (only on text beyond MAX_MARKDOWN_CHARS). */
export function markdownToDoc(md: string, options: MarkdownImportOptions = {}): DocJson {
	return importMarkdown(md, options).doc;
}

export function importMarkdown(md: string, options: MarkdownImportOptions = {}): MarkdownImport {
	const source = typeof md === 'string' ? md : '';
	if (source.length > MAX_MARKDOWN_CHARS) throw new RangeError('markdown too large');
	const p: P = {
		tables: options.tables ?? true,
		inlineImages: options.inlineImages ?? false,
		budget: { n: Math.max(10_000_000, source.length * 8) },
		dropped: 0
	};
	const fm = frontMatter(normalizeLines(source));
	let content = parseBlocks(fm.lines, 0, p);

	let title: string | null = null;
	const at = content.findIndex((b) => b.type === 'heading' && b.attrs?.level === 1 && plainText(b) !== '');
	if (at !== -1) {
		title = plainText(content[at]!);
		if (at === 0) content = content.slice(1); // the title lives in the page header; do not repeat it in the body
	}
	title ??= fm.title;
	if (content.length === 0) content = [{ type: 'paragraph' }];
	return { doc: { type: 'doc', content }, title: title ? title.slice(0, 300) : null, droppedImages: p.dropped };
}

/** Text of a heading, one line, no formatting. */
function plainText(node: DocNode): string {
	let s = '';
	for (const k of node.content ?? []) if (typeof k.text === 'string') s += k.text;
	return s.replace(/\s+/g, ' ').trim();
}

// ------------------------------------------------------------------------------------------------ line helpers

const isSp = (c: number) => c === 32 || c === 9;

function trimAscii(s: string): string {
	let a = 0;
	let b = s.length;
	while (a < b && isSp(s.charCodeAt(a))) a++;
	while (b > a && isSp(s.charCodeAt(b - 1))) b--;
	return a === 0 && b === s.length ? s : s.slice(a, b);
}
function indentOf(l: string): number {
	let n = 0;
	while (n < l.length && l.charCodeAt(n) === 32) n++;
	return n;
}
function isBlank(l: string): boolean {
	for (let i = 0; i < l.length; i++) if (!isSp(l.charCodeAt(i))) return false;
	return true;
}

/** Strips a BOM and NULs, splits on any line ending and expands leading tabs (tab stops of 4). */
function normalizeLines(md: string): string[] {
	let s = md.charCodeAt(0) === 0xfeff ? md.slice(1) : md;
	if (s.includes('\u0000')) s = s.replace(/\u0000/g, '');
	const lines = s.split(/\r\n|\r|\n/);
	for (let k = 0; k < lines.length; k++) {
		const l = lines[k]!;
		let i = 0;
		let col = 0;
		let tab = false;
		while (i < l.length) {
			const c = l.charCodeAt(i);
			if (c === 32) col++;
			else if (c === 9) {
				col += 4 - (col % 4);
				tab = true;
			} else break;
			i++;
		}
		if (tab) lines[k] = ' '.repeat(col) + l.slice(i);
	}
	return lines;
}

/** `---` ... `---` at the top of a file. Only recognised when every line inside looks like YAML; only `title:` is used. */
function frontMatter(lines: string[]): { lines: string[]; title: string | null } {
	if (lines[0] === undefined || trimAscii(lines[0]) !== '---') return { lines, title: null };
	let end = -1;
	for (let k = 1; k < Math.min(lines.length, 200); k++) {
		const t = trimAscii(lines[k]!);
		if (t === '---' || t === '...') {
			end = k;
			break;
		}
	}
	if (end === -1) return { lines, title: null };
	let title: string | null = null;
	for (let k = 1; k < end; k++) {
		const l = lines[k]!;
		const c = l.charCodeAt(0);
		const keyLine = /^[A-Za-z0-9_.-]+[ \t]*:/.test(l);
		if (!(isBlank(l) || keyLine || c === 32 || c === 45 || c === 35)) return { lines, title: null }; // not YAML: it is content
		const m = /^title[ \t]*:/.exec(l);
		if (m && title === null) {
			let v = trimAscii(l.slice(m[0].length));
			if (v.length >= 2 && (v[0] === '"' || v[0] === "'") && v[v.length - 1] === v[0]) v = v.slice(1, -1);
			title = v === '' ? null : v;
		}
	}
	return { lines: lines.slice(end + 1), title };
}

// ------------------------------------------------------------------------------------------------ block predicates

type Fence = { ch: number; len: number; indent: number; info: string };

function fenceOpen(l: string, ind: number): Fence | null {
	if (ind > 3) return null;
	const ch = l.charCodeAt(ind);
	if (ch !== 96 && ch !== 126) return null;
	let k = ind;
	while (l.charCodeAt(k) === ch) k++;
	if (k - ind < 3) return null;
	const info = trimAscii(l.slice(k));
	if (ch === 96 && info.includes('`')) return null;
	return { ch, len: k - ind, indent: ind, info };
}
function fenceClose(l: string, f: Fence): boolean {
	const ind = indentOf(l);
	if (ind > 3) return false;
	let k = ind;
	while (l.charCodeAt(k) === f.ch) k++;
	if (k - ind < f.len) return false;
	for (; k < l.length; k++) if (!isSp(l.charCodeAt(k))) return false;
	return true;
}

function atx(l: string, ind: number): { level: number; text: string } | null {
	if (ind > 3 || l.charCodeAt(ind) !== 35) return null;
	let k = ind;
	while (l.charCodeAt(k) === 35) k++;
	const level = k - ind;
	if (level > 6 || (k < l.length && !isSp(l.charCodeAt(k)))) return null;
	let text = trimAscii(l.slice(k));
	let j = text.length;
	while (j > 0 && text.charCodeAt(j - 1) === 35) j--;
	if (j < text.length && (j === 0 || isSp(text.charCodeAt(j - 1)))) text = trimAscii(text.slice(0, j)); // closing ###
	return { level, text };
}

function isHr(l: string, ind: number): boolean {
	if (ind > 3) return false;
	const ch = l.charCodeAt(ind);
	if (ch !== 45 && ch !== 42 && ch !== 95) return false;
	let count = 0;
	for (let i = ind; i < l.length; i++) {
		const c = l.charCodeAt(i);
		if (c === ch) count++;
		else if (!isSp(c)) return false;
	}
	return count >= 3;
}

/** 1 for a `===` underline, 2 for `---`, else 0. */
function setextLevel(l: string, ind: number): 0 | 1 | 2 {
	if (ind > 3) return 0;
	const ch = l.charCodeAt(ind);
	if (ch !== 61 && ch !== 45) return 0;
	let k = ind;
	while (l.charCodeAt(k) === ch) k++;
	for (let j = k; j < l.length; j++) if (!isSp(l.charCodeAt(j))) return 0;
	return ch === 61 ? 1 : 2;
}

const isQuote = (l: string, ind: number) => ind <= 3 && l.charCodeAt(ind) === 62;
const stripQuote = (l: string, ind: number) => l.slice(l.charCodeAt(ind + 1) === 32 ? ind + 2 : ind + 1);

type Marker = { ordered: boolean; delim: number; start: number; contentIndent: number; rest: string; empty: boolean };

function listMarker(l: string, ind: number): Marker | null {
	if (ind > 3) return null;
	const c = l.charCodeAt(ind);
	let end: number;
	let ordered = false;
	let start = 1;
	let delim = c;
	if (c === 45 || c === 43 || c === 42) end = ind + 1;
	else if (c >= 48 && c <= 57) {
		let k = ind;
		while (k < l.length && l.charCodeAt(k) >= 48 && l.charCodeAt(k) <= 57) {
			k++;
			if (k - ind > 9) return null;
		}
		const d = l.charCodeAt(k);
		if (d !== 46 && d !== 41) return null;
		ordered = true;
		start = Number(l.slice(ind, k));
		delim = d;
		end = k + 1;
	} else return null;
	if (end < l.length && !isSp(l.charCodeAt(end))) return null;
	let k = end;
	while (k < l.length && isSp(l.charCodeAt(k))) k++;
	const spaces = k - end;
	if (k >= l.length) return { ordered, delim, start, contentIndent: end + 1, rest: '', empty: true };
	if (spaces >= 5) return { ordered, delim, start, contentIndent: end + 1, rest: l.slice(end + 1), empty: false };
	return { ordered, delim, start, contentIndent: end + spaces, rest: l.slice(end + spaces), empty: false };
}
const sameList = (a: Marker, b: Marker) => a.ordered === b.ordered && a.delim === b.delim;

/** Lines that start a new block and therefore end a paragraph. (Indented lines never do.) */
function interruptsParagraph(l: string): boolean {
	const ind = indentOf(l);
	if (ind > 3) return false;
	if (fenceOpen(l, ind) || atx(l, ind) || isHr(l, ind) || isQuote(l, ind)) return true;
	const m = listMarker(l, ind);
	return m !== null && !m.empty && (!m.ordered || m.start === 1);
}

/** Can a following unindented line continue the paragraph that `last` belongs to? */
function lazyOk(last: string): boolean {
	if (isBlank(last)) return false;
	const ind = indentOf(last);
	return ind < 4 && !fenceOpen(last, ind) && !atx(last, ind) && !isHr(last, ind);
}

// ------------------------------------------------------------------------------------------------ blocks

const para = (inline: DocNode[]): DocNode => (inline.length ? { type: 'paragraph', content: inline } : { type: 'paragraph' });

function pushParagraph(out: DocNode[], inline: DocNode[], p: P): void {
	if (p.inlineImages) {
		const cleaned = trimBreaks(inline);
		if (cleaned.length) out.push({ type: 'paragraph', content: cleaned });
		return;
	}
	// Tiptap's Image is a block node: split the paragraph around every image.
	let buf: DocNode[] = [];
	const flush = () => {
		const cleaned = trimBreaks(buf);
		if (cleaned.length) out.push({ type: 'paragraph', content: cleaned });
		buf = [];
	};
	for (const node of inline) {
		if (node.type === 'image') {
			flush();
			out.push(node);
		} else buf.push(node);
	}
	flush();
}

/** Drops hard breaks at both ends and whitespace-only text at the edges (they mean nothing in a paragraph). */
function trimBreaks(nodes: DocNode[]): DocNode[] {
	let a = 0;
	let b = nodes.length;
	const isCode = (n: DocNode) => n.marks?.some((m) => m.type === 'code') ?? false;
	const empty = (n: DocNode) => n.type === 'hardBreak' || (n.type === 'text' && !isCode(n) && isBlank(n.text ?? ''));
	while (a < b && empty(nodes[a]!)) a++;
	while (b > a && empty(nodes[b - 1]!)) b--;
	const out = nodes.slice(a, b);
	const first = out[0];
	if (first?.type === 'text' && !isCode(first)) out[0] = { ...first, text: first.text!.replace(/^[ \t]+/, '') };
	const last = out[out.length - 1];
	if (last?.type === 'text' && !isCode(last)) {
		let e = last.text!.length;
		while (e > 0 && isSp(last.text!.charCodeAt(e - 1))) e--;
		out[out.length - 1] = { ...last, text: last.text!.slice(0, e) };
	}
	return out;
}

function parseBlocks(lines: string[], depth: number, p: P): DocNode[] {
	const out: DocNode[] = [];
	const n = lines.length;
	let i = 0;
	let commentsPossible = true;
	while (i < n) {
		const line = lines[i]!;
		if (isBlank(line)) {
			i++;
			continue;
		}
		if (depth >= MAX_BLOCK_DEPTH) {
			// Absurdly deep nesting: the rest becomes one plain paragraph rather than more recursion.
			const flat = lines.slice(i).map(trimAscii).filter(Boolean).join(' ');
			if (flat) out.push({ type: 'paragraph', content: [{ type: 'text', text: flat }] });
			break;
		}
		const ind = indentOf(line);

		// indented code block
		if (ind >= 4) {
			const body: string[] = [];
			while (i < n && (isBlank(lines[i]!) || indentOf(lines[i]!) >= 4)) {
				body.push(lines[i]!.slice(4));
				i++;
			}
			while (body.length && isBlank(body[body.length - 1]!)) body.pop();
			out.push(codeNode(null, body.join('\n')));
			continue;
		}

		// fenced code block
		const fence = fenceOpen(line, ind);
		if (fence) {
			const body: string[] = [];
			i++;
			while (i < n && !fenceClose(lines[i]!, fence)) {
				const l = lines[i]!;
				body.push(l.slice(Math.min(indentOf(l), fence.indent)));
				i++;
			}
			if (i < n) i++; // the closing fence
			out.push(codeNode(codeLanguage(/^[A-Za-z0-9_+#.-]{1,40}/.exec(fence.info)?.[0] ?? null), body.join('\n')));
			continue;
		}

		const h = atx(line, ind);
		if (h) {
			const inline = parseInline(h.text, p, false);
			out.push({ type: 'heading', attrs: { level: Math.min(3, h.level) }, ...(inline.length ? { content: inline } : {}) });
			i++;
			continue;
		}

		if (isHr(line, ind)) {
			out.push({ type: 'horizontalRule' });
			i++;
			continue;
		}

		if (isQuote(line, ind)) {
			const inner: string[] = [];
			while (i < n) {
				const l = lines[i]!;
				const li = indentOf(l);
				if (isQuote(l, li)) {
					inner.push(stripQuote(l, li));
					i++;
				} else if (!isBlank(l) && inner.length > 0 && lazyOk(inner[inner.length - 1]!) && !interruptsParagraph(l)) {
					inner.push(l.slice(li)); // lazy continuation of the quoted paragraph
					i++;
				} else break;
			}
			const blocks = parseBlocks(inner, depth + 1, p);
			out.push({ type: 'blockquote', content: blocks.length ? blocks : [{ type: 'paragraph' }] });
			continue;
		}

		const marker = listMarker(line, ind);
		if (marker) {
			i = parseList(lines, i, marker, depth, p, out);
			continue;
		}

		// <!-- comments --> are invisible
		if (ind <= 3 && line.startsWith('<!--', ind)) {
			const one = trimAscii(line);
			if (one.length >= 7 && one.endsWith('-->')) {
				i++;
				continue;
			}
			if (commentsPossible) {
				let j = i + 1;
				while (j < n && !lines[j]!.includes('-->')) j++;
				if (j < n && trimAscii(lines[j]!).endsWith('-->')) {
					i = j + 1;
					continue;
				}
				commentsPossible = false; // there is no closing `-->` anywhere below: do not search again
			}
		}

		if (p.tables && i + 1 < n && line.includes('|')) {
			const t = parseTable(lines, i, p);
			if (t) {
				out.push(t.node);
				i = t.next;
				continue;
			}
		}

		// paragraph, or a setext heading when it is followed by === / ---
		const text: string[] = [line];
		i++;
		let setext = 0;
		while (i < n) {
			const l = lines[i]!;
			if (isBlank(l)) break;
			const level = setextLevel(l, indentOf(l));
			if (level) {
				setext = level;
				i++;
				break;
			}
			if (interruptsParagraph(l)) break;
			text.push(l);
			i++;
		}
		if (setext) {
			const inline = parseInline(joinParagraph(text, true), p, false);
			out.push({ type: 'heading', attrs: { level: Math.min(3, setext) }, ...(inline.length ? { content: inline } : {}) });
		} else {
			// A paragraph that is only `[[database:<id>]]` is an embedded database again (see markdown.ts); anywhere else it stays text.
			const embedded = text.length === 1 ? parseDatabasePlaceholder(text[0]!) : null;
			const node = embedded ? databaseNode(embedded) : null;
			if (node) out.push(node);
			else pushParagraph(out, parseInline(joinParagraph(text, false), p, true), p);
		}
	}
	return out;
}

/**
 * The editor's code blocks know a short list of languages (js, ts, json, html, css, python, bash, sql, rust) and show any
 * other value as plain text. Common spellings are mapped onto those names so imported code is highlighted; a language the
 * editor does not offer is kept as written (it survives a trip back to Markdown), and "text" means no language.
 */
const LANGUAGE_ALIASES: Record<string, string | null> = {
	javascript: 'js', jsx: 'js', mjs: 'js', cjs: 'js', node: 'js',
	typescript: 'ts', tsx: 'ts', mts: 'ts', cts: 'ts',
	jsonc: 'json', json5: 'json',
	htm: 'html', xhtml: 'html',
	py: 'python', python3: 'python', py3: 'python',
	sh: 'bash', shell: 'bash', zsh: 'bash', shellscript: 'bash',
	rs: 'rust',
	text: null, txt: null, plain: null, plaintext: null
};
function codeLanguage(name: string | null): string | null {
	if (name === null) return null;
	const key = name.toLowerCase();
	return Object.hasOwn(LANGUAGE_ALIASES, key) ? LANGUAGE_ALIASES[key]! : name;
}

function codeNode(language: string | null, text: string): DocNode {
	return { type: 'codeBlock', attrs: { language }, ...(text ? { content: [{ type: 'text', text }] } : {}) };
}

/** Paragraph lines -> one string. Hard breaks (trailing backslash or 2+ spaces) become NUL, soft breaks a space. */
function joinParagraph(text: string[], flat: boolean): string {
	let s = '';
	for (let k = 0; k < text.length; k++) {
		const l = text[k]!;
		let a = 0;
		while (a < l.length && isSp(l.charCodeAt(a))) a++;
		let e = l.length;
		while (e > a && isSp(l.charCodeAt(e - 1))) e--;
		if (k === text.length - 1) {
			s += l.slice(a, e);
			break;
		}
		let hard = l.length - e >= 2;
		let end = e;
		let slashes = 0;
		while (end - slashes > a && l.charCodeAt(end - slashes - 1) === 92) slashes++;
		if (slashes % 2 === 1 && l.length === e) {
			hard = true;
			end--; // the backslash is the break, not text
		}
		s += l.slice(a, end) + (hard && !flat ? '\u0000' : ' ');
	}
	return s;
}

// ------------------------------------------------------------------------------------------------ lists

type Item = { lines: string[]; task: boolean; checked: boolean };

function parseList(lines: string[], start: number, first: Marker, depth: number, p: P, out: DocNode[]): number {
	const n = lines.length;
	const items: Item[] = [];
	let i = start;
	let cur: Marker | null = first;
	while (cur) {
		const itemLines: string[] = [cur.rest];
		const contentIndent = cur.contentIndent;
		i++;
		let blanks = 0;
		while (i < n) {
			const l = lines[i]!;
			if (isBlank(l)) {
				if (itemLines.length === 1 && isBlank(itemLines[0]!)) break; // an item may start with one blank line, not two
				blanks++;
				i++;
				continue;
			}
			const li = indentOf(l);
			if (li >= contentIndent) {
				for (; blanks > 0; blanks--) itemLines.push('');
				itemLines.push(l.slice(contentIndent));
				i++;
				continue;
			}
			// a marker at this level starts the next item (or another list); anything else may continue the paragraph
			if (blanks === 0 && lazyOk(itemLines[itemLines.length - 1]!) && !interruptsParagraph(l) && !(li <= 3 && listMarker(l, li))) {
				itemLines.push(l.slice(li));
				i++;
				continue;
			}
			break;
		}
		let task = false;
		let checked = false;
		if (!first.ordered) {
			const head = itemLines[0]!;
			if (head.charCodeAt(0) === 91 && head.charCodeAt(2) === 93 && ' xX'.includes(head[1] ?? '?') && (head.length === 3 || isSp(head.charCodeAt(3)))) {
				task = true;
				checked = head[1] !== ' ';
				itemLines[0] = head.slice(3);
			}
		}
		items.push({ lines: itemLines, task, checked });
		cur = null;
		let j = i;
		while (j < n && isBlank(lines[j]!)) j++; // blank lines between items only make the list loose
		if (j < n) {
			const li = indentOf(lines[j]!);
			const next = listMarker(lines[j]!, li);
			if (next && sameList(next, first) && !isHr(lines[j]!, li)) {
				cur = next;
				i = j;
			}
		}
	}

	let list: DocNode | null = null;
	let kind = '';
	for (const item of items) {
		const blocks = parseBlocks(item.lines, depth + 1, p);
		if (blocks.length === 0 || blocks[0]!.type !== 'paragraph') blocks.unshift({ type: 'paragraph' }); // items start with a paragraph
		const k = item.task ? 'task' : first.ordered ? 'ordered' : 'bullet';
		if (!list || kind !== k) {
			list = k === 'task' ? { type: 'taskList', content: [] } : k === 'ordered' ? { type: 'orderedList', attrs: { start: first.start }, content: [] } : { type: 'bulletList', content: [] };
			kind = k;
			out.push(list);
		}
		list.content!.push(k === 'task' ? { type: 'taskItem', attrs: { checked: item.checked }, content: blocks } : { type: 'listItem', content: blocks });
	}
	return i;
}

// ------------------------------------------------------------------------------------------------ tables

/** Splits a table row on unescaped pipes. */
function splitRow(l: string): string[] {
	let s = trimAscii(l);
	if (s.charCodeAt(0) === 124) s = s.slice(1);
	if (s.charCodeAt(s.length - 1) === 124) {
		let slashes = 0;
		while (s.charCodeAt(s.length - 2 - slashes) === 92) slashes++;
		if (slashes % 2 === 0) s = s.slice(0, -1);
	}
	const cells: string[] = [];
	let from = 0;
	for (let k = 0; k < s.length; k++) {
		const c = s.charCodeAt(k);
		if (c === 92) k++; // an escaped character (including \|) never splits
		else if (c === 124) {
			cells.push(trimAscii(s.slice(from, k)));
			from = k + 1;
		}
	}
	cells.push(trimAscii(s.slice(from)));
	return cells;
}

/** Number of columns when `l` is a table delimiter row (| --- | :-: |), else 0. */
function delimiterColumns(l: string): number {
	if (!l.includes('-') || !l.includes('|') || indentOf(l) > 3) return 0;
	const cells = splitRow(l);
	for (const c of cells) {
		let a = 0;
		let b = c.length;
		if (c.charCodeAt(a) === 58) a++;
		if (b > a && c.charCodeAt(b - 1) === 58) b--;
		if (b <= a) return 0;
		for (let k = a; k < b; k++) if (c.charCodeAt(k) !== 45) return 0;
	}
	return cells.length;
}

function parseTable(lines: string[], i: number, p: P): { node: DocNode; next: number } | null {
	const cols = delimiterColumns(lines[i + 1]!);
	if (cols === 0 || cols > MAX_TABLE_COLS) return null;
	const header = splitRow(lines[i]!);
	if (header.length !== cols) return null;
	const rows: string[][] = [header];
	let j = i + 2;
	while (j < lines.length && !isBlank(lines[j]!) && !interruptsParagraph(lines[j]!)) {
		const cells = splitRow(lines[j]!);
		rows.push(cells.length > cols ? cells.slice(0, cols) : cells);
		j++;
	}
	const node: DocNode = {
		type: 'table',
		content: rows.map((cells, r) => ({
			type: 'tableRow',
			content: Array.from({ length: cols }, (_, c) => ({
				type: r === 0 ? 'tableHeader' : 'tableCell',
				content: [para(parseInline(cells[c] ?? '', p, false))]
			}))
		}))
	};
	return { node, next: j };
}

// ------------------------------------------------------------------------------------------------ inline

type Tok =
	| { k: 't'; s: string }
	| { k: 'b'; s: string } // `[` or `![` that may turn out to open a link or image
	| { k: 'd'; ch: number; n: number; orig: number; open: boolean; close: boolean } // run of * _ ~
	| { k: 'n'; node: DocNode } // finished node: code span, image, hard break
	| { k: 'w'; mark: DocMark | null; kids: Tok[] }; // wrapper: emphasis or link (null = keep only the text)

const SPECIAL = new Uint8Array(128);
for (const ch of '\\`*_~[]!<\u0000') SPECIAL[ch.charCodeAt(0)] = 1;

const BOLD: DocMark = { type: 'bold' };
const ITALIC: DocMark = { type: 'italic' };
const STRIKE: DocMark = { type: 'strike' };
const MARK_ORDER = ['link', 'bold', 'italic', 'strike'];

const isAsciiPunct = (c: number) => (c >= 33 && c <= 47) || (c >= 58 && c <= 64) || (c >= 91 && c <= 96) || (c >= 123 && c <= 126);
// A code point of -1 stands for the start or end of the text, which counts as whitespace.
const isUniWs = (cp: number) => cp === -1 || /\s/u.test(String.fromCodePoint(cp));
const isUniPunct = (cp: number) => cp !== -1 && /[\p{P}\p{S}]/u.test(String.fromCodePoint(cp));
function cpBefore(s: string, i: number): number {
	if (i <= 0) return -1;
	const c = s.charCodeAt(i - 1);
	if (c >= 0xdc00 && c <= 0xdfff && i >= 2) {
		const hi = s.charCodeAt(i - 2);
		if (hi >= 0xd800 && hi <= 0xdbff) return (hi - 0xd800) * 0x400 + (c - 0xdc00) + 0x10000;
	}
	return c;
}
const cpAfter = (s: string, i: number): number => (i >= s.length ? -1 : s.codePointAt(i)!);

/** The only link targets that are kept: web and mail addresses without whitespace or control characters. */
export function safeHref(v: unknown): string | null {
	if (typeof v !== 'string' || v.length === 0 || v.length > MAX_URL) return null;
	const href = trimAscii(v);
	if (!/^(https?:\/\/|mailto:)/i.test(href)) return null;
	for (let i = 0; i < href.length; i++) if (href.charCodeAt(i) <= 32 || href.charCodeAt(i) === 127) return null;
	return href;
}
/** The only image targets that are kept: files this app stored. */
function safeImage(v: string): string | null {
	return v.length <= 300 && /^\/api\/files\/[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/.test(v) ? v : null;
}

function indexBackticks(s: string): Map<number, number[]> {
	const runs = new Map<number, number[]>();
	let i = 0;
	while (i < s.length) {
		if (s.charCodeAt(i) !== 96) {
			i++;
			continue;
		}
		let k = i;
		while (s.charCodeAt(k) === 96) k++;
		const list = runs.get(k - i);
		if (list) list.push(i);
		else runs.set(k - i, [i]);
		i = k;
	}
	return runs;
}

/** `(url "title")` starting at the `(` at `from`; null when it is not a valid destination. */
function parseDestination(s: string, from: number, b: Budget): { url: string; end: number } | null {
	if (b.n <= 0) return null;
	const n = s.length;
	let j = from + 1;
	while (j < n && isSp(s.charCodeAt(j))) j++;
	let url: string;
	if (s.charCodeAt(j) === 60) {
		let k = j + 1;
		while (k < n && k - j < MAX_URL && s.charCodeAt(k) !== 62 && s.charCodeAt(k) !== 60) k++;
		if (s.charCodeAt(k) !== 62) return null;
		url = s.slice(j + 1, k);
		j = k + 1;
	} else {
		let depth = 0;
		let k = j;
		while (k < n && k - j < MAX_URL) {
			const c = s.charCodeAt(k);
			if (c <= 32 || c === 127) break;
			if (c === 92 && isAsciiPunct(s.charCodeAt(k + 1))) {
				k += 2;
				continue;
			}
			if (c === 40) depth++;
			else if (c === 41) {
				if (depth === 0) break;
				depth--;
			}
			k++;
		}
		if (depth !== 0 || k - j >= MAX_URL) return null;
		url = s.slice(j, k);
		j = k;
	}
	b.n -= j - from;
	while (j < n && isSp(s.charCodeAt(j))) j++;
	const q = s.charCodeAt(j);
	if (q === 34 || q === 39 || q === 40) {
		const closer = q === 40 ? 41 : q;
		let k = j + 1;
		while (k < n && k - j < 1000 && s.charCodeAt(k) !== closer) k += s.charCodeAt(k) === 92 ? 2 : 1;
		if (s.charCodeAt(k) !== closer) return null;
		j = k + 1;
		while (j < n && isSp(s.charCodeAt(j))) j++;
	}
	if (s.charCodeAt(j) !== 41) return null;
	return { url: url.replace(/\\([!-/:-@[-`{-~])/g, '$1'), end: j + 1 };
}

function plainOf(toks: Tok[]): string {
	let s = '';
	for (const t of toks) {
		if (s.length > 500) break;
		if (t.k === 't' || t.k === 'b') s += t.s;
		else if (t.k === 'd') s += String.fromCharCode(t.ch).repeat(t.n);
		else if (t.k === 'w') s += plainOf(t.kids);
		else if (t.node.type === 'text') s += t.node.text ?? '';
		else if (t.node.type === 'image') s += String(t.node.attrs?.alt ?? '');
	}
	return s.replace(/\s+/g, ' ').trim().slice(0, 300);
}

function matches(o: Extract<Tok, { k: 'd' }>, c: Extract<Tok, { k: 'd' }>): boolean {
	if (o.ch === 126) return o.n === 2 && c.n === 2;
	// "rule of 3": a run that can both open and close does not pair with a run when the lengths sum to a multiple of 3
	return !((c.open || o.close) && (o.orig + c.orig) % 3 === 0 && !(o.orig % 3 === 0 && c.orig % 3 === 0));
}

/** CommonMark's delimiter-stack algorithm over a token list. Unmatched delimiters stay and are emitted as text. */
function processEmphasis(toks: Tok[], b: Budget): Tok[] {
	let ci = 0;
	while (ci < toks.length) {
		const closer = toks[ci]!;
		if (closer.k !== 'd' || !closer.close || closer.n === 0) {
			ci++;
			continue;
		}
		let found = -1;
		for (let oi = ci - 1; oi >= 0; oi--) {
			if (--b.n < 0) return toks;
			const o = toks[oi]!;
			if (o.k === 'd' && o.ch === closer.ch && o.open && o.n > 0 && matches(o, closer)) {
				found = oi;
				break;
			}
		}
		if (found < 0) {
			closer.close = false;
			ci++;
			continue;
		}
		const opener = toks[found] as Extract<Tok, { k: 'd' }>;
		const use = closer.ch === 126 ? 2 : opener.n >= 2 && closer.n >= 2 ? 2 : 1;
		b.n -= toks.length - found;
		const inner = toks.splice(found + 1, ci - found - 1);
		toks.splice(found + 1, 0, { k: 'w', mark: closer.ch === 126 ? STRIKE : use === 2 ? BOLD : ITALIC, kids: inner });
		ci = found + 2;
		opener.n -= use;
		closer.n -= use;
		if (opener.n === 0) {
			toks.splice(found, 1);
			ci--;
		}
		if (closer.n === 0) toks.splice(ci, 1);
	}
	return toks;
}

const sameMarks = (a: DocMark[] | undefined, b: DocMark[] | undefined) => {
	const x = a ?? [];
	const y = b ?? [];
	return x.length === y.length && x.every((m, i) => m.type === y[i]!.type && m.attrs?.href === y[i]!.attrs?.href);
};

function addText(out: DocNode[], text: string, marks: DocMark[]): void {
	if (!text) return;
	const last = out[out.length - 1];
	if (last?.type === 'text' && sameMarks(last.marks, marks)) last.text += text;
	else out.push(marks.length ? { type: 'text', text, marks: marks.slice() } : { type: 'text', text });
}

function flatten(toks: Tok[], marks: DocMark[], out: DocNode[]): void {
	for (const t of toks) {
		switch (t.k) {
			case 't':
			case 'b':
				addText(out, t.s, marks);
				break;
			case 'd':
				addText(out, String.fromCharCode(t.ch).repeat(t.n), marks);
				break;
			case 'n':
				if (t.node.type === 'text') addText(out, t.node.text ?? '', t.node.marks ?? []); // code: no other marks apply
				else out.push(t.node);
				break;
			case 'w': {
				const m = t.mark;
				const next = m && !marks.some((x) => x.type === m.type) ? [...marks, m].sort((a, c) => MARK_ORDER.indexOf(a.type) - MARK_ORDER.indexOf(c.type)) : marks;
				flatten(t.kids, next, out);
				break;
			}
		}
	}
}

/** Inline Markdown -> nodes. `block` allows images and hard breaks; headings and table cells get plain text instead. */
function parseInline(src: string, p: P, block: boolean): DocNode[] {
	if (src.length === 0) return [];
	if (src.length > MAX_INLINE_CHARS) return [{ type: 'text', text: src.replace(/\u0000/g, ' ') }];
	const b = p.budget;
	const n = src.length;
	const toks: Tok[] = [];
	const brackets: { idx: number; image: boolean; active: boolean }[] = [];
	let delims = 0;
	let text = '';
	let runs: Map<number, number[]> | null = null;
	const runPtr = new Map<number, number>();
	const flush = () => {
		if (!text) return;
		const last = toks[toks.length - 1];
		if (last?.k === 't') last.s += text;
		else toks.push({ k: 't', s: text });
		text = '';
	};
	const hardBreak = () => {
		if (block) {
			flush();
			toks.push({ k: 'n', node: { type: 'hardBreak' } });
		} else text += ' ';
	};

	let i = 0;
	while (i < n) {
		const c = src.charCodeAt(i);
		if (c >= 128 || SPECIAL[c] === 0) {
			let j = i + 1;
			while (j < n) {
				const d = src.charCodeAt(j);
				if (d < 128 && SPECIAL[d] === 1) break;
				j++;
			}
			text += src.slice(i, j);
			i = j;
			continue;
		}
		switch (c) {
			case 92: // backslash
				if (isAsciiPunct(src.charCodeAt(i + 1))) {
					text += src[i + 1];
					i += 2;
				} else {
					text += '\\';
					i++;
				}
				break;
			case 0:
				hardBreak();
				i++;
				break;
			case 96: {
				// code span: closed by the next run of exactly the same number of backticks
				let k = i;
				while (src.charCodeAt(k) === 96) k++;
				const len = k - i;
				runs ??= indexBackticks(src);
				const list = runs.get(len);
				let q = -1;
				if (list) {
					let ptr = runPtr.get(len) ?? 0;
					while (ptr < list.length && list[ptr]! <= i) ptr++;
					runPtr.set(len, ptr);
					if (ptr < list.length) q = list[ptr]!;
				}
				if (q < 0) {
					text += src.slice(i, k);
					i = k;
					break;
				}
				let content = src.slice(k, q);
				if (content.length >= 2 && content[0] === ' ' && content[content.length - 1] === ' ' && !isBlank(content)) content = content.slice(1, -1);
				flush();
				toks.push({ k: 'n', node: { type: 'text', text: content, marks: [{ type: 'code' }] } });
				i = q + len;
				break;
			}
			case 42: // *
			case 95: // _
			case 126: {
				// ~
				let k = i;
				while (src.charCodeAt(k) === c) k++;
				const len = k - i;
				if (c === 126 && len !== 2) {
					text += src.slice(i, k);
					i = k;
					break;
				}
				const before = cpBefore(src, i);
				const after = cpAfter(src, k);
				const wsB = isUniWs(before);
				const wsA = isUniWs(after);
				const puB = isUniPunct(before);
				const puA = isUniPunct(after);
				const left = !wsA && (!puA || wsB || puB);
				const right = !wsB && (!puB || wsA || puA);
				const open = c === 95 ? left && (!right || puB) : left;
				const close = c === 95 ? right && (!left || puA) : right;
				if ((!open && !close) || delims >= MAX_DELIMS || --b.n < 0) {
					text += src.slice(i, k);
					i = k;
					break;
				}
				flush();
				toks.push({ k: 'd', ch: c, n: len, orig: len, open, close });
				delims++;
				i = k;
				break;
			}
			case 33: // !
				if (src.charCodeAt(i + 1) === 91 && brackets.length < MAX_BRACKETS) {
					flush();
					toks.push({ k: 'b', s: '![' });
					brackets.push({ idx: toks.length - 1, image: true, active: true });
					i += 2;
				} else {
					text += '!';
					i++;
				}
				break;
			case 91: // [
				if (brackets.length < MAX_BRACKETS) {
					flush();
					toks.push({ k: 'b', s: '[' });
					brackets.push({ idx: toks.length - 1, image: false, active: true });
				} else text += '[';
				i++;
				break;
			case 93: {
				// ]
				const br = brackets[brackets.length - 1];
				if (!br) {
					text += ']';
					i++;
					break;
				}
				const dest = br.active && src.charCodeAt(i + 1) === 40 ? parseDestination(src, i + 1, b) : null;
				if (!dest) {
					brackets.pop(); // not a link: the opener stays behind as literal text
					text += ']';
					i++;
					break;
				}
				flush();
				const inner = toks.splice(br.idx + 1);
				toks.pop(); // the opener itself
				brackets.pop();
				const kids = processEmphasis(inner, b);
				if (br.image) {
					const src2 = safeImage(dest.url);
					if (src2 === null) p.dropped++;
					else if (block) toks.push({ k: 'n', node: { type: 'image', attrs: { src: src2, alt: plainOf(kids) } } });
					else toks.push({ k: 't', s: plainOf(kids) });
				} else {
					const href = safeHref(dest.url);
					toks.push({ k: 'w', mark: href ? { type: 'link', attrs: { href } } : null, kids });
					for (const o of brackets) if (!o.image) o.active = false; // links do not nest
				}
				i = dest.end;
				break;
			}
			case 60: {
				// <
				const head = src.slice(i, i + 6).toLowerCase();
				const br = head.startsWith('<br>') ? 4 : head.startsWith('<br/>') ? 5 : head.startsWith('<br />') ? 6 : 0;
				if (br) {
					hardBreak();
					i += br;
					break;
				}
				let j = i + 1;
				const limit = Math.min(n, i + MAX_URL);
				while (j < limit) {
					const d = src.charCodeAt(j);
					if (d === 62 || d === 60 || d <= 32) break;
					j++;
				}
				const href = src.charCodeAt(j) === 62 ? safeHref(src.slice(i + 1, j)) : null;
				if (href) {
					flush();
					toks.push({ k: 'w', mark: { type: 'link', attrs: { href } }, kids: [{ k: 't', s: href }] });
					i = j + 1;
				} else {
					text += '<';
					i++;
				}
				break;
			}
		}
	}
	flush();
	const out: DocNode[] = [];
	flatten(processEmphasis(toks, b), [], out);
	return out;
}
