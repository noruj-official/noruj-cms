import { Extension } from '@tiptap/core';
import { NodeSelection, Selection } from '@tiptap/pm/state';

export type TitleField = HTMLInputElement | HTMLTextAreaElement;

/** The page title (an input or a textarea; it lives in the page header, outside the editor). */
export const titleField = (): TitleField | null => document.querySelector<TitleField>('input[data-testid="title"], textarea[data-testid="title"]');

/**
 * ArrowDown in the title: true when the caret is on the title's last line, i.e. when ArrowDown has nowhere left to go
 * inside the title (a title that wraps over several lines keeps its own up/down movement until its last line).
 */
export function onLastTitleLine(el: TitleField): boolean {
	if (el.selectionStart === el.selectionEnd && el.selectionEnd === el.value.length) return true;
	if (!(el instanceof HTMLTextAreaElement)) return true; // a single-line input
	const lineHeight = parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.3;
	return el.scrollHeight <= lineHeight * 1.5; // one line tall: nothing below the caret
}

/** Puts the caret at the end of the title. Returns false when there is no title to go to (nothing is swallowed then). */
export function focusTitle(): boolean {
	const input = titleField();
	if (!input || input.readOnly || input.disabled) return false;
	input.focus();
	const end = input.value.length;
	input.setSelectionRange(end, end);
	return true;
}

/**
 * Keyboard hand-off from the first line of the page body up to the title:
 *  - ArrowUp on the first visual line of the first text block,
 *  - Backspace at the very start of the first block: a paragraph hands off, a heading turns into a paragraph first (a
 *    list item or a quote keeps the usual meaning of lifting out).
 * The other direction (Enter / ArrowDown in the title) is wired where the title is: see `Editor.svelte`/`PageView.svelte`.
 *
 * Low priority on purpose: the suggestion popups (`/`, `@`, `:`) and the list/table keymaps see the key first, so
 * ArrowUp still moves through an open menu.
 */
export const TitleHandoff = Extension.create({
	name: 'titleHandoff',
	priority: 10,

	addKeyboardShortcuts() {
		return {
			ArrowUp: () => {
				const { state, view } = this.editor;
				const { selection, doc } = state;
				if (selection instanceof NodeSelection) return selection.from === 0 && focusTitle();
				if (!selection.empty) return false;
				const first = Selection.atStart(doc);
				if (selection.$from.parent !== first.$from.parent || !view.endOfTextblock('up')) return false;
				return focusTitle();
			},
			Backspace: () => {
				const { selection } = this.editor.state;
				if (!selection.empty) return false;
				const { $from } = selection;
				if ($from.depth !== 1 || $from.parentOffset !== 0 || $from.index(0) !== 0) return false;
				// A heading first turns back into a paragraph (what Backspace means at the start of a block); the next press leaves.
				if ($from.parent.type.name === 'heading') return this.editor.commands.setNode('paragraph');
				return $from.parent.type.name === 'paragraph' && focusTitle();
			}
		};
	}
});
