import { extractDocText } from './search-text.js';

// What the page menu's info block shows about a document, derived from its editor JSON (no HTML, bounded walks).

const MAX_CHARS = 5_000_000;

/**
 * Characters in the document's text, spaces included. Blocks (paragraphs, headings, list items ...) count one space
 * between them and runs of white space count as one, the same text the search index and the word count use.
 */
export function docCharacters(doc: unknown): number {
	return extractDocText(doc, MAX_CHARS).length;
}

/** "Less than a minute" / "1 minute" / "3 minutes" for the whole-minute reading time of docStats (0 = nothing to read). */
export function readingTimeLabel(minutes: number): string {
	if (minutes <= 0) return 'None';
	return minutes === 1 ? '1 minute' : `${minutes} minutes`;
}

export type PageInfo = {
	createdAt: number;
	updatedAt: number;
	/** Documents only. */
	words?: number;
	characters?: number;
	minutes?: number;
};
