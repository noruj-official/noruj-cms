import { fold } from '../search-text.js';

/** The part of a sidebar entry the suggestion list needs. */
export type SuggestablePage = { id: string; title: string; kind: 'doc' | 'database'; icon: string | null; parent_id: string | null; updated_at: number };

/** With an empty query the list shows this many recently edited pages; a typed query may show a few more. */
export const RECENT_COUNT = 5;
export const MAX_SUGGESTIONS = 8;
/** Longer queries than this never match a title (titles are capped at 300 characters, queries are one short phrase). */
export const MAX_QUERY_CHARS = 80;

/** How a page is named in lists when it has no title. */
export const UNTITLED = 'Untitled';

/**
 * Pages to offer when linking: the live pages of the workspace without `excludeId` (the page being edited).
 * No query -> the five most recently edited. A query -> pages whose title contains every word of it, compared
 * case- and accent-insensitively (the same folding as search); titles that start with the query come first, then titles
 * with a word that starts with it, then the rest, each group newest first.
 */
export function suggestPages(pages: readonly SuggestablePage[], query: string, excludeId: string | null, limit = MAX_SUGGESTIONS): SuggestablePage[] {
	if (query.length > MAX_QUERY_CHARS) return [];
	const live = pages.filter((p) => p.id !== excludeId);
	const words = fold(query).split(/\s+/).filter(Boolean);
	if (words.length === 0) return [...live].sort((a, b) => b.updated_at - a.updated_at).slice(0, RECENT_COUNT);

	const phrase = words.join(' ');
	const scored: [SuggestablePage, number][] = [];
	for (const p of live) {
		const title = fold(p.title || UNTITLED);
		if (!words.every((w) => title.includes(w))) continue;
		const rank = title.startsWith(phrase) ? 0 : title.split(/[\s\-_/]+/).some((t) => t.startsWith(words[0]!)) ? 1 : 2;
		scored.push([p, rank]);
	}
	scored.sort((a, b) => a[1] - b[1] || b[0].updated_at - a[0].updated_at);
	return scored.slice(0, limit).map(([p]) => p);
}
