import { mergeAttributes, Node, type NodeViewRenderer } from '@tiptap/core';
import { NodeSelection, Selection, TextSelection } from '@tiptap/pm/state';
import { mount, unmount, type Component } from 'svelte';
import { workspace } from '#lib/workspace.svelte.js'; // through the #lib alias (a relative path would load a second copy of the store)
import { validPageId } from './page-links.js';
import PageMentionChip from './PageMentionChip.svelte';
import { UNTITLED } from './page-suggest.js';
import SubPageCard from './SubPageCard.svelte';

// The two ways a document points at another page. Both store `attrs.id` and nothing else: the title and icon are read
// from the live sidebar list every time they are drawn (see PageMentionChip / SubPageCard), so a renamed or trashed
// page is correct everywhere without touching the documents that link to it.

declare module '@tiptap/core' {
	interface Commands<ReturnType> {
		pageLinks: {
			/** Inserts an inline mention of a page at the selection. */
			insertPageMention: (id: string) => ReturnType;
			/** Inserts a sub-page card for a page at the selection, or at `pos` when given. */
			insertSubPage: (id: string, pos?: number) => ReturnType;
		};
	}
}

let counter = 0;

const idAttribute = (dataType: string) => ({
	id: {
		default: null as string | null,
		// Only a well-formed uuid is ever accepted from pasted HTML or stored JSON; anything else becomes "no id".
		parseHTML: (el: HTMLElement) => validPageId(el.getAttribute('data-id')),
		renderHTML: (attrs: Record<string, unknown>) => {
			const id = validPageId(attrs.id);
			return id ? { 'data-id': id, 'data-type': dataType } : { 'data-type': dataType };
		}
	}
});

const titleOf = (id: unknown): string => {
	const p = typeof id === 'string' ? workspace.byId(id) : undefined;
	return p ? p.title || UNTITLED : 'Page';
};

/** A Svelte component drawn as a ProseMirror node view. The component reads the live store; `id` is its only prop. */
function nodeView(Comp: Component<{ id: string; uid: string }>, wrapper: 'span' | 'div', className: string): NodeViewRenderer {
	return ({ node: initial }) => {
		let node = initial;
		const dom = document.createElement(wrapper);
		dom.className = className;
		dom.contentEditable = 'false';
		const props = $state({ id: validPageId(node.attrs.id) ?? '', uid: `page-link-${++counter}` });
		const sync = () => {
			dom.dataset.id = props.id;
		};
		sync();
		const component = mount(Comp, { target: dom, props });
		return {
			dom,
			update(updated) {
				if (updated.type !== node.type) return false;
				node = updated;
				props.id = validPageId(node.attrs.id) ?? '';
				sync();
				return true;
			},
			// The link inside handles its own clicks and keys (navigation, Enter on a focused link); the editor must not
			// treat them as input, selection changes or drags.
			stopEvent: (event) => dom.contains(event.target as HTMLElement),
			ignoreMutation: () => true,
			destroy: () => void unmount(component)
		};
	};
}

/** `@Page`: an inline chip. Atom (the caret moves over it as one character), typed with `@` or `[[`. */
export const PageMention = Node.create({
	name: 'pageMention',
	group: 'inline',
	inline: true,
	atom: true,
	selectable: true,
	draggable: false,

	addAttributes() {
		return idAttribute('pageMention');
	},

	parseHTML() {
		return [{ tag: 'span[data-type="pageMention"]', getAttrs: (el) => (validPageId((el as HTMLElement).getAttribute('data-id')) ? null : false) }];
	},

	// Clipboard / getHTML(): the live title is only readable text for other apps; pasting inside Flow reads `data-id`.
	renderHTML({ node, HTMLAttributes }) {
		return ['span', mergeAttributes(HTMLAttributes, { 'data-type': 'pageMention' }), `@${titleOf(node.attrs.id)}`];
	},

	renderText({ node }) {
		return `@${titleOf(node.attrs.id)}`;
	},

	addCommands() {
		return {
			insertPageMention:
				(id) =>
				({ commands }) =>
					!!validPageId(id) && commands.insertContent([{ type: this.name, attrs: { id } }, { type: 'text', text: ' ' }])
		};
	},

	addNodeView() {
		return nodeView(PageMentionChip, 'span', 'page-mention-host');
	}
});

/** A card for a page that lives inside this one. Atom block. Removing it never deletes the page. */
export const SubPage = Node.create({
	name: 'subPage',
	group: 'block',
	atom: true,
	selectable: true,
	draggable: false,

	addAttributes() {
		return idAttribute('subPage');
	},

	parseHTML() {
		return [{ tag: 'div[data-type="subPage"]', getAttrs: (el) => (validPageId((el as HTMLElement).getAttribute('data-id')) ? null : false) }];
	},

	renderHTML({ node, HTMLAttributes }) {
		return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'subPage' }), titleOf(node.attrs.id)];
	},

	renderText({ node }) {
		return titleOf(node.attrs.id);
	},

	addCommands() {
		return {
			insertSubPage:
				(id, pos) =>
				({ chain }) =>
					!!validPageId(id) &&
					chain()
						.command(({ tr }) => {
							if (pos !== undefined) tr.setSelection(Selection.near(tr.doc.resolve(Math.max(0, Math.min(pos, tr.doc.content.size)))));
							return true;
						})
						.insertContent({ type: this.name, attrs: { id } })
						// Like the divider: the caret lands on a line after the card (one is added when the card is last).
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
		return nodeView(SubPageCard, 'div', 'sub-page-host');
	}
});
