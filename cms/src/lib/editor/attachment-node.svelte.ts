import { Node } from '@tiptap/core';
import { mount, unmount } from 'svelte';
import AttachmentCard from './AttachmentCard.svelte';

export const Attachment = Node.create({
	name: 'attachment',
	group: 'block',
	atom: true,
	selectable: true,
	draggable: true,

	addAttributes() {
		return {
			key: { default: '' },
			filename: { default: 'file' },
			size: { default: 0 },
			contentType: { default: 'application/octet-stream' }
		};
	},

	parseHTML() {
		return [{ tag: 'div[data-attachment]' }];
	},

	renderHTML({ HTMLAttributes }) {
		return ['div', { 'data-attachment': '', 'data-key': HTMLAttributes.key ?? '' }];
	},

	addNodeView() {
		return ({ node }) => {
			const dom = document.createElement('div');
			const app = mount(AttachmentCard, {
				target: dom,
				props: {
					key: String(node.attrs.key ?? ''),
					filename: String(node.attrs.filename ?? 'file'),
					size: Number(node.attrs.size ?? 0)
				}
			});
			return {
				dom,
				update(updated) {
					return updated.type.name === 'attachment';
				},
				destroy() {
					void unmount(app);
				}
			};
		};
	}
});
