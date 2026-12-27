import { describe, expect, it } from 'vitest';
import { ALL_SHORTCUT_GROUPS, isMacPlatform, keyLabel, matchShortcut, spokenKeys } from './shortcuts.js';

const ev = (o: Partial<Record<'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey', unknown>>) =>
	({ key: '', code: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...o }) as Parameters<typeof matchShortcut>[0];

describe('matchShortcut', () => {
	it('Alt+N is a new page, Alt+Shift+N a new database (physical key, so a Mac dead key does not matter)', () => {
		expect(matchShortcut(ev({ altKey: true, code: 'KeyN', key: 'n' }), false)).toBe('new-page');
		expect(matchShortcut(ev({ altKey: true, code: 'KeyN', key: '˜' }), false)).toBe('new-page');
		expect(matchShortcut(ev({ altKey: true, shiftKey: true, code: 'KeyN', key: 'N' }), false)).toBe('new-database');
		expect(matchShortcut(ev({ code: 'KeyN', key: 'n' }), false)).toBeNull();
		expect(matchShortcut(ev({ ctrlKey: true, code: 'KeyN', key: 'n' }), false)).toBeNull(); // the browser's own
		expect(matchShortcut(ev({ altKey: true, ctrlKey: true, code: 'KeyN' }), false)).toBeNull();
	});
	it('chorded shortcuts work while typing', () => {
		expect(matchShortcut(ev({ altKey: true, code: 'KeyN' }), true)).toBe('new-page');
		expect(matchShortcut(ev({ ctrlKey: true, key: '\\' }), true)).toBe('toggle-sidebar');
		expect(matchShortcut(ev({ key: 'F2' }), true)).toBe('rename');
	});
	it('Ctrl+\\ and Cmd+\\ toggle the sidebar', () => {
		expect(matchShortcut(ev({ ctrlKey: true, key: '\\', code: 'Backslash' }), false)).toBe('toggle-sidebar');
		expect(matchShortcut(ev({ metaKey: true, key: '\\', code: 'Backslash' }), false)).toBe('toggle-sidebar');
		expect(matchShortcut(ev({ key: '\\', code: 'Backslash' }), false)).toBeNull();
		expect(matchShortcut(ev({ ctrlKey: true, shiftKey: true, key: '|', code: 'Backslash' }), false)).toBeNull();
	});
	it('F2 renames only without modifiers', () => {
		expect(matchShortcut(ev({ key: 'F2' }), false)).toBe('rename');
		expect(matchShortcut(ev({ key: 'F2', shiftKey: true }), false)).toBeNull();
		expect(matchShortcut(ev({ key: 'F2', ctrlKey: true }), false)).toBeNull();
	});
	it('? opens the list only when not typing', () => {
		expect(matchShortcut(ev({ key: '?', shiftKey: true }), false)).toBe('shortcuts');
		expect(matchShortcut(ev({ key: '?', shiftKey: true }), true)).toBeNull();
		expect(matchShortcut(ev({ key: '?', ctrlKey: true }), false)).toBeNull();
		expect(matchShortcut(ev({ key: '/' }), false)).toBeNull();
	});
});

describe('key labels', () => {
	it('shows Ctrl on PCs and the Mac symbols on a Mac', () => {
		expect(keyLabel('Mod', false)).toBe('Ctrl');
		expect(keyLabel('Mod', true)).toBe('⌘');
		expect(keyLabel('Alt', false)).toBe('Alt');
		expect(keyLabel('Alt', true)).toBe('⌥');
		expect(keyLabel('Shift', true)).toBe('⇧');
		expect(keyLabel('K', true)).toBe('K');
		expect(spokenKeys(['Mod', 'K'], false)).toBe('Ctrl plus K');
	});
	it('recognises Apple platforms', () => {
		expect(isMacPlatform({ platform: 'MacIntel' })).toBe(true);
		expect(isMacPlatform({ platform: '', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)' })).toBe(true);
		expect(isMacPlatform({ platform: 'Win32' })).toBe(false);
		expect(isMacPlatform(undefined)).toBe(false);
	});
});

describe('the lists', () => {
	it('have unique ids and at least the documented shortcuts', () => {
		const ids = ALL_SHORTCUT_GROUPS.flatMap((g) => g.shortcuts.map((s) => s.id));
		expect(new Set(ids).size).toBe(ids.length);
		for (const id of ['new-page', 'new-database', 'toggle-sidebar', 'rename', 'shortcuts', 'bold', 'italic', 'underline', 'slash', 'move-block', 'table-cell', 'escape', 'search']) {
			expect(ids).toContain(id);
		}
	});
});
