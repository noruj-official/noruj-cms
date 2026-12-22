import { Extension, type Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

// Find and replace inside one document. Matches are found per text block (so a match never spans two blocks or an
// inline atom such as a page mention) and drawn with ProseMirror decorations: nothing is written into the document
// until "Replace" is used, and every replacement is a normal, undoable edit made of plain text.

export const MAX_QUERY_CHARS = 200;
export const MAX_REPLACEMENT_CHARS = 2000;
/** More than this many matches are not looked for (a one-letter query in a huge page): the bar then says "2000+". */
export const MAX_MATCHES = 2000;
/** What a non-text inline leaf (a mention, a hard break) counts as: one character that no query contains. */
const LEAF = '\ufffc';

export type Range = { from: number; to: number };

/** Start offsets of the (non-overlapping) matches of `query` in `text`; case-insensitive unless `caseSensitive`. */
export function matchOffsets(text: string, query: string, caseSensitive: boolean, max = MAX_MATCHES): number[] {
	const out: number[] = [];
	if (!query || !text || query.length > text.length) return out;
	let hay = text;
	let needle = query;
	if (!caseSensitive) {
		const lower = text.toLowerCase();
		// A few characters change length when lower-cased: then offsets would drift, so match exactly instead.
		if (lower.length === text.length) {
			hay = lower;
			needle = query.toLowerCase();
		}
	}
	if (!needle || needle.length !== query.length) return out;
	for (let i = hay.indexOf(needle); i !== -1 && out.length < max; i = hay.indexOf(needle, i + needle.length)) out.push(i);
	return out;
}

/** All matches in the document, in order, with their document positions. */
export function findRanges(doc: PMNode, query: string, caseSensitive: boolean, max = MAX_MATCHES): Range[] {
	const out: Range[] = [];
	if (!query) return out;
	doc.descendants((node, pos) => {
		if (out.length >= max) return false;
		if (!node.isTextblock) return true;
		const text = node.textBetween(0, node.content.size, undefined, LEAF);
		for (const i of matchOffsets(text, query, caseSensitive, max - out.length)) out.push({ from: pos + 1 + i, to: pos + 1 + i + query.length });
		return false;
	});
	return out;
}

/** Index of the first match that starts at or after `pos`, wrapping to the first one; -1 when there are none. */
export function matchAtOrAfter(matches: Range[], pos: number): number {
	if (matches.length === 0) return -1;
	const i = matches.findIndex((m) => m.from >= pos);
	return i === -1 ? 0 : i;
}

export type FindState = { query: string; caseSensitive: boolean; matches: Range[]; current: number; decorations: DecorationSet; capped: boolean };
type Meta = { query: string; caseSensitive: boolean; pos: number } | { current: number } | { pos: number };

const EMPTY: FindState = { query: '', caseSensitive: false, matches: [], current: -1, decorations: DecorationSet.empty, capped: false };
const key = new PluginKey<FindState>('findReplace');

function build(doc: PMNode, query: string, caseSensitive: boolean, current: number, matches: Range[]): FindState {
	const decorations = matches.length
		? DecorationSet.create(doc, matches.map((m, i) => Decoration.inline(m.from, m.to, { class: i === current ? 'find-match find-current' : 'find-match' })))
		: DecorationSet.empty;
	return { query, caseSensitive, matches, current: matches.length ? current : -1, decorations, capped: matches.length >= MAX_MATCHES };
}

export type FindReplaceOptions = { onOpen: () => void };

export const FindReplace = Extension.create<FindReplaceOptions>({
	name: 'findReplace',
	addOptions: () => ({ onOpen: () => {} }),
	addProseMirrorPlugins() {
		return [
			new Plugin<FindState>({
				key,
				state: {
					init: () => EMPTY,
					apply(tr, prev, _old, next) {
						const meta = tr.getMeta(key) as Meta | undefined;
						if (meta && 'query' in meta) {
							const matches = findRanges(next.doc, meta.query, meta.caseSensitive);
							return build(next.doc, meta.query, meta.caseSensitive, matchAtOrAfter(matches, meta.pos), matches);
						}
						if (!prev.query) return prev;
						if (!tr.docChanged && !meta) return prev;
						const matches = tr.docChanged ? findRanges(next.doc, prev.query, prev.caseSensitive) : prev.matches;
						let current = prev.current;
						if (meta && 'current' in meta) current = meta.current;
						else if (meta && 'pos' in meta) current = matchAtOrAfter(matches, meta.pos);
						else current = Math.min(current, matches.length - 1);
						return build(next.doc, prev.query, prev.caseSensitive, current, matches);
					}
				},
				props: { decorations: (state) => key.getState(state)?.decorations ?? DecorationSet.empty }
			})
		];
	},
	addKeyboardShortcuts() {
		return {
			'Mod-h': () => {
				this.options.onOpen();
				return true;
			}
		};
	}
});

/** What the bar shows: the query, how many matches, which one is current. */
export function findState(editor: Editor): FindState {
	return key.getState(editor.state) ?? EMPTY;
}

function scrollToMatch(editor: Editor, index: number) {
	const m = findState(editor).matches[index];
	if (!m) return;
	try {
		const { node } = editor.view.domAtPos(m.from);
		const el = node.nodeType === 1 ? (node as Element) : node.parentElement;
		el?.scrollIntoView({ block: 'nearest' });
	} catch {
		/* the position is not in the DOM (a collapsed toggle): nothing to scroll to */
	}
}

/** Sets what to look for. The first match at or after the caret becomes the current one. */
export function setFind(editor: Editor, query: string, caseSensitive: boolean) {
	const q = query.slice(0, MAX_QUERY_CHARS);
	editor.view.dispatch(editor.state.tr.setMeta(key, { query: q, caseSensitive, pos: editor.state.selection.head } satisfies Meta));
	scrollToMatch(editor, findState(editor).current);
}

export function clearFind(editor: Editor) {
	editor.view.dispatch(editor.state.tr.setMeta(key, { query: '', caseSensitive: false, pos: 0 } satisfies Meta));
}

/** Moves to the next (1) or previous (-1) match, wrapping around. */
export function stepFind(editor: Editor, dir: 1 | -1) {
	const s = findState(editor);
	if (s.matches.length === 0) return;
	const current = (s.current + dir + s.matches.length) % s.matches.length;
	editor.view.dispatch(editor.state.tr.setMeta(key, { current } satisfies Meta));
	scrollToMatch(editor, current);
}

/** Replaces the current match with plain text and moves on to the next one. Returns whether anything was replaced. */
export function replaceCurrent(editor: Editor, replacement: string): boolean {
	const s = findState(editor);
	const m = s.matches[s.current];
	if (!editor.isEditable || !m) return false;
	const text = replacement.slice(0, MAX_REPLACEMENT_CHARS);
	editor.view.dispatch(editor.state.tr.insertText(text, m.from, m.to).setMeta(key, { pos: m.from + text.length } satisfies Meta));
	scrollToMatch(editor, findState(editor).current);
	return true;
}

/** Replaces every match in one step (one Undo puts them all back). Returns how many were replaced. */
export function replaceAll(editor: Editor, replacement: string): number {
	const { matches } = findState(editor);
	if (!editor.isEditable || matches.length === 0) return 0;
	const text = replacement.slice(0, MAX_REPLACEMENT_CHARS);
	const tr = editor.state.tr;
	// From the end to the start, so the positions of the matches still to come are not moved by the ones already done.
	for (let i = matches.length - 1; i >= 0; i--) tr.insertText(text, matches[i]!.from, matches[i]!.to);
	editor.view.dispatch(tr.setMeta(key, { pos: 0 } satisfies Meta));
	return matches.length;
}

/** The selected text when it is short and on one line (what Ctrl+H should offer to look for), else ''. */
export function selectionQuery(editor: Editor): string {
	const { from, to, empty } = editor.state.selection;
	if (empty || to - from > MAX_QUERY_CHARS) return '';
	const text = editor.state.doc.textBetween(from, to, '\n', LEAF);
	return text.includes('\n') || text.includes(LEAF) ? '' : text;
}
