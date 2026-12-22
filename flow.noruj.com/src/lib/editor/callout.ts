import { mergeAttributes, Node } from '@tiptap/core';
import { CALLOUT_ICONS, calloutIcon, DEFAULT_CALLOUT_ICON } from './palette.js';

declare module '@tiptap/core' {
	interface Commands<ReturnType> {
		callout: {
			/** Wraps the selected blocks in a callout. */
			setCallout: (attrs?: { icon?: string }) => ReturnType;
			unsetCallout: () => ReturnType;
		};
	}
}

/**
 * A highlighted box with an emoji and rich content: `{ type: 'callout', attrs: { icon: '💡' }, content: [block, ...] }`.
 * The icon button in the corner cycles through a short list of icons.
 */
export const Callout = Node.create({
	name: 'callout',
	group: 'block',
	content: 'block+',
	defining: true,

	addAttributes() {
		return {
			icon: {
				default: DEFAULT_CALLOUT_ICON,
				parseHTML: (el) => calloutIcon(el.getAttribute('data-icon')),
				renderHTML: (attrs) => ({ 'data-icon': calloutIcon(attrs.icon) })
			}
		};
	},

	parseHTML() {
		return [{ tag: 'div[data-type="callout"]' }];
	},

	renderHTML({ HTMLAttributes }) {
		return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'callout' }), 0];
	},

	addCommands() {
		return {
			setCallout:
				(attrs) =>
				({ commands }) =>
					commands.wrapIn(this.name, { icon: calloutIcon(attrs?.icon) }),
			unsetCallout:
				() =>
				({ commands }) =>
					commands.lift(this.name)
		};
	},

	addNodeView() {
		return ({ node: initial, editor, getPos }) => {
			let node = initial;
			const dom = document.createElement('div');
			dom.dataset.type = 'callout';
			dom.className = 'callout';

			const icon = document.createElement('button');
			icon.type = 'button';
			icon.className = 'callout-icon';
			icon.contentEditable = 'false';
			icon.title = 'Change icon';
			icon.setAttribute('aria-label', 'Change callout icon');
			icon.dataset.testid = 'callout-icon';
			const paint = () => (icon.textContent = calloutIcon(node.attrs.icon));
			paint();
			icon.addEventListener('mousedown', (e) => e.preventDefault()); // keep the caret where it is
			icon.addEventListener('click', () => {
				const pos = typeof getPos === 'function' ? getPos() : undefined;
				if (pos === undefined || !editor.isEditable) return;
				const i = CALLOUT_ICONS.indexOf(calloutIcon(node.attrs.icon) as (typeof CALLOUT_ICONS)[number]);
				const next = CALLOUT_ICONS[(i + 1) % CALLOUT_ICONS.length]!;
				editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, icon: next }));
			});

			const content = document.createElement('div');
			content.className = 'callout-content';
			dom.appendChild(icon);
			dom.appendChild(content);

			return {
				dom,
				contentDOM: content,
				update(updated) {
					if (updated.type !== node.type) return false;
					node = updated;
					paint();
					return true;
				},
				// Our own icon button is outside the editable content; PM must not treat it as user input.
				ignoreMutation: (m) => m.type !== 'selection' && !content.contains(m.target),
				stopEvent: (e) => icon.contains(e.target as HTMLElement)
			};
		};
	}
});
