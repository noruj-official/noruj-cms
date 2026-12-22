import { Extension, type Editor } from '@tiptap/core';
import { PluginKey } from '@tiptap/pm/state';
import Suggestion from '@tiptap/suggestion';
import { searchEmoji, type Emoji } from '../components/page/emoji-data.js';
import { notInCode } from './page-suggest-ext.js';
import { listRender, type ListItem } from './suggestion-list.svelte.js';

type EmojiItem = ListItem & { emoji: Emoji };

/** Shortcodes are at least two characters (":)" or "12:30" must not pop anything up) and are words, digits, "_", "+" or "-". */
const SHORTCODE = /^[\p{L}\p{N}_+-]{2,30}$/u;
export const MAX_EMOJI_RESULTS = 8;

/**
 * Emoji that match a shortcode: names/keywords containing every word (`smi` -> smile...), names that start with the
 * shortcode first. `_` stands for a space (`red_heart`).
 */
export function emojiMatches(query: string, limit = MAX_EMOJI_RESULTS): Emoji[] {
	const q = query.toLowerCase().replaceAll('_', ' ').trim();
	if (!SHORTCODE.test(query)) return [];
	const rank = (e: Emoji) => (e.name.startsWith(q) ? 0 : e.name.split(' ').some((w) => w.startsWith(q)) ? 1 : e.keywords.split(' ').some((w) => w.startsWith(q)) ? 2 : 3);
	return searchEmoji(q)
		.map((e, i) => [e, rank(e), i] as const)
		.sort((a, b) => a[1] - b[1] || a[2] - b[2])
		.slice(0, limit)
		.map(([e]) => e);
}

const toItem = (e: Emoji, i: number): EmojiItem => ({ id: `${i}-${e.char}`, title: e.name, lead: { type: 'emoji', char: e.char }, emoji: e });

/** `:smi` opens a list of emoji (arrows + Enter / Tab / click insert one, Esc closes). Only after a space or at the start of a line. */
export const EmojiSuggest = Extension.create({
	name: 'emojiSuggest',

	addProseMirrorPlugins() {
		const editor: Editor = this.editor;
		return [
			Suggestion<EmojiItem, EmojiItem>({
				editor,
				pluginKey: new PluginKey('emojiSuggest'),
				char: ':',
				allowSpaces: false,
				allowedPrefixes: [' '],
				startOfLine: false,
				placement: 'bottom-start',
				floatingUi: { strategy: 'fixed' },
				allow: notInCode,
				shouldShow: ({ query }) => emojiMatches(query).length > 0,
				items: ({ query }) => emojiMatches(query).map(toItem),
				command: ({ editor: ed, range, props }) => {
					ed.chain().focus().insertContentAt(range, { type: 'text', text: props.emoji.char }).run();
				},
				render: listRender<EmojiItem>(() => editor, { label: 'Emoji', testid: 'emoji', emptyText: () => 'No emoji found' })
			})
		];
	}
});
