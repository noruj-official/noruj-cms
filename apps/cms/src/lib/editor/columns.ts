import { Node } from '@tiptap/core';

export const Column = Node.create({
	name: 'column',
	content: 'block+',
	isolating: true,

	parseHTML() {
		return [{ tag: 'div[data-column]' }];
	},

	renderHTML() {
		return ['div', { 'data-column': '', class: 'flow-column' }, 0];
	}
});

export const Columns = Node.create({
	name: 'columns',
	group: 'block',
	content: 'column{2,3}',
	isolating: true,

	addAttributes() {
		return {
			count: {
				default: 2,
				parseHTML: (el) => {
					const n = Number(el.getAttribute('data-columns'));
					return n === 3 ? 3 : 2;
				},
				renderHTML: (attrs) => ({ 'data-columns': String(attrs.count === 3 ? 3 : 2) })
			}
		};
	},

	parseHTML() {
		return [{ tag: 'div[data-columns]' }];
	},

	renderHTML({ HTMLAttributes }) {
		return ['div', { ...HTMLAttributes, class: `flow-columns flow-columns-${HTMLAttributes['data-columns'] === '3' ? 3 : 2}` }, 0];
	}
});
