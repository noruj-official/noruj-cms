import type { DocNode } from '../markdown.js';
import { inlineOf, markdownPasteContent } from './markdown-paste.js';

// What an AI reply becomes in the editor. The reply is untrusted text: a document it was asked about can steer it
// (prompt injection), so it must never reach the editor as an HTML string (Tiptap parses strings as HTML). It goes
// through the Markdown importer instead, which only produces node types the editor has: raw HTML stays literal text,
// links are limited to http(s)/mailto, and images that are not stored by this app are dropped.

/** Editor content for an AI reply, or null when there is nothing to insert. */
export function aiReplyContent(reply: string): DocNode[] | null {
	const text = reply.replace(/\r\n?/g, '\n').trim();
	if (!text) return null;
	const blocks = markdownPasteContent(text);
	if (!blocks) return null;
	// A single paragraph joins the line the caret is on instead of splitting it.
	return inlineOf(blocks) ?? blocks;
}
