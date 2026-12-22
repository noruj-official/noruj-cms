import { extractDocText } from './search-text.js';

// Pure helpers over an editor document (ProseMirror/Tiptap JSON), shared by the server (version previews) and the
// page UI (outline, statistics, read-only version preview). Documents come from the database or the editor but are
// treated as untrusted: every walk is bounded, and nothing here ever produces HTML.

type Json = { type?: unknown; text?: unknown; content?: unknown; attrs?: unknown; marks?: unknown };
const MAX_NODES = 200_000;

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null;
const childrenOf = (n: Json): Json[] => (Array.isArray(n.content) ? (n.content as unknown[]).filter(isObject) : []);

// ------------------------------------------------------------------------------------------------ outline

export type Heading = { level: 1 | 2 | 3; text: string };

/** H1-H3 headings in document order (also those nested in quotes/lists). Index i = the i-th `h1,h2,h3` in the editor DOM. */
export function headingsOf(doc: unknown, max = 300): Heading[] {
	const out: Heading[] = [];
	const stack: Json[] = isObject(doc) ? [doc] : [];
	let visited = 0;
	while (stack.length > 0 && out.length < max && visited++ < MAX_NODES) {
		const node = stack.pop()!;
		if (node.type === 'heading') {
			const level = (node.attrs as { level?: unknown } | undefined)?.level;
			if (level === 1 || level === 2 || level === 3) out.push({ level, text: extractDocText(node, 200) });
			continue; // headings do not contain blocks
		}
		const kids = childrenOf(node);
		for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]!);
	}
	return out;
}

// ------------------------------------------------------------------------------------------------ statistics

const WORDS_PER_MINUTE = 200;
const STATS_TEXT_CHARS = 1_000_000;

/** Words in the document (whitespace separated) and the reading time in whole minutes (0 for an empty page). */
export function docStats(doc: unknown): { words: number; minutes: number } {
	const text = extractDocText(doc, STATS_TEXT_CHARS);
	const words = text ? text.split(/\s+/).length : 0;
	return { words, minutes: words === 0 ? 0 : Math.max(1, Math.ceil(words / WORDS_PER_MINUTE)) };
}

/** True for a document with nothing in it: no content, or only empty paragraphs. */
export function docIsBlank(doc: unknown): boolean {
	if (!isObject(doc)) return true;
	return childrenOf(doc).every((n) => n.type === 'paragraph' && childrenOf(n).length === 0);
}

/** One line describing a version: the first heading, else the first words (max 120 characters). */
export function previewOf(doc: unknown): string {
	const first = headingsOf(doc, 20).find((h) => h.text);
	const text = first ? first.text : extractDocText(doc, 400);
	return text.length > 120 ? `${text.slice(0, 119).trimEnd()}…` : text;
}

// ------------------------------------------------------------------------------------------------ read-only preview

export type Run = { text: string; bold?: true; italic?: true; strike?: true; code?: true; link?: true };
export type PreviewBlock =
	| { kind: 'text'; style: 'p' | 'h1' | 'h2' | 'h3' | 'h4'; depth: number; quote: boolean; marker?: string; checked?: boolean; runs: Run[] }
	| { kind: 'code'; depth: number; quote: boolean; text: string }
	| { kind: 'hr'; depth: number; quote: boolean }
	| { kind: 'image'; depth: number; quote: boolean; src: string | null; alt: string };

const FILE_SRC = /^\/api\/files\/[\w-]+\/[0-9a-f-]{36}$/;
const MAX_DEPTH = 12; // visual indentation of nested lists
const MAX_LEVEL = 64; // structural recursion (quotes in quotes, ...)
const MAX_BLOCKS = 4000;

function runsOf(node: Json): Run[] {
	const runs: Run[] = [];
	for (const c of childrenOf(node)) {
		if (typeof c.text === 'string') {
			const run: Run = { text: c.text };
			for (const m of Array.isArray(c.marks) ? c.marks : []) {
				const t = isObject(m) ? m.type : undefined;
				if (t === 'bold') run.bold = true;
				else if (t === 'italic') run.italic = true;
				else if (t === 'strike') run.strike = true;
				else if (t === 'code') run.code = true;
				else if (t === 'link') run.link = true;
			}
			runs.push(run);
		} else if (c.type === 'hardBreak') runs.push({ text: '\n' });
		else if (c.type === 'pageMention') {
			const label = (c.attrs as { label?: unknown } | undefined)?.label;
			const name = typeof label === 'string' && label.trim() ? label.trim().slice(0, 120) : 'Page';
			runs.push({ text: `@${name}`, link: true });
		}
	}
	return runs;
}

