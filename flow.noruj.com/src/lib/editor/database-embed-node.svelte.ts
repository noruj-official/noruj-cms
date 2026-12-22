import { mergeAttributes, Node, type NodeViewRenderer } from '@tiptap/core';
import { NodeSelection, Selection, TextSelection } from '@tiptap/pm/state';
import { mount, unmount } from 'svelte';
import EmbedHost from '#lib/components/database/embed/EmbedHost.svelte';
import { databasePlaceholder, DATABASE_VIEW, validViewId } from './database-embed.js';
import { validPageId } from './page-links.js';

// The block node `databaseView`: a database shown inside a document. It stores `attrs.id` (the database page) and the optional
// `attrs.view` and nothing else (see database-embed.ts). The node view mounts EmbedHost, a tiny component that fetches the real
// database UI as a separate chunk on first use, so the editor chunk does not carry it.

declare module '@tiptap/core' {
	interface Commands<ReturnType> {
		databaseEmbed: {
			/** Inserts an embedded database at the selection, or at `pos` when given; the caret lands on a line after it. */
			insertDatabaseView: (id: string, pos?: number) => ReturnType;
		};
	}
}

let counter = 0;

const HOST_CLASS =
	'db-embed-host my-3 rounded-lg [&.ProseMirror-selectednode]:outline-2 [&.ProseMirror-selectednode]:outline-offset-2 [&.ProseMirror-selectednode]:outline-blue-600 dark:[&.ProseMirror-selectednode]:outline-blue-400';
const DRAG_THROUGH = new Set(['dragenter', 'dragover', 'dragleave', 'drop']);
const DRAG_SOURCE = new Set(['dragstart', 'drag', 'dragend']);

function embedView(): NodeViewRenderer {
	return ({ node: initial, editor, getPos }) => {
		let node = initial;
		let alive = true;
		const dom = document.createElement('div');
		dom.className = HOST_CLASS;
		dom.contentEditable = 'false';
		const id = () => validPageId(node.attrs.id) ?? '';
		const range = () => {
			const pos = getPos();
			return pos === undefined ? null : { from: pos, to: pos + node.nodeSize };
		};

		const props = $state({
			id: id(),
			view: validViewId(node.attrs.view),
			editable: editor.options.editable !== false,
			uid: `db-embed-${++counter}`,
			onremove: () => {
				const r = range();
				if (r) editor.chain().focus().deleteRange(r).run();
			},
			onviewchange: (viewId: string) => {
				const r = range();
				// Only a page that can be edited remembers the tab; a locked page just shows it. Not an undo step of its own.
				if (!r || !editor.isEditable || validViewId(viewId) === null || node.attrs.view === viewId) return;
				editor.view.dispatch(editor.state.tr.setNodeMarkup(r.from, undefined, { ...node.attrs, view: viewId }).setMeta('addToHistory', false));
			},
			onselect: () => {
				const r = range();
				if (r) editor.chain().focus().setNodeSelection(r.from).run();
			}
		});
		dom.dataset.databaseId = props.id;
		// Only the dragging handle (a drag from anywhere else would also start a native drag over the inputs inside).
		const refuseDrag = (e: DragEvent) => {
			if (!(e.target instanceof Element) || !e.target.closest('[data-drag-handle]')) e.preventDefault();
		};
		dom.addEventListener('dragstart', refuseDrag);
		const component = mount(EmbedHost, { target: dom, props });

		// The page switches the editor between editable and read-only (a locked page) without any document change.
		// The view is not ready while the node view is created: attach one tick later.
		let observer: MutationObserver | null = null;
		queueMicrotask(() => {
			if (!alive) return;
			const sync = () => void (props.editable = editor.isEditable);
			sync();
			observer = new MutationObserver(sync);
			observer.observe(editor.view.dom, { attributes: true, attributeFilter: ['contenteditable'] });
		});

		return {
			dom,
			update(updated) {
				if (updated.type !== node.type) return false;
				node = updated;
				props.id = id();
				props.view = validViewId(node.attrs.view);
				dom.dataset.databaseId = props.id;
				return true;
			},
			// Clicks, keys and typing inside the embed belong to it, not to the editor; only dragging by the handle (and
			// dropping onto the embed) is the editor's.
			stopEvent: (event) => {
				const target = event.target;
				if (!(target instanceof Element) || !dom.contains(target)) return false;
				if (DRAG_THROUGH.has(event.type)) return false;
				if (DRAG_SOURCE.has(event.type)) return !target.closest('[data-drag-handle]');
				return true;
			},
			ignoreMutation: () => true,
			destroy: () => {
				alive = false;
				observer?.disconnect();
				dom.removeEventListener('dragstart', refuseDrag);
				void unmount(component);
			}
		};
	};
}

