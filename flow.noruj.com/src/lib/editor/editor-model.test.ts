import { describe, expect, it } from 'vitest';
import {
	calloutIcon,
	CALLOUT_ICONS,
	codeLanguage,
	CODE_LANGUAGES,
	DEFAULT_CALLOUT_ICON,
	HIGHLIGHT_COLORS,
	IMAGE_ALIGNS,
	IMAGE_SIZES,
	isAllowedLinkUrl,
	normaliseLinkInput,
	oneOf,
	TEXT_ALIGNS,
	TEXT_COLORS
} from './palette.js';
import { filterSlashItems, SLASH_ITEMS } from './slash-items.js';

describe('palette validation', () => {
	it('accepts only listed values', () => {
		expect(oneOf(TEXT_COLORS, 'red')).toBe('red');
		expect(oneOf(TEXT_COLORS, 'RED')).toBeNull();
		expect(oneOf(TEXT_COLORS, 'red; background: url(//evil)')).toBeNull();
		expect(oneOf(HIGHLIGHT_COLORS, 7)).toBeNull();
		expect(oneOf(TEXT_ALIGNS, 'justify')).toBeNull();
		expect(oneOf(IMAGE_ALIGNS, 'center')).toBe('center');
		expect(oneOf(IMAGE_SIZES, 'huge')).toBeNull();
		expect(oneOf(IMAGE_SIZES, undefined)).toBeNull();
	});

	it('knows the code languages, and nothing else', () => {
		for (const [value] of CODE_LANGUAGES) if (value) expect(codeLanguage(value)).toBe(value);
		expect(CODE_LANGUAGES.map(([v]) => v)).toEqual([null, 'js', 'ts', 'json', 'html', 'css', 'python', 'bash', 'sql', 'rust']);
		expect(codeLanguage('cobol')).toBeNull();
		expect(codeLanguage('x" onclick="y')).toBeNull();
		expect(codeLanguage(null)).toBeNull();
	});

	it('callout icons are short, markup-free strings with a default', () => {
		for (const icon of CALLOUT_ICONS) expect(calloutIcon(icon)).toBe(icon);
		expect(calloutIcon(undefined)).toBe(DEFAULT_CALLOUT_ICON);
		expect(calloutIcon('')).toBe(DEFAULT_CALLOUT_ICON);
		expect(calloutIcon('<img src=x onerror=alert(1)>')).toBe(DEFAULT_CALLOUT_ICON);
		expect(calloutIcon('x'.repeat(40))).toBe(DEFAULT_CALLOUT_ICON);
		expect(calloutIcon('🚀')).toBe('🚀');
	});

	it('links: only http(s) and mailto', () => {
		for (const ok of ['https://example.com', 'HTTP://example.com/a?b=c', 'mailto:me@example.test']) expect(isAllowedLinkUrl(ok)).toBe(true);
		for (const bad of ['javascript:alert(1)', ' javascript:alert(1)', 'data:text/html,x', 'ftp://x', 'tel:123', '//evil.test', 'example.com', '']) expect(isAllowedLinkUrl(bad)).toBe(false);
		expect(normaliseLinkInput('  https://example.com  ')).toBe('https://example.com');
		expect(normaliseLinkInput('   ')).toBeNull();
		expect(normaliseLinkInput('javascript:alert(1)')).toBeNull();
	});
});

describe('slash menu filtering', () => {
	const ids = (q: string) => filterSlashItems(q).map((i) => i.id);

	it('lists every block, in a sensible order, when nothing is typed', () => {
		expect(ids('')).toEqual([
			'text', 'h1', 'h2', 'h3', 'bullet', 'numbered', 'checklist', 'quote', 'code', 'divider',
			'image', 'table', 'callout', 'toggle', 'page', 'database-new', 'database-linked',
			'bookmark', 'file', 'toggle-heading', 'columns-2', 'columns-3'
		]);
		expect(SLASH_ITEMS.map((i) => i.id)).toEqual(ids(''));
	});

	it('matches titles and keywords, case- and accent-insensitively, title matches first', () => {
		expect(ids('head')).toEqual(['h1', 'h2', 'h3', 'toggle-heading']);
		expect(ids('HEAD')).toEqual(['h1', 'h2', 'h3', 'toggle-heading']);
		expect(ids('h2')).toEqual(['h2']);
		expect(ids('todo')).toEqual(['checklist']);
		expect(ids('list')).toEqual(['bullet', 'numbered', 'checklist']); // titles containing the word rank first
		expect(ids('tab')).toEqual(['table', 'database-new', 'database-linked']); // "database" contains "tab"; the title match comes first
		expect(ids('collapse')).toEqual(['toggle', 'toggle-heading']);
		expect(ids('bookmark')).toEqual(['bookmark']);
		expect(ids('attach')).toEqual(['file']);
		expect(ids('columns')).toEqual(['columns-2', 'columns-3', 'table']);
		expect(ids('code')).toEqual(['code']);
		expect(ids('page')).toEqual(['page']);
		expect(ids('subpage')).toEqual(['page']);
		expect(ids('new page')).toEqual(['page']);
		expect(ids('img')).toEqual([]);
		expect(ids('zzz')).toEqual([]);
	});

	it('every word of the query has to match', () => {
		expect(ids('bullet list')).toEqual(['bullet']);
		expect(ids('bullet table')).toEqual([]);
	});

	it('every item has a title, a hint and a command', () => {
		for (const item of SLASH_ITEMS) {
			expect(item.title.length).toBeGreaterThan(0);
			expect(item.hint.length).toBeGreaterThan(0);
			expect(typeof item.run).toBe('function');
		}
	});
});
