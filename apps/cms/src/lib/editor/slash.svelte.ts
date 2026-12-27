import { Extension } from '@tiptap/core';
import { PluginKey } from '@tiptap/pm/state';
import Suggestion from '@tiptap/suggestion';
import { mount, unmount } from 'svelte';
import SlashMenu from './SlashMenu.svelte';
import { filterSlashItems, type SlashItem } from './slash-items.js';

export interface SlashOptions {
	/** Called by the Image command to open the file picker. */
	pickImage: () => void;
	/** Called by the File attachment command to open the file picker. */
	pickFile: () => void;
	/** Called by the Page command: create a page inside the current one and put a card for it at the caret. */
	createSubPage: () => void;
	/** Called by "Database (new)": create a database inside the current page and put it in the document at the caret. */
	createDatabase: () => void;
	/** Called by "Database (linked)": pick one of the user's databases and put it in the document at the caret. */
	pickDatabase: () => void;
}

let counter = 0;

/**
 * The "/" command menu. Typing "/" at the start of a paragraph or after a space opens a filterable list of blocks
 * (arrow keys, Enter, Esc, mouse). The list is a Svelte component mounted into a floating element that Tiptap's
 * suggestion plugin positions next to the caret; the editor itself keeps keyboard focus and points at the highlighted
 * row with `aria-activedescendant`.
 */
export const SlashCommand = Extension.create<SlashOptions>({
	name: 'slashCommand',

	addOptions() {
		return { pickImage: () => {}, pickFile: () => {}, createSubPage: () => {}, createDatabase: () => {}, pickDatabase: () => {} };
	},

	addProseMirrorPlugins() {
		const options = this.options;
		return [
			Suggestion<SlashItem, SlashItem>({
				editor: this.editor,
				pluginKey: new PluginKey('slashCommand'),
				char: '/',
				allowedPrefixes: [' '],
				startOfLine: false,
				allowSpaces: false,
				placement: 'bottom-start',
				floatingUi: { strategy: 'fixed' },
				// Only inside plain paragraphs: never in code, headings, a toggle's summary or an inline-code run.
				allow: ({ state, range }) => {
					const at = state.doc.resolve(range.from);
					return at.parent.type.name === 'paragraph' && !at.marks().some((m) => m.type.name === 'code');
				},
				items: ({ query }) => filterSlashItems(query),
				command: ({ editor, range, props }) =>
					props.run({
						editor,
						range,
						pickImage: options.pickImage,
						pickFile: options.pickFile,
						createSubPage: options.createSubPage,
						createDatabase: options.createDatabase,
						pickDatabase: options.pickDatabase
					}),
				render: () => {
					const listId = `slash-menu-${++counter}`;
					const view = $state({ items: [] as SlashItem[], selected: 0, query: '', listId, onpick: (_i: number) => {}, onhover: (_i: number) => {} });
					let host: HTMLElement | null = null;
					let component: ReturnType<typeof mount> | null = null;
					let release: (() => void) | null = null;
					let run: ((item: SlashItem) => void) | null = null;
					const dom = () => this.editor.view.dom; // the view does not exist yet while plugins are created

					const sync = () => {
						const item = view.items[view.selected];
						if (item) dom().setAttribute('aria-activedescendant', `${listId}-${item.id}`);
						else dom().removeAttribute('aria-activedescendant');
					};
					const choose = (i: number) => {
						const item = view.items[i];
						if (item) run?.(item);
					};
					const set = (props: { items: SlashItem[]; query: string; command: (item: SlashItem) => void }) => {
						view.items = props.items;
						view.query = props.query;
						view.selected = Math.min(view.selected, Math.max(0, props.items.length - 1));
						run = props.command;
						sync();
					};

					return {
						onStart: (props) => {
							view.onpick = choose;
							view.onhover = (i) => {
								view.selected = i;
								sync();
							};
							view.selected = 0;
							host = document.createElement('div');
							host.className = 'slash-host';
							host.style.zIndex = '60';
							component = mount(SlashMenu, { target: host, props: view });
							release = props.mount(host);
							dom().setAttribute('aria-controls', listId);
							dom().setAttribute('aria-haspopup', 'listbox');
							dom().setAttribute('aria-autocomplete', 'list');
							set(props);
						},
						onUpdate: (props) => {
							// The filter text changed: start from the best match again.
							if (props.query !== view.query) view.selected = 0;
							set(props);
						},
						onKeyDown: ({ event }) => {
							if (event.isComposing) return false;
							const count = view.items.length;
							if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
								if (count === 0) return false;
								view.selected = (view.selected + (event.key === 'ArrowDown' ? 1 : -1) + count) % count;
								sync();
								return true;
							}
							if ((event.key === 'Enter' || event.key === 'Tab') && count > 0) {
								choose(view.selected);
								return true;
							}
							return false; // Escape is handled by the suggestion plugin itself
						},
						onExit: () => {
							release?.();
							release = null;
							if (component) void unmount(component);
							component = null;
							host?.remove();
							host = null;
							for (const a of ['aria-controls', 'aria-haspopup', 'aria-autocomplete', 'aria-activedescendant']) dom().removeAttribute(a);
						}
					};
				}
			})
		];
	}
});
