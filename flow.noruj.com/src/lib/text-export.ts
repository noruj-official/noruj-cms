// Editor document (ProseMirror/Tiptap JSON) -> plain text with a simple structure: underlined headings, "-" bullets,
// numbered items, "[ ]" / "[x]" tasks, "> " quotes and callouts, indented code, tables as rows of " | " separated cells.
// Pure and isomorphic. Documents are untrusted: recursion and work are bounded, unknown nodes keep their text, nothing throws.

import { extractDocText } from './search-text.js';

type Obj = Record<string, unknown>;
const isObj =(v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const typeOf = (n: unknown): string => (isObj(n) && typeof n.type === 'string' ? n.type : '');
const kidsOf = (n: unknown): unknown[] => (isObj(n) && Array.isArray(n.content) ? n.content : []);
const attrsOf = (n: unknown): Obj => (isObj(n) && isObj(n.attrs) ? n.attrs : {});

const LISTS = new Set(['bulletList', 'orderedList', 'taskList']);
const MAX_DEPTH = 40;
const MAX_NODES = 500_000;
type Ctx = { budget: number };

const BLOCKS = new Set(['paragraph', 'heading', 'blockquote', 'callout', 'details', 'bulletList', 'orderedList', 'taskList', 'listItem', 'taskItem', 'table', 'codeBlock', 'horizontalRule', 'databaseView']);

function safeUrl(v: unknown): string | null {
	if (typeof v !== 'string' || v.length > 2048 || !/^(https?:|mailto:)/i.test(v.trim())) return null;
	return v.trim();
}

/** Text of any node, blocks separated by a space. */
function plain(node: unknown, ctx: Ctx, depth = 0): string {
	if (!isObj(node) || ctx.budget-- <= 0 || depth > MAX_DEPTH) return '';
	if (typeof node.text === 'string') return node.text;
	const kids = kidsOf(node);
	const parts = kids.map((k) => plain(k, ctx, depth + 1));
	return kids.some((k) => BLOCKS.has(typeOf(k))) ? parts.filter(Boolean).join(' ') : parts.join('');
}

function chip(node: Obj, ctx: Ctx): string {
	const a = attrsOf(node);
	for (const key of ['label', 'title', 'text', 'name']) if (typeof a[key] === 'string' && a[key].trim()) return a[key].trim().slice(0, 300);
	return plain(node, ctx).trim().slice(0, 300) || (/page|mention|link/i.test(typeOf(node)) ? '[page]' : '');
}

function inline(nodes: unknown[], ctx: Ctx): string {
	let out = '';
	for (const node of nodes) {
		if (ctx.budget-- <= 0) break;
		if (!isObj(node)) continue;
		const type = typeOf(node);
		if (type === 'hardBreak') out += '\n';
		else if (type === 'image') out += imageText(node);
		else if (type === 'text' || typeof node.text === 'string') {
			const text = String(node.text ?? '');
			const link = (Array.isArray(node.marks) ? node.marks : []).find((m) => typeOf(m) === 'link');
			const url = link ? safeUrl(attrsOf(link).href) : null;
			out += url && url.replace(/^mailto:/i, '') !== text.trim() && url !== text.trim() ? `${text} (${url})` : text;
		} else out += chip(node, ctx);
	}
	return out;
}

const imageText = (node: Obj): string => {
	const alt = attrsOf(node).alt;
	return typeof alt === 'string' && alt.trim() ? `[image: ${alt.trim().slice(0, 300)}]` : '[image]';
};

/** Every line of `text` gets `first` in front of the first line and `rest` in front of the others (blank lines stay blank). */
function prefix(text: string, first: string, rest: string): string {
	return text
		.split('\n')
		.map((l, i) => (l === '' ? '' : (i === 0 ? first : rest) + l))
		.join('\n');
}

/** `> ` in front of every line; a blank line inside the quote stays part of it (`>`). */
const quoted = (text: string): string =>
	text
		.split('\n')
		.map((l) => (l === '' ? '>' : `> ${l}`))
		.join('\n');

function blocks(nodes: unknown[], ctx: Ctx, depth: number): string[] {
	const out: string[] = [];
	let run: unknown[] = [];
	const flush = () => {
		if (run.length === 0) return;
		const t = inline(run, ctx).trim();
		if (t) out.push(t);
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
		if (isObj(node)) for (const b of block(node, ctx, depth)) if (b !== '') out.push(b);
	}
	flush();
	return out;
}

const join = (parts: string[]): string => parts.join('\n\n');

function list(node: Obj, type: string, ctx: Ctx, depth: number): string {
	const start = Math.max(0, Math.min(999_999, Math.trunc(Number(attrsOf(node).start)) || 1));
	const lines: string[] = [];
	kidsOf(node).forEach((item, i) => {
		if (!isObj(item)) return;
		const marker = type === 'orderedList' ? `${start + i}. ` : type === 'taskList' ? (attrsOf(item).checked === true ? '[x] ' : '[ ] ') : '- ';
		// a nested list follows its item directly; other blocks are separated by a blank line
		let text = '';
		for (const child of kidsOf(item)) {
			if (!isObj(child)) continue;
			for (const b of block(child, ctx, depth + 1)) {
				if (b === '') continue;
				text += text === '' ? b : LISTS.has(typeOf(child)) ? `\n${b}` : `\n\n${b}`;
			}
		}
		lines.push(prefix(text, marker, ' '.repeat(marker.length)) || marker.trimEnd());
	});
	return lines.join('\n');
}

function block(node: Obj, ctx: Ctx, depth: number): string[] {
	const type = typeOf(node);
	if (depth > MAX_DEPTH) {
		const t = extractDocText(node, 200_000).trim(); // absurdly deep: the text, flattened (iteratively)
		return t ? [t] : [];
	}
	const kids = kidsOf(node);
	switch (type) {
		case 'paragraph': {
			const t = inline(kids, ctx).trim();
			return t ? [t] : [];
		}
		case 'heading': {
			const t = inline(kids, ctx).replace(/\s*\n\s*/g, ' ').trim();
			if (!t) return [];
			const level = Math.trunc(Number(attrsOf(node).level)) || 1;
			return [level <= 1 ? `${t}\n${'='.repeat(Math.min(t.length, 80))}` : level === 2 ? `${t}\n${'-'.repeat(Math.min(t.length, 80))}` : t];
		}
		case 'blockquote':
			return [join(blocks(kids, ctx, depth + 1))].filter((t) => t.trim() !== '').map(quoted);
		case 'callout': {
			const icon = typeof attrsOf(node).icon === 'string' ? (attrsOf(node).icon as string).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 16).trim() : '';
			const body = join(blocks(kids, ctx, depth + 1));
			return [icon ? `${icon} ${body}` : body].filter((t) => t.trim() !== '').map(quoted);
		}
		case 'bulletList':
		case 'orderedList':
		case 'taskList':
			return [list(node, type, ctx, depth)];
		case 'listItem':
		case 'taskItem':
			return blocks(kids, ctx, depth + 1);
		case 'details': {
			const summary = kids.find((k) => typeOf(k) === 'detailsSummary');
			const body = kids.find((k) => typeOf(k) === 'detailsContent');
			const head = inline(kidsOf(summary), ctx).trim() || 'Toggle';
			const inner = join(blocks([...kidsOf(body), ...kids.filter((k) => k !== summary && k !== body)], ctx, depth + 1));
			return [inner ? `+ ${head}\n${prefix(inner, '  ', '  ')}` : `+ ${head}`];
		}
		case 'detailsSummary':
			return [inline(kids, ctx).trim()];
		case 'detailsContent':
			return blocks(kids, ctx, depth + 1);
		case 'codeBlock': {
			const code = plain(node, ctx).replace(/\r\n?/g, '\n').replace(/\u0000/g, '');
			return code === '' ? [] : [prefix(code, '    ', '    ')];
		}
		case 'databaseView': {
			const label = attrsOf(node).label;
			return [`Database: ${typeof label === 'string' && label.trim() ? label.trim().slice(0, 300) : '[database]'}`];
		}
		case 'horizontalRule':
			return ['--------'];
		case 'image':
			return [imageText(node)];
		case 'table': {
			const rows: string[][] = [];
			const stray: string[] = []; // text that is not where a table keeps its text (a document the editor would not write): kept, after the table
			for (const row of kids) {
				if (typeOf(row) !== 'tableRow') {
					const t = plain(row, ctx).replace(/\s+/g, ' ').trim();
					if (t) stray.push(t);
					continue;
				}
				const cells = kidsOf(row);
				for (const c of cells) {
					if (typeOf(c) === 'tableCell' || typeOf(c) === 'tableHeader') continue;
					const t = plain(c, ctx).replace(/\s+/g, ' ').trim();
					if (t) stray.push(t);
				}
				rows.push(cells.filter((c) => typeOf(c) === 'tableCell' || typeOf(c) === 'tableHeader').map((c) => plain(c, ctx).replace(/\s+/g, ' ').trim()));
			}
			if (rows.length === 0) return stray;
			const widths: number[] = [];
			for (const r of rows) r.forEach((c, i) => (widths[i] = Math.min(40, Math.max(widths[i] ?? 0, c.length))));
			const line = (r: string[]) => r.map((c, i) => c.padEnd(widths[i] ?? 0)).join(' | ').trimEnd();
			const header = typeOf(kidsOf(kids.find((r) => typeOf(r) === 'tableRow'))[0]) === 'tableHeader';
			const lines = rows.map(line);
			if (header && lines.length > 1) lines.splice(1, 0, widths.map((w) => '-'.repeat(Math.max(3, w))).join('-+-'));
			return [lines.join('\n'), ...stray];
		}
		case 'doc':
			return blocks(kids, ctx, depth + 1);
		default: {
			if (kids.length === 0) {
				const t = typeof node.text === 'string' ? node.text : chip(node, ctx);
				return t ? [t] : [];
			}
			if (kids.some((k) => BLOCKS.has(typeOf(k)))) return blocks(kids, ctx, depth + 1);
			const t = inline(kids, ctx).trim();
			return t ? [t] : [];
		}
	}
}

/** Plain text for the content of a document: blocks separated by a blank line, ending in one newline ('' when empty). */
export function docToText(doc: unknown): string {
	const ctx: Ctx = { budget: MAX_NODES };
	const nodes = typeOf(doc) === 'doc' ? kidsOf(doc) : Array.isArray(doc) ? doc : isObj(doc) ? [doc] : [];
	const body = join(blocks(nodes, ctx, 0));
	return body ? `${body}\n` : '';
}

/** A whole page: the title (underlined) and the body. */
export function pageToText(title: string, doc: unknown): string {
	const name = title.replace(/\s+/g, ' ').trim();
	const body = docToText(doc);
	if (!name) return body;
	const head = `${name}\n${'='.repeat(Math.min(Math.max(name.length, 3), 80))}`;
	return body ? `${head}\n\n${body}` : `${head}\n`;
}