/** A database inside the document. Atom block: the caret skips over it, Delete / Backspace remove it (never the database). */
export const DatabaseView = Node.create({
	name: DATABASE_VIEW,
	group: 'block',
	atom: true,
	selectable: true,
	draggable: true,

	addAttributes() {
		return {
			id: {
				default: null as string | null,
				// Only a well-formed uuid is ever accepted from pasted HTML or stored JSON; anything else becomes "no id".
				parseHTML: (el: HTMLElement) => validPageId(el.getAttribute('data-id')),
				renderHTML: (attrs: Record<string, unknown>) => {
					const id = validPageId(attrs.id);
					return id ? { 'data-id': id, 'data-type': DATABASE_VIEW } : { 'data-type': DATABASE_VIEW };
				}
			},
			view: {
				default: null as string | null,
				parseHTML: (el: HTMLElement) => validViewId(el.getAttribute('data-view')),
				renderHTML: (attrs: Record<string, unknown>) => {
					const view = validViewId(attrs.view);
					return view ? { 'data-view': view } : {};
				}
			}
		};
	},

	parseHTML() {
		return [{ tag: `div[data-type="${DATABASE_VIEW}"]`, getAttrs: (el) => (validPageId((el as HTMLElement).getAttribute('data-id')) ? null : false) }];
	},

	// Clipboard / getHTML(): readable text for other apps; pasting inside Flow reads `data-id` (and the id is checked again).
	renderHTML({ node, HTMLAttributes }) {
		return ['div', mergeAttributes(HTMLAttributes, { 'data-type': DATABASE_VIEW }), databasePlaceholder(node.attrs.id) || 'Database'];
	},

	renderText({ node }) {
		return databasePlaceholder(node.attrs.id) || 'Database';
	},

	addCommands() {
		return {
			insertDatabaseView:
				(id, pos) =>
				({ chain }) =>
					!!validPageId(id) &&
					chain()
						.command(({ tr }) => {
							if (pos !== undefined) tr.setSelection(Selection.near(tr.doc.resolve(Math.max(0, Math.min(pos, tr.doc.content.size)))));
							return true;
						})
						.insertContent({ type: this.name, attrs: { id } })
						// Like the divider and the sub-page card: the caret lands on a line after it (one is added when it is last).
						.command(({ tr, dispatch }) => {
							if (!dispatch) return true;
							const here = tr.selection.$to;
							const after = here.nodeAfter;
							if (after) {
								tr.setSelection(after.isTextblock ? TextSelection.create(tr.doc, here.pos + 1) : after.isBlock ? NodeSelection.create(tr.doc, here.pos) : TextSelection.create(tr.doc, here.pos));
							} else {
								const filler = here.parent.type.contentMatch.defaultType?.create();
								if (filler) {
									tr.insert(here.end(), filler);
									tr.setSelection(TextSelection.create(tr.doc, here.end() + 1));
								}
							}
							tr.scrollIntoView();
							return true;
						})
						.run()
		};
	},

	addNodeView() {
		return embedView();
	}
});
