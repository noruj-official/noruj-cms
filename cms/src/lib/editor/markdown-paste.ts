import { importMarkdown } from '../markdown-parse.js';
import type { DocNode } from '../markdown.js';

// Pasting plain text that is clearly Markdown turns it into blocks. "Clearly" = at least two DIFFERENT Markdown features
// (a heading and a list, bold and a link, ...): a lone "- item" or "*" in ordinary prose is left alone. Detection works
// line by line with anchored, bounded patterns, so a huge or hostile clipboard cannot make it slow.

export const MIN_FEATURES = 2;
/** Only the start of a paste is inspected; a longer text with two features in its first 200 KB is Markdown. */
const SCAN_CHARS = 200_000;
/** Lines longer than this are treated as prose (minified code, base64): they are never scanned for features. */
const MAX_LINE = 1000;
/** Pastes beyond this are left to the browser (the importer accepts more, but a paste this big is not a note). */
export const MAX_PASTE_CHARS = 1_000_000;

const HEADING = /^ {0,3}#{1,6} +\S/;
const TASK = /^ {0,3}[-*+] +\[[ xX]\] +\S/;
const BULLET = /^ {0,3}[-*+] +\S/;
const ORDERED = /^ {0,3}\d{1,9}[.)] +\S/;
const QUOTE = /^ {0,3}> ?\S/;
const FENCE = /^ {0,3}(?:`{3,}|~{3,})/;
const RULE = /^ {0,3}(?:-(?: ?-){2,}|\*(?: ?\*){2,}|_(?: ?_){2,}) *$/;
const TABLE_SEPARATOR = /^ *\|? *:?-{3,}:? *(?:\| *:?-{3,}:? *)*\|? *$/;
const BOLD = /\*\*[^\s*][^*]*\*\*|__[^\s_][^_]*__/;
const STRIKE = /~~[^\s~][^~]*~~/;
const CODE = /`[^`]+`/;
const LINK = /\[[^\]]+\]\((?:https?:\/\/|mailto:)[^)\s]+\)/;
const IMAGE = /!\[[^\]]*\]\([^)\s]+\)/;

/** The Markdown features found in `text`, by name (at most one entry per kind). */
export function markdownFeatures(text: string): Set<string> {
	const found = new Set<string>();
	const lines = text.slice(0, SCAN_CHARS).split(/\r\n?|\n/);
	let previous = '';
	let inFence = false;
	for (const line of lines) {
		if (line.length > MAX_LINE) {
			previous = '';
			continue;
		}
		if (FENCE.test(line)) {
			found.add('fence');
			inFence = !inFence;
			previous = '';
			continue;
		}
		if (inFence) continue; // what is inside a code fence is code, not more Markdown
		if (HEADING.test(line)) found.add('heading');
		else if (TASK.test(line)) found.add('task');
		else if (BULLET.test(line)) found.add('bullet');
		else if (ORDERED.test(line)) found.add('ordered');
		else if (QUOTE.test(line)) found.add('quote');
		else if (RULE.test(line)) {
			// "---" under a line of text is a setext heading underline, not a rule; either way it is Markdown, but a lone
			// separator row of a table is recognised below instead.
			if (previous.trim() !== '' && !previous.includes('|')) found.add('heading');
			else found.add('rule');
		} else if (TABLE_SEPARATOR.test(line) && previous.includes('|') && line.includes('|')) found.add('table');
		if (BOLD.test(line)) found.add('bold');
		if (STRIKE.test(line)) found.add('strike');
		if (IMAGE.test(line)) found.add('image');
		if (LINK.test(line.replace(IMAGE, ''))) found.add('link');
		if (CODE.test(line)) found.add('code');
		previous = line;
	}
	return found;
}

/** True when plain pasted text should be converted: two or more different Markdown features, and not absurdly large. */
export function looksLikeMarkdown(text: string): boolean {
	if (text.length < 4 || text.length > MAX_PASTE_CHARS) return false;
	return markdownFeatures(text).size >= MIN_FEATURES;
}

/** Marks the paragraph that is put in front of the text so a leading "# Title" stays a heading (the importer lifts a first H1 into the page title). */
const SENTINEL = '\u2063';

/**
 * Editor blocks for pasted Markdown. Only node types the editor has come out of the importer; images that are not stored
 * by this app are dropped by it. Returns null when nothing usable results.
 */
export function markdownPasteContent(text: string): DocNode[] | null {
	let blocks: DocNode[];
	try {
		blocks = importMarkdown(`${SENTINEL}\n\n${text}`).doc.content;
	} catch {
		return null;
	}
	const first = blocks[0];
	if (first?.type === 'paragraph' && first.content?.length === 1 && first.content[0]?.text === SENTINEL) blocks = blocks.slice(1);
	return blocks.length > 0 ? blocks : null;
}

/** A single plain paragraph (bold text, a link, ...) is inserted inline so it joins the line the caret is on instead of splitting it. */
export function inlineOf(blocks: DocNode[]): DocNode[] | null {
	const only = blocks.length === 1 ? blocks[0]! : null;
	return only && only.type === 'paragraph' && only.content && only.content.length > 0 ? only.content : null;
}
