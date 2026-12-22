import { Extension, textInputRule } from '@tiptap/core';

/** What typing a sequence turns into. Backspace straight afterwards puts the typed characters back (Tiptap's undoable input rules). */
export const TYPOGRAPHY: readonly { typed: string; becomes: string; name: string }[] = [
	{ typed: '->', becomes: '→', name: 'arrow' },
	{ typed: '=>', becomes: '⇒', name: 'double arrow' },
	{ typed: '--', becomes: '—', name: 'em dash' },
	{ typed: '...', becomes: '…', name: 'ellipsis' }
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\\-]/g, '\\$&');

/**
 * Smart typography: `->` `=>` `--` `...` become `→` `⇒` `—` `…` as they are typed. Four rules instead of the
 * typography package (which also rewrites quotes, fractions and symbols that people do not always want in notes).
 * Nothing happens inside code blocks or inline code (Tiptap skips input rules there), and `---` on an empty line still
 * makes a divider: the horizontal-rule rule accepts "—-" for exactly this reason.
 */
export const SmartTypography = Extension.create({
	name: 'smartTypography',
	addInputRules() {
		return TYPOGRAPHY.map(({ typed, becomes }) => textInputRule({ find: new RegExp(`${escape(typed)}$`), replace: becomes }));
	}
});
