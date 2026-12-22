// Keyboard shortcuts of the app shell: what they are (for the Shortcuts dialog) and how a key press is recognised.
// Pure functions, so the rules are unit-tested; the layout wires the result to actions.
//
// Browsers reserve Ctrl+N (new window), Ctrl+T, Ctrl+W and Ctrl+P (print) and do not let a page override them, which is
// why "new page" is Alt+N. Chorded shortcuts work everywhere, also while typing (nobody types Alt+N); the bare "?" key
// does not, so it stays a character in text fields and the editor.

export type AppAction = 'new-page' | 'new-database' | 'toggle-sidebar' | 'rename' | 'shortcuts';

/** A key in a combination: `Mod` is Ctrl (⌘ on a Mac); the others are literal keys. */
export type Key = 'Mod' | 'Alt' | 'Shift' | 'Ctrl' | (string & {});

export type Shortcut = { id: string; label: string; keys: Key[]; /** Another way to press it. */ alt?: Key[] };
export type ShortcutGroup = { id: string; title: string; shortcuts: Shortcut[] };

export const APP_SHORTCUTS: ShortcutGroup[] = [
	{
		id: 'app',
		title: 'Anywhere in the app',
		shortcuts: [
			{ id: 'search', label: 'Search pages and rows', keys: ['Mod', 'K'] },
			{ id: 'new-page', label: 'New page', keys: ['Alt', 'N'] },
			{ id: 'new-database', label: 'New database', keys: ['Alt', 'Shift', 'N'] },
			{ id: 'toggle-sidebar', label: 'Show or hide the sidebar', keys: ['Mod', '\\'] },
			{ id: 'rename', label: 'Rename the open page (focus its title)', keys: ['F2'] },
			{ id: 'shortcuts', label: 'Show this list (when not typing)', keys: ['?'] }
		]
	},
	{
		id: 'tree',
		title: 'In the page tree',
		shortcuts: [
			{ id: 'tree-move', label: 'Move between pages', keys: ['↑'], alt: ['↓'] },
			{ id: 'tree-expand', label: 'Expand or collapse', keys: ['→'], alt: ['←'] },
			{ id: 'tree-open', label: 'Open the page', keys: ['Enter'] },
			{ id: 'tree-rename', label: 'Rename the focused page', keys: ['F2'] },
			{ id: 'tree-menu', label: 'Open the page actions menu', keys: ['Shift', 'F10'] },
			{ id: 'tree-reorder', label: 'Move the page up or down among its siblings', keys: ['Alt', '↑'], alt: ['Alt', '↓'] }
		]
	}
];

export const EDITOR_SHORTCUTS: ShortcutGroup[] = [
	{
		id: 'text',
		title: 'Editor: text',
		shortcuts: [
			{ id: 'bold', label: 'Bold', keys: ['Mod', 'B'] },
			{ id: 'italic', label: 'Italic', keys: ['Mod', 'I'] },
			{ id: 'underline', label: 'Underline', keys: ['Mod', 'U'] },
			{ id: 'undo', label: 'Undo', keys: ['Mod', 'Z'] },
			{ id: 'redo', label: 'Redo', keys: ['Mod', 'Shift', 'Z'] }
		]
	},
	{
		id: 'blocks',
		title: 'Editor: blocks',
		shortcuts: [
			{ id: 'slash', label: 'Open the block menu (on an empty line)', keys: ['/'] },
			{ id: 'move-block', label: 'Move the block up or down', keys: ['Alt', 'Shift', '↑'], alt: ['Alt', 'Shift', '↓'] },
			{ id: 'table-cell', label: 'Next or previous table cell', keys: ['Tab'], alt: ['Shift', 'Tab'] },
			{ id: 'escape', label: 'Close a menu or dialog', keys: ['Esc'] }
		]
	}
];

/** Everything the Shortcuts dialog lists, app first, in the order shown. */
export const ALL_SHORTCUT_GROUPS: ShortcutGroup[] = [...APP_SHORTCUTS, ...EDITOR_SHORTCUTS];

const MAC_KEYS: Record<string, string> = { Mod: '⌘', Alt: '⌥', Shift: '⇧', Ctrl: '⌃', Enter: '↵' };
const PC_KEYS: Record<string, string> = { Mod: 'Ctrl' };

/** The text shown on a key cap: "Ctrl" or "⌘" for Mod, "Alt" or "⌥", and so on. */
export const keyLabel = (key: Key, mac: boolean): string => (mac ? MAC_KEYS : PC_KEYS)[key] ?? key;

/** "Ctrl K" / "⌘ K" as one readable string (screen readers get "Ctrl plus K"). */
export const spokenKeys = (keys: Key[], mac: boolean): string => keys.map((k) => keyLabel(k, mac)).join(' plus ');

/** True on Apple platforms (Mac, iPad, iPhone); false on the server. */
export function isMacPlatform(
	...args: [nav?: { platform?: string; userAgent?: string }]
): boolean {
	const nav = args.length > 0 ? args[0] : typeof navigator === 'undefined' ? undefined : navigator;
	if (!nav) return false;
	return /Mac|iPhone|iPad|iPod/i.test(nav.platform || nav.userAgent || '');
}

type KeyEventLike = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;

/** The element types in which printable keys are text: inputs that take text, textareas, selects and editable content. */
export function isTypingTarget(el: EventTarget | null): boolean {
	if (!(el instanceof HTMLElement)) return false;
	if (el.isContentEditable) return true;
	if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
	if (el instanceof HTMLInputElement) return !['button', 'checkbox', 'radio', 'submit', 'reset', 'range', 'color', 'file', 'image'].includes(el.type);
	return false;
}

/**
 * Which app action (if any) a key press means. `typing`: focus is in a text field or the editor, where the bare `?` is
 * just a character. (Ctrl/⌘+K is handled by the search dialog itself.)
 */
export function matchShortcut(e: KeyEventLike, typing: boolean): AppAction | null {
	const mod = e.ctrlKey || e.metaKey;
	// Alt+N / Alt+Shift+N. `code` is the physical key: on a Mac, Option+N produces a dead-key character in `key`.
	if (e.altKey && !mod && e.code === 'KeyN') return e.shiftKey ? 'new-database' : 'new-page';
	// Ctrl+\ (⌘+\)
	if (mod && !e.altKey && !e.shiftKey && (e.key === '\\' || e.code === 'Backslash')) return 'toggle-sidebar';
	if (e.key === 'F2' && !mod && !e.altKey && !e.shiftKey) return 'rename';
	if (e.key === '?' && !mod && !e.altKey && !typing) return 'shortcuts';
	return null;
}
