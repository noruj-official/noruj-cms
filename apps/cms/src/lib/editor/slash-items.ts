import type { Editor, Range } from '@tiptap/core';
import { fold } from '../search-text.js';
import { DEFAULT_CALLOUT_ICON } from './palette.js';

export interface SlashContext {
	editor: Editor;
	/** The typed "/query" text, which every command removes first. */
	range: Range;
	/** Opens the image file picker. */
	pickImage: () => void;
	/** Opens the attachment file picker. */
	pickFile: () => void;
	/** Creates a new page inside the page being edited and puts a card for it in the document at the caret. */
	createSubPage: () => void;
	/** Creates a new database inside the page being edited and puts it in the document at the caret. */
	createDatabase: () => void;
	/** Opens the list of the user's databases at the caret; the chosen one is put in the document. */
	pickDatabase: () => void;
}

export interface SlashItem {
	id: string;
	title: string;
	hint: string;
	/** A short glyph shown at the start of the row. */
	icon: string;
	/** Extra words that also match the filter (title words always match). */
	keywords: string[];
	run: (ctx: SlashContext) => void;
}

const base = ({ editor, range }: SlashContext) => editor.chain().focus().deleteRange(range);

export const SLASH_ITEMS: SlashItem[] = [
	{ id: 'text', title: 'Text', hint: 'Plain paragraph', icon: 'T', keywords: ['paragraph', 'plain', 'p'], run: (c) => void base(c).clearNodes().run() },
	{ id: 'h1', title: 'Heading 1', hint: 'Big section heading', icon: 'H1', keywords: ['h1', 'title', 'large'], run: (c) => void base(c).setNode('heading', { level: 1 }).run() },
	{ id: 'h2', title: 'Heading 2', hint: 'Medium heading', icon: 'H2', keywords: ['h2', 'subtitle', 'medium'], run: (c) => void base(c).setNode('heading', { level: 2 }).run() },
	{ id: 'h3', title: 'Heading 3', hint: 'Small heading', icon: 'H3', keywords: ['h3', 'small'], run: (c) => void base(c).setNode('heading', { level: 3 }).run() },
	{ id: 'bullet', title: 'Bullet list', hint: 'A simple list', icon: '•', keywords: ['ul', 'unordered', 'list'], run: (c) => void base(c).toggleBulletList().run() },
	{ id: 'numbered', title: 'Numbered list', hint: 'A list with numbers', icon: '1.', keywords: ['ol', 'ordered', 'list'], run: (c) => void base(c).toggleOrderedList().run() },
	{ id: 'checklist', title: 'Checklist', hint: 'Track tasks with checkboxes', icon: '☑', keywords: ['todo', 'task', 'checkbox', 'check'], run: (c) => void base(c).toggleTaskList().run() },
	{ id: 'quote', title: 'Quote', hint: 'Quote a passage', icon: '❝', keywords: ['blockquote', 'citation'], run: (c) => void base(c).toggleBlockquote().run() },
	{ id: 'code', title: 'Code block', hint: 'Monospaced code', icon: '{ }', keywords: ['pre', 'snippet', 'program'], run: (c) => void base(c).setCodeBlock().run() },
	{ id: 'divider', title: 'Divider', hint: 'A horizontal line', icon: '―', keywords: ['hr', 'rule', 'line', 'separator'], run: (c) => void base(c).setHorizontalRule().run() },
	{
		id: 'image',
		title: 'Image',
		hint: 'Upload a picture',
		icon: '🖼',
		keywords: ['picture', 'photo', 'upload'],
		run: (c) => {
			base(c).run();
			c.pickImage();
		}
	},
	{ id: 'table', title: 'Table', hint: '3 x 3 grid with a header row', icon: '▦', keywords: ['grid', 'rows', 'columns'], run: (c) => void base(c).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
	{
		id: 'callout',
		title: 'Callout',
		hint: 'Highlight a note',
		icon: DEFAULT_CALLOUT_ICON,
		keywords: ['note', 'info', 'warning', 'tip', 'box'],
		run: (c) => void base(c).setCallout({ icon: DEFAULT_CALLOUT_ICON }).run()
	},
	{
		id: 'toggle',
		title: 'Toggle',
		hint: 'Collapsible section',
		icon: '▸',
		keywords: ['details', 'collapse', 'expand', 'summary', 'accordion'],
		run: (c) => void base(c).setDetails().updateAttributes('details', { open: true }).run()
	},
	{
		id: 'page',
		title: 'Page',
		hint: 'A new page inside this one',
		icon: '📄',
		keywords: ['subpage', 'sub-page', 'child', 'nested', 'document', 'new page'],
		run: (c) => {
			base(c).run();
			c.createSubPage();
		}
	},
	{
		id: 'database-new',
		title: 'Project (new)',
		hint: 'A new project inside this page',
		icon: '🗂',
		keywords: ['project', 'database', 'db', 'embed', 'inline', 'create', 'new'],
		run: (c) => {
			base(c).run();
			c.createDatabase();
		}
	},
	{
		id: 'database-linked',
		title: 'Project (linked)',
		hint: 'Show an existing project here',
		icon: '🔗',
		keywords: ['project', 'database', 'db', 'embed', 'existing', 'choose', 'linked'],
		run: (c) => {
			base(c).run();
			c.pickDatabase();
		}
	},
	{
		id: 'bookmark',
		title: 'Bookmark',
		hint: 'Embed a safe link preview card',
		icon: '🔖',
		keywords: ['link', 'preview', 'url', 'embed', 'unfurl'],
		run: (c) => void base(c).insertContent({ type: 'bookmark', attrs: { url: '', title: '', description: '', siteName: '' } }).run()
	},
	{
		id: 'file',
		title: 'File attachment',
		hint: 'Upload a downloadable file',
		icon: '📎',
		keywords: ['upload', 'attachment', 'pdf', 'zip', 'document'],
		run: (c) => {
			base(c).run();
			c.pickFile();
		}
	},
	{
		id: 'toggle-heading',
		title: 'Toggle heading',
		// Inserts an open details block (same node as Toggle); clarify in hint until a dedicated heading summary exists.
		hint: 'Collapsible section (details block)',
		icon: '▾H',
		keywords: ['toggle', 'heading', 'collapse', 'section'],
		run: (c) => void base(c).setDetails().updateAttributes('details', { open: true }).run()
	},
	{
		id: 'columns-2',
		title: '2 columns',
		hint: 'Two-column layout',
		icon: '▥',
		keywords: ['cols', 'grid', 'layout', 'side by side'],
		run: (c) =>
			void base(c)
				.insertContent({
					type: 'columns',
					attrs: { count: 2 },
					content: [
						{ type: 'column', content: [{ type: 'paragraph' }] },
						{ type: 'column', content: [{ type: 'paragraph' }] }
					]
				})
				.run()
	},
	{
		id: 'columns-3',
		title: '3 columns',
		hint: 'Three-column layout',
		icon: '▤',
		keywords: ['cols', 'grid', 'layout'],
		run: (c) =>
			void base(c)
				.insertContent({
					type: 'columns',
					attrs: { count: 3 },
					content: [
						{ type: 'column', content: [{ type: 'paragraph' }] },
						{ type: 'column', content: [{ type: 'paragraph' }] },
						{ type: 'column', content: [{ type: 'paragraph' }] }
					]
				})
				.run()
	}
];

/**
 * Items whose title or keywords match every word of `query` (case/accent-insensitive); title matches come first.
 * An empty query lists everything in the default order.
 */
export function filterSlashItems(query: string, items: SlashItem[] = SLASH_ITEMS): SlashItem[] {
	const words = fold(query).split(/\s+/).filter(Boolean);
	if (words.length === 0) return items;
	const scored: [SlashItem, number][] = [];
	for (const item of items) {
		const title = fold(item.title);
		const hay = [title, ...item.keywords.map(fold)];
		let score = 0;
		let ok = true;
		for (const w of words) {
			if (title.startsWith(w) || title.split(' ').some((t) => t.startsWith(w))) score += 0;
			else if (hay.some((h) => h.startsWith(w))) score += 1;
			else if (hay.some((h) => h.includes(w))) score += 2;
			else {
				ok = false;
				break;
			}
		}
		if (ok) scored.push([item, score]);
	}
	return scored.sort((a, b) => a[1] - b[1]).map(([item]) => item);
}
