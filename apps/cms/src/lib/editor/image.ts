import Image from '@tiptap/extension-image';
import { IMAGE_ALIGNS, IMAGE_SIZES, oneOf, type ImageAlign, type ImageSize } from './palette.js';

declare module '@tiptap/core' {
	interface Commands<ReturnType> {
		imageLayout: {
			/** Changes the alignment and/or the width preset of the selected image (`null` resets to the default). */
			setImageLayout: (layout: { align?: ImageAlign | null; size?: ImageSize | null }) => ReturnType;
		};
	}
}

/**
 * Image with a layout: `attrs.align` ('left' | 'center' | 'right') and `attrs.size` ('small' | 'medium' | 'full').
 * Without them the image keeps its natural size, as in documents written before these existed.
 * (`size` rather than `width` because Image already owns `width`/`height` for the HTML attributes.)
 */
export const LayoutImage = Image.extend({
	addAttributes() {
		return {
			...this.parent?.(),
			align: {
				default: null,
				parseHTML: (el) => oneOf(IMAGE_ALIGNS, el.getAttribute('data-align')),
				renderHTML: (attrs) => {
					const align = oneOf(IMAGE_ALIGNS, attrs.align);
					return align ? { 'data-align': align } : {};
				}
			},
			size: {
				default: null,
				parseHTML: (el) => oneOf(IMAGE_SIZES, el.getAttribute('data-size')),
				renderHTML: (attrs) => {
					const size = oneOf(IMAGE_SIZES, attrs.size);
					return size ? { 'data-size': size } : {};
				}
			}
		};
	},

	addCommands() {
		return {
			...this.parent?.(),
			setImageLayout:
				(layout) =>
				({ commands }) => {
					const attrs: Record<string, unknown> = {};
					if ('align' in layout) attrs.align = layout.align === null ? null : oneOf(IMAGE_ALIGNS, layout.align);
					if ('size' in layout) attrs.size = layout.size === null ? null : oneOf(IMAGE_SIZES, layout.size);
					return commands.updateAttributes(this.name, attrs);
				}
		};
	}
});
