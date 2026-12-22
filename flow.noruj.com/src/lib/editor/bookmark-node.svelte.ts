import { Node } from '@tiptap/core';
import { mount, unmount } from 'svelte';
import BookmarkCard from './BookmarkCard.svelte';

export const Bookmark = Node.create({
	name: 'bookmark',
	group: 'block',
	atom: true,
	selectable: true,
	draggable: true,

	addAttributes() {
		return {
			url: { default: '' },
			title: { default: '' },
			description: { default: '' },
			siteName: { default: '' }
		};
	},

	parseHTML() {
		return [{ tag: 'div[data-bookmark]' }];
	},

	renderHTML({ HTMLAttributes }) {
		return ['div', { 'data-bookmark': '', 'data-url': HTMLAttributes.url ?? '' }];
	},

	addNodeView() {
		return ({ node, editor, getPos }) => {
			const dom = document.createElement('div');
			let currentAttrs = {
				url: String(node.attrs.url ?? ''),
				title: String(node.attrs.title ?? ''),
				description: String(node.attrs.description ?? ''),
				siteName: String(node.attrs.siteName ?? '')
			};
			const onupdate = (next: typeof currentAttrs) => {
				const pos = typeof getPos === 'function' ? getPos() : undefined;
				if (typeof pos === 'number' && !editor.isDestroyed) {
					editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, next));
				}
			};
			let app = mount(BookmarkCard, { target: dom, props: { ...currentAttrs, onupdate } });
			return {
				dom,
				update(updated) {
					if (updated.type.name !== 'bookmark') return false;
					const next = {
						url: String(updated.attrs.url ?? ''),
						title: String(updated.attrs.title ?? ''),
						description: String(updated.attrs.description ?? ''),
						siteName: String(updated.attrs.siteName ?? '')
					};
					if (next.url !== currentAttrs.url || next.title !== currentAttrs.title || next.description !== currentAttrs.description) {
						currentAttrs = next;
						void unmount(app);
						app = mount(BookmarkCard, { target: dom, props: { ...currentAttrs, onupdate } });
					}
					return true;
				},
				destroy() {
					void unmount(app);
				}
			};
		};
	}
});