/**
 * Flattens a document into simple blocks that a template renders as escaped text. Only what the editor can produce
 * is understood; anything else is skipped. Links are shown underlined but are not clickable and their URL is dropped.
 */
export function toPreviewBlocks(doc: unknown): PreviewBlock[] {
	const out: PreviewBlock[] = [];
	function walk(node: Json, depth: number, quote: boolean, marker?: { text: string; checked?: boolean }, level = 0) {
		if (out.length >= MAX_BLOCKS || depth > MAX_DEPTH || level > MAX_LEVEL) return;
		let pending = marker; // a list marker goes on the first block of its item only
		const take = () => {
			const m = pending;
			pending = undefined;
			return m;
		};
		switch (node.type) {
			case 'paragraph':
			case 'heading': {
				const level = (node.attrs as { level?: unknown } | undefined)?.level;
				const style = node.type === 'paragraph' ? 'p' : level === 1 ? 'h1' : level === 2 ? 'h2' : level === 3 ? 'h3' : 'h4';
				const m = take();
				out.push({ kind: 'text', style, depth, quote, marker: m?.text, checked: m?.checked, runs: runsOf(node) });
				return;
			}
			case 'codeBlock':
				take();
				out.push({ kind: 'code', depth, quote, text: extractDocText(node, 20_000) });
				return;
			case 'horizontalRule':
				out.push({ kind: 'hr', depth, quote });
				return;
			case 'databaseView':
				// An embedded database holds only an id (no title here): the preview shows that one is on the page.
				out.push({ kind: 'text', style: 'p', depth, quote, runs: [{ text: 'Embedded database', italic: true }] });
				return;
			case 'subPage': {
				const label = (node.attrs as { label?: unknown } | undefined)?.label;
				const name = typeof label === 'string' && label.trim() ? label.trim().slice(0, 120) : 'Sub-page';
				out.push({ kind: 'text', style: 'p', depth, quote, runs: [{ text: `📄 ${name}`, link: true }] });
				return;
			}
			case 'bookmark': {
				const a = (node.attrs ?? {}) as { title?: unknown; url?: unknown };
				const label = typeof a.title === 'string' && a.title.trim() ? a.title.trim() : typeof a.url === 'string' && a.url.trim() ? a.url.trim() : 'Bookmark';
				out.push({ kind: 'text', style: 'p', depth, quote, runs: [{ text: `🔖 ${label.slice(0, 160)}`, link: true }] });
				return;
			}
			case 'attachment': {
				const a = (node.attrs ?? {}) as { filename?: unknown };
				const name = typeof a.filename === 'string' && a.filename.trim() ? a.filename.trim().slice(0, 120) : 'Attachment';
				out.push({ kind: 'text', style: 'p', depth, quote, runs: [{ text: `📎 ${name}` }] });
				return;
			}
			case 'image': {
				const a = (node.attrs ?? {}) as { src?: unknown; alt?: unknown };
				out.push({
					kind: 'image',
					depth,
					quote,
					src: typeof a.src === 'string' && FILE_SRC.test(a.src) ? a.src : null,
					alt: typeof a.alt === 'string' ? a.alt.slice(0, 200) : ''
				});
				return;
			}
			case 'bulletList':
			case 'orderedList':
			case 'taskList': {
				const start = Number((node.attrs as { start?: unknown } | undefined)?.start) || 1;
				childrenOf(node).forEach((item, i) => {
					if (node.type === 'taskList') {
						const checked = (item.attrs as { checked?: unknown } | undefined)?.checked === true;
						walkItem(item, depth, quote, { text: checked ? '☑' : '☐', checked }, level + 1);
					} else walkItem(item, depth, quote, { text: node.type === 'orderedList' ? `${start + i}.` : '•' }, level + 1);
				});
				return;
			}
			case 'blockquote':
				for (const c of childrenOf(node)) walk(c, depth, true, undefined, level + 1);
				return;
			default:
				for (const c of childrenOf(node)) walk(c, depth, quote, undefined, level + 1);
		}
	}
	function walkItem(item: Json, depth: number, quote: boolean, marker: { text: string; checked?: boolean }, level: number) {
		let first = true;
		for (const c of childrenOf(item)) {
			const isList = c.type === 'bulletList' || c.type === 'orderedList' || c.type === 'taskList';
			walk(c, isList ? depth + 1 : depth, quote, first && !isList ? marker : undefined, level + 1);
			first = false;
		}
		if (first) out.push({ kind: 'text', style: 'p', depth, quote, marker: marker.text, checked: marker.checked, runs: [] });
	}
	if (isObject(doc)) for (const c of childrenOf(doc)) walk(c, 0, false);
	return out;
}
