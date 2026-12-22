import { Extension, type Editor } from '@tiptap/core';
import { PluginKey, type EditorState } from '@tiptap/pm/state';
import Suggestion from '@tiptap/suggestion';
import { workspace } from '#lib/workspace.svelte.js'; // always through the #lib alias: another specifier would be a second, empty copy of the store
import { suggestPages, UNTITLED, type SuggestablePage } from './page-suggest.js';
import { listRender, type ListItem } from './suggestion-list.svelte.js';

export interface PageSuggestOptions {
	/** The id of the page being edited: it is never offered (a page linking to itself helps nobody). */
	getPageId: () => string | null;
}

type PageItem = ListItem & { page: SuggestablePage };

const MAX_QUERY = 60;

/** The sidebar list is fetched after the app opens; a very early "@" waits for it (briefly) instead of answering "no pages". */
async function pagesReady(): Promise<void> {
	for (let i = 0; i < 50 && !workspace.loaded; i++) await new Promise((resolve) => setTimeout(resolve, 100));
}

/** Not inside code blocks or inline code, where "@" and "[[" are just characters. */
export function notInCode({ state, range }: { state: EditorState; range: { from: number } }): boolean {
	const at = state.doc.resolve(range.from);
	return !at.parent.type.spec.code && !at.marks().some((m) => m.type.spec.code);
}

function toItem(p: SuggestablePage): PageItem {
	const parent = p.parent_id ? workspace.byId(p.parent_id) : undefined;
	const hint = [p.kind === 'database' ? 'Database' : null, parent ? `in ${parent.title || UNTITLED}` : null].filter(Boolean).join(' · ');
	return { id: p.id, title: p.title || UNTITLED, hint: hint || undefined, lead: { type: 'page', icon: p.icon, kind: p.kind }, page: p };
}

/**
 * Links to other pages. Typing `@` (after a space or at the start of a line) or `[[` opens a list of your pages: the five
 * most recently edited, narrowing to title matches as you type (spaces allowed). Enter / Tab / click puts a page mention
 * (see page-link-nodes.svelte.ts) in place of what was typed; Esc closes the list and keeps the text.
 */
export const PageSuggest = Extension.create<PageSuggestOptions>({
	name: 'pageSuggest',

	addOptions() {
		return { getPageId: () => null };
	},

	addProseMirrorPlugins() {
		const editor: Editor = this.editor;
		const { getPageId } = this.options;
		const find = (query: string) => suggestPages(workspace.pages, query, getPageId());
		const make = (char: string, key: string, allowedPrefixes: string[] | null) =>
			Suggestion<PageItem, PageItem>({
				editor,
				pluginKey: new PluginKey(key),
				char,
				allowSpaces: true,
				allowedPrefixes,
				startOfLine: false,
				placement: 'bottom-start',
				floatingUi: { strategy: 'fixed' },
				allow: notInCode,
				// A sentence that merely contains "@" must not keep a popup open: with a space in the query the list only
				// stays while some page still matches, and it never opens on "@ " (a space right after the trigger).
				shouldShow: ({ query }) => query.length <= MAX_QUERY && !/^\s/.test(query) && (!/\s/.test(query.trim()) || find(query).length > 0),
				items: async ({ query }) => {
					if (!workspace.loaded) await pagesReady();
					return find(query).map(toItem);
				},
				command: ({ editor: ed, range, props }) => {
					// Typing "@" + Enter right before an existing space must not leave two spaces.
					const next = ed.state.doc.textBetween(range.to, Math.min(range.to + 1, ed.state.doc.content.size), '\n', '\n');
					if (next === ' ') range.to += 1;
					ed.chain()
						.focus()
						.insertContentAt(range, [{ type: 'pageMention', attrs: { id: props.id } }, { type: 'text', text: ' ' }])
						.run();
				},
				render: listRender<PageItem>(() => editor, {
					label: 'Link to a page',
					testid: 'mention',
					emptyText: (q) => (!workspace.loaded ? 'Loading your pages…' : q.trim() ? `No page matches "${q.trim()}"` : 'You have no other pages yet')
				})
			});
		return [make('@', 'pageSuggestAt', [' ']), make('[[', 'pageSuggestBrackets', null)];
	}
});
