import { Extension } from '@tiptap/core';
import { Fragment } from '@tiptap/pm/model';
import { NodeSelection, Selection, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';

/**
 * Builds the transaction that moves the top-level block(s) holding the selection one place up (-1) or down (+1),
 * or `null` at the edges. The selection travels with the text. Exported for tests.
 */
export function moveBlockTransaction(state: EditorState, dir: -1 | 1): Transaction | null {
	const { doc, selection } = state;
	const { $from, $to } = selection;
	let start: number;
	let end: number;
	if (selection instanceof NodeSelection && $from.depth === 0) {
		// A selected top-level node (an image, a divider) is itself the block.
		start = selection.from;
		end = selection.to;
	} else if ($from.depth < 1 || $to.depth < 1) {
		return null; // a gap cursor between blocks
	} else {
		start = $from.before(1);
		end = $to.after(1);
	}
	const group = doc.slice(start, end).content;

	let from: number;
	let to: number;
	let content: Fragment;
	let shift: number;
	if (dir === -1) {
		const prev = doc.resolve(start).nodeBefore;
		if (!prev) return null;
		from = start - prev.nodeSize;
		to = end;
		content = group.append(Fragment.from(prev));
		shift = -prev.nodeSize;
	} else {
		const next = doc.resolve(end).nodeAfter;
		if (!next) return null;
		from = start;
		to = end + next.nodeSize;
		content = Fragment.from(next).append(group);
		shift = next.nodeSize;
	}

	const tr = state.tr.replaceWith(from, to, content);
	const moved =
		selection instanceof NodeSelection
			? NodeSelection.create(tr.doc, selection.from + shift)
			: selection instanceof TextSelection
				? TextSelection.create(tr.doc, selection.anchor + shift, selection.head + shift)
				: Selection.near(tr.doc.resolve(Math.min(selection.from + shift, tr.doc.content.size)));
	return tr.setSelection(moved).scrollIntoView();
}

/** Alt+Shift+Up / Alt+Shift+Down move the current top-level block (paragraph, list, table, image, ...) up or down. */
export const MoveBlock = Extension.create({
	name: 'moveBlock',
	addKeyboardShortcuts() {
		const move = (dir: -1 | 1) => () => {
			const tr = moveBlockTransaction(this.editor.state, dir);
			if (!tr) return true; // at the edge: swallow the key rather than letting the browser act on it
			this.editor.view.dispatch(tr);
			return true;
		};
		return { 'Alt-Shift-ArrowUp': move(-1), 'Alt-Shift-ArrowDown': move(1) };
	}
});
