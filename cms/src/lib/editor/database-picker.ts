import type { Editor } from '@tiptap/core';
import { mount, unmount } from 'svelte';
import DatabasePicker from './DatabasePicker.svelte';

const WIDTH = 288; // w-72
const HEIGHT = 340; // search box + a list of at most max-h-72

let open: (() => void) | null = null;

/**
 * Opens the "which database?" list under the caret of `editor` (at document position `at`). `onpick` gets the chosen
 * database's id; the list closes itself afterwards. Opening it again replaces the previous one.
 */
export function openDatabasePicker(editor: Editor, at: number, onpick: (id: string) => void): void {
	open?.();
	const size = editor.state.doc.content.size;
	const caret = editor.view.coordsAtPos(Math.max(0, Math.min(at, size)));
	const x = Math.max(8, Math.min(caret.left, window.innerWidth - WIDTH - 8));
	const below = caret.bottom + 6;
	const y = below + HEIGHT > window.innerHeight ? Math.max(8, caret.top - HEIGHT - 6) : below;

	const host = document.createElement('div');
	host.className = 'db-picker-host';
	document.body.appendChild(host);
	let closed = false;
	const close = (refocus: boolean) => {
		if (closed) return;
		closed = true;
		open = null;
		void unmount(component);
		host.remove();
		if (refocus && !editor.isDestroyed) editor.commands.focus();
	};
	const component = mount(DatabasePicker, {
		target: host,
		props: {
			x,
			y,
			onpick: (id: string) => {
				close(false);
				onpick(id);
			},
			onclose: close
		}
	});
	open = () => close(false);
}
