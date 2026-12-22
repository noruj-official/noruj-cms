import type { Editor } from '@tiptap/core';
import type { SuggestionOptions } from '@tiptap/suggestion';
import { mount, unmount } from 'svelte';
import SuggestionList from './SuggestionList.svelte';

/** One row of a suggestion list. `lead` is the glyph in the square: a page icon or an emoji. */
export type ListItem = {
	id: string;
	title: string;
	hint?: string;
	lead: { type: 'page'; icon: string | null; kind: 'doc' | 'database' } | { type: 'emoji'; char: string };
};

export interface ListConfig {
	/** Accessible name of the listbox and the prefix of its test ids (`<testid>-menu`, `<testid>-item`, `<testid>-empty`). */
	label: string;
	testid: string;
	emptyText: (query: string) => string;
}

let counter = 0;

/**
 * The `render` option of a Tiptap Suggestion that draws `SuggestionList` under the caret: the same behaviour as the "/"
 * menu (ArrowUp/Down move, Enter or Tab pick, Esc closes, a click picks, the editor keeps focus and points at the
 * highlighted row with aria-activedescendant). `T` is the item type handed to the `command` of the suggestion.
 */
export function listRender<T extends ListItem>(getEditor: () => Editor, config: ListConfig): NonNullable<SuggestionOptions<T, T>['render']> {
	return () => {
		const listId = `${config.testid}-menu-${++counter}`;
		const view = $state({
			items: [] as ListItem[],
			selected: 0,
			query: '',
			listId,
			label: config.label,
			testid: config.testid,
			emptyText: config.emptyText,
			onpick: (_i: number) => {},
			onhover: (_i: number) => {}
		});
		let host: HTMLElement | null = null;
		let component: ReturnType<typeof mount> | null = null;
		let release: (() => void) | null = null;
		let run: ((item: T) => void) | null = null;
		let items: T[] = [];
		const dom = () => getEditor().view.dom;

		const sync = () => {
			if (view.items[view.selected]) dom().setAttribute('aria-activedescendant', `${listId}-${view.selected}`);
			else dom().removeAttribute('aria-activedescendant');
		};
		const choose = (i: number) => {
			const item = items[i];
			if (item) run?.(item);
		};
		const set = (props: { items: T[]; query: string; command: (item: T) => void }) => {
			items = props.items;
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
				host.className = 'suggestion-host';
				host.style.zIndex = '60';
				component = mount(SuggestionList, { target: host, props: view });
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
	};
}
