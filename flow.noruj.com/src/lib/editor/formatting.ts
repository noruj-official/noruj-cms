import { Extension, Mark, mergeAttributes } from '@tiptap/core';
import { HIGHLIGHT_COLORS, oneOf, TEXT_ALIGNS, TEXT_COLORS, type HighlightColor, type TextAlign, type TextColor } from './palette.js';

declare module '@tiptap/core' {
	interface Commands<ReturnType> {
		textColor: {
			setTextColor: (color: TextColor) => ReturnType;
			unsetTextColor: () => ReturnType;
		};
		highlight: {
			setHighlight: (color?: HighlightColor) => ReturnType;
			toggleHighlight: (color?: HighlightColor) => ReturnType;
			unsetHighlight: () => ReturnType;
		};
		textAlign: {
			setTextAlign: (align: TextAlign) => ReturnType;
		};
	}
}

/** Text colour. Stored as `{ type: 'textColor', attrs: { color: 'red' } }`; the colour itself lives in CSS. */
export const TextColorMark = Mark.create({
	name: 'textColor',
	addAttributes() {
		return {
			color: {
				default: null,
				parseHTML: (el) => oneOf(TEXT_COLORS, el.getAttribute('data-text-color')),
				renderHTML: (attrs) => {
					const color = oneOf(TEXT_COLORS, attrs.color);
					return color ? { 'data-text-color': color } : {};
				}
			}
		};
	},
	parseHTML() {
		return [{ tag: 'span[data-text-color]', getAttrs: (el) => (oneOf(TEXT_COLORS, (el as HTMLElement).getAttribute('data-text-color')) ? null : false) }];
	},
	renderHTML({ HTMLAttributes }) {
		return ['span', mergeAttributes(HTMLAttributes), 0];
	},
	addCommands() {
		return {
			setTextColor: (color) => ({ commands }) => (oneOf(TEXT_COLORS, color) ? commands.setMark(this.name, { color }) : false),
			unsetTextColor: () => ({ commands }) => commands.unsetMark(this.name)
		};
	}
});

/** Highlight. Stored as `{ type: 'highlight', attrs: { color: 'yellow' } }` (same palette idea as text colour). */
export const HighlightMark = Mark.create({
	name: 'highlight',
	addAttributes() {
		return {
			color: {
				default: 'yellow',
				parseHTML: (el) => oneOf(HIGHLIGHT_COLORS, el.getAttribute('data-highlight')) ?? 'yellow',
				renderHTML: (attrs) => ({ 'data-highlight': oneOf(HIGHLIGHT_COLORS, attrs.color) ?? 'yellow' })
			}
		};
	},
	parseHTML() {
		return [{ tag: 'mark' }];
	},
	renderHTML({ HTMLAttributes }) {
		return ['mark', mergeAttributes(HTMLAttributes), 0];
	},
	addCommands() {
		return {
			setHighlight: (color = 'yellow') => ({ commands }) => (oneOf(HIGHLIGHT_COLORS, color) ? commands.setMark(this.name, { color }) : false),
			toggleHighlight: (color = 'yellow') => ({ commands }) => (oneOf(HIGHLIGHT_COLORS, color) ? commands.toggleMark(this.name, { color }) : false),
			unsetHighlight: () => ({ commands }) => commands.unsetMark(this.name)
		};
	},
	addKeyboardShortcuts() {
		return { 'Mod-Shift-h': () => this.editor.commands.toggleHighlight() };
	}
});

const ALIGNABLE = ['paragraph', 'heading'];

/** Left/centre/right alignment of paragraphs and headings. "Left" is the default and is stored as no attribute at all. */
export const TextAlignment = Extension.create({
	name: 'textAlign',
	addGlobalAttributes() {
		return [
			{
				types: ALIGNABLE,
				attributes: {
					textAlign: {
						default: null,
						parseHTML: (el) => oneOf(TEXT_ALIGNS, el.getAttribute('data-text-align') ?? el.style.textAlign),
						renderHTML: (attrs) => {
							const align = oneOf(TEXT_ALIGNS, attrs.textAlign);
							return align && align !== 'left' ? { 'data-text-align': align } : {};
						}
					}
				}
			}
		];
	},
	addCommands() {
		return {
			setTextAlign:
				(align) =>
				({ commands }) => {
					const value = oneOf(TEXT_ALIGNS, align);
					if (!value) return false;
					return ALIGNABLE.map((type) => commands.updateAttributes(type, { textAlign: value === 'left' ? null : value })).some(Boolean);
				}
		};
	},
	addKeyboardShortcuts() {
		return {
			'Mod-Shift-l': () => this.editor.commands.setTextAlign('left'),
			'Mod-Shift-e': () => this.editor.commands.setTextAlign('center'),
			'Mod-Shift-r': () => this.editor.commands.setTextAlign('right')
		};
	}
});

/** The alignment of the block holding the cursor ('left' when none is set). */
export function currentAlign(editor: { getAttributes: (name: string) => Record<string, unknown> }): TextAlign {
	return oneOf(TEXT_ALIGNS, editor.getAttributes('paragraph').textAlign ?? editor.getAttributes('heading').textAlign) ?? 'left';
}
