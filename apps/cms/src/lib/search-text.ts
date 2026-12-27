// Pure text helpers for search, shared by the server (indexing, snippets) and the client (highlighting).

/** Index caps. D1 limits a row to 2,000,000 bytes: a 1.5 MB document + 100k chars (<= 400 KB) of index text fits. */
export const MAX_BODY_CHARS = 100_000;
export const MAX_ROW_CHARS = 20_000;
/** The body of a row adds at most this much to its index text. */
export const MAX_ROW_BODY_CHARS = 20_000;
/** Hard cap of a stored row index (folding can lengthen text). With 1.5 MB of body and 250 KB of props a D1 row stays under 2 MB. */
export const MAX_ROW_INDEX_CHARS = 40_000;
export const MAX_TERMS = 6;
const MAX_TERM_CHARS = 64;

/** How text is stored and compared: compatibility-normalised (so "é" typed either way matches) and lowercased. */
export const fold = (s: string): string => s.normalize('NFKC').toLowerCase();

/** Search words from the user's input: folded, de-duplicated, bounded. Every word must match (AND). */
export function parseQuery(input: string): string[] {
	const words = fold(input).split(/\s+/).filter(Boolean);
	return [...new Set(words.map((w) => w.slice(0, MAX_TERM_CHARS)))].slice(0, MAX_TERMS);
}

const SEP = Symbol('separator');

/**
 * Plain text of an editor document (ProseMirror/Tiptap JSON), original case, blocks separated by a space.
 * Iterative with hard limits so a hostile or malformed document cannot overflow the stack or run long.
 */
export function extractDocText(doc: unknown, maxChars = MAX_BODY_CHARS): string {
	const out: string[] = [];
	let length = 0;
	let visited = 0;
	const stack: unknown[] = [doc];
	while (stack.length > 0 && length < maxChars && visited++ < 200_000) {
		const node = stack.pop();
		if (node === SEP) {
			out.push(' ');
			length += 1;
			continue;
		}
		if (!node || typeof node !== 'object') continue;
		const { text, content } = node as { text?: unknown; content?: unknown };
		if (typeof text === 'string') {
			out.push(text);
			length += text.length;
			continue;
		}
		stack.push(SEP); // emitted after the node's children
		if (Array.isArray(content)) for (let i = content.length - 1; i >= 0; i--) stack.push(content[i]);
	}
	return out.join('').replace(/\s+/g, ' ').trim().slice(0, maxChars);
}

type OptionLike = { id: string; name: string };
type PropertyLike = { id: string; type: string; options?: OptionLike[] };

/** Cuts `s` to at most `max` UTF-16 units without leaving half of a surrogate pair at the end. */
export function clip(s: string, max: number): string {
	if (s.length <= max) return s;
	const cut = s.slice(0, max);
	return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
}

const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();

/**
 * Searchable text of a database row (original case): what people type (title, text, url, date, number), the NAMES of the
 * chosen select / multi_select options (never their ids), the text of checklist items, and, when given, the plain text
 * of the row's body. Values of the wrong shape for their property (a type was changed) are skipped, never thrown on.
 * The property part is capped at MAX_ROW_CHARS and the body part at MAX_ROW_BODY_CHARS.
 */
export function rowSearchText(properties: PropertyLike[], props: Record<string, unknown>, body = ''): string {
	const parts: string[] = [];
	for (const p of properties) {
		const v = props[p.id];
		switch (p.type) {
			case 'title':
			case 'text':
			case 'url':
			case 'date':
				if (typeof v === 'string') parts.push(v);
				break;
			case 'number':
				if (typeof v === 'number') parts.push(String(v));
				break;
			case 'select': {
				const name = typeof v === 'string' ? p.options?.find((o) => o.id === v)?.name : undefined;
				if (name) parts.push(name);
				break;
			}
			case 'multi_select':
				if (Array.isArray(v)) for (const o of p.options ?? []) if (v.includes(o.id)) parts.push(o.name);
				break;
			case 'checklist':
				if (Array.isArray(v)) for (const item of v) if (item && typeof item === 'object' && typeof (item as { text?: unknown }).text === 'string') parts.push((item as { text: string }).text);
				break;
		}
	}
	const head = clip(squash(parts.join(' ')), MAX_ROW_CHARS);
	const tail = clip(squash(body), MAX_ROW_BODY_CHARS);
	return head && tail ? `${head} ${tail}` : head || tail;
}

/** The text stored in `db_rows.search_text`: `rowSearchText` folded, and bounded again (folding can lengthen text). */
export const rowIndexText = (properties: PropertyLike[], props: Record<string, unknown>, body = ''): string =>
	clip(fold(rowSearchText(properties, props, body)), MAX_ROW_INDEX_CHARS);

/** The value of a row's title property ('' when unset). */
export function rowTitle(properties: PropertyLike[], props: Record<string, unknown>): string {
	const t = properties.find((p) => p.type === 'title');
	const v = t ? props[t.id] : undefined;
	return typeof v === 'string' ? v : '';
}

/** A short excerpt of `text` around the first occurrence of any term (original case), or the start of the text. */
export function makeSnippet(text: string, terms: string[], before = 40, after = 90): string {
	if (!text) return '';
	const lower = text.toLowerCase();
	// Lowercasing can change length for exotic characters; then positions don't line up, so fall back to the start.
	const aligned = lower.length === text.length;
	let at = -1;
	let len = 0;
	if (aligned) {
		for (const t of terms) {
			const i = lower.indexOf(t);
			if (i !== -1 && (at === -1 || i < at)) {
				at = i;
				len = t.length;
			}
		}
	}
	if (at === -1) return text.length > before + after ? `${text.slice(0, before + after).trimEnd()}…` : text;
	const start = Math.max(0, at - before);
	const end = Math.min(text.length, at + len + after);
	return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`;
}

export type Segment = { text: string; hit: boolean };

/** Splits `text` into plain and matching parts for highlighting. Safe to render as text (never as HTML). */
export function segments(text: string, terms: string[]): Segment[] {
	const usable = terms.filter(Boolean);
	if (!text || usable.length === 0) return [{ text, hit: false }];
	const escaped = usable
		.slice()
		.sort((a, b) => b.length - a.length)
		.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
	const re = new RegExp(`(${escaped.join('|')})`, 'gi');
	const out: Segment[] = [];
	let last = 0;
	for (const m of text.matchAll(re)) {
		if (m[0].length === 0) continue;
		if (m.index > last) out.push({ text: text.slice(last, m.index), hit: false });
		out.push({ text: m[0], hit: true });
		last = m.index + m[0].length;
	}
	if (last < text.length) out.push({ text: text.slice(last), hit: false });
	return out.length ? out : [{ text, hit: false }];
}
