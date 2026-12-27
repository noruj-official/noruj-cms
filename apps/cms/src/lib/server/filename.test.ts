import { describe, expect, it } from 'vitest';
import { attachment, downloadHeaders, safeFilename, uniqueName } from './filename.js';

describe('safeFilename', () => {
	it('keeps ordinary titles, including spaces and Unicode', () => {
		expect(safeFilename('Weekly notes')).toBe('Weekly notes');
		expect(safeFilename('Café ☕ 日本語')).toBe('Café ☕ 日本語');
	});

	it('removes path separators, traversal and reserved characters', () => {
		expect(safeFilename('../../etc/passwd')).toBe('etc passwd');
		expect(safeFilename('a\\b/c:d*e?f"g<h>i|j')).toBe('a b c d e f g h i j');
		expect(safeFilename('100% sure')).toBe('100 sure');
	});

	it('removes control characters, CR and LF so a header cannot be split', () => {
		const out = safeFilename('evil\r\nSet-Cookie: x=1\u0000\u0007\u007f');
		expect(out).toBe('evil Set-Cookie x=1');
		expect(out).not.toMatch(/[\r\n\u0000]/);
	});

	it('removes bidi overrides and zero-width separators', () => {
		expect(safeFilename('a\u202Eb\u2066c\u2028d\uFEFFe')).toBe('a b c d e');
	});

	it('strips leading and trailing dots and spaces, and guards Windows device names', () => {
		expect(safeFilename('...hidden...')).toBe('hidden');
		expect(safeFilename('  spaced  ')).toBe('spaced');
		expect(safeFilename('CON')).toBe('_CON');
		expect(safeFilename('nul')).toBe('_nul');
		expect(safeFilename('com1')).toBe('_com1');
	});

	it('falls back for empty results and caps the length without splitting characters', () => {
		expect(safeFilename('')).toBe('Untitled');
		expect(safeFilename('///')).toBe('Untitled');
		expect(safeFilename('...')).toBe('Untitled');
		expect(safeFilename('', 'backup')).toBe('backup');
		const long = safeFilename('é'.repeat(500) + '🚀'.repeat(500));
		expect(Array.from(long).length).toBeLessThanOrEqual(80);
		expect(long).not.toContain('\uFFFD');
		expect(safeFilename('🚀'.repeat(200), 'x', 3)).toBe('🚀🚀🚀');
	});
});

describe('attachment / downloadHeaders', () => {
	it('uses only the RFC 5987 form with a fully encoded name', () => {
		expect(attachment('Plan', 'md')).toBe("attachment; filename*=UTF-8''Plan.md");
		expect(attachment('Café (v2) *final*', 'csv')).toBe("attachment; filename*=UTF-8''Caf%C3%A9%20%28v2%29%20final.csv");
		expect(attachment("it's", 'md')).toBe("attachment; filename*=UTF-8''it%27s.md");
	});

	it('cannot be made to break out of the header, whatever the title', () => {
		const nasty = ['"; filename="evil.exe', 'x\r\nX-Injected: 1', '\u0000', '; attachment', "'; rm -rf /"];
		for (const title of nasty) {
			const v = attachment(title, 'md');
			expect(v).toMatch(/^attachment; filename\*=UTF-8''[A-Za-z0-9!#$&+.^_`|~%-]+$/);
		}
	});

	it('sets a download response profile: type, nosniff, no-store, sandboxed', () => {
		const h = downloadHeaders('text/markdown; charset=utf-8', 'Notes', 'md');
		expect(h.get('Content-Type')).toBe('text/markdown; charset=utf-8');
		expect(h.get('Content-Disposition')).toBe("attachment; filename*=UTF-8''Notes.md");
		expect(h.get('X-Content-Type-Options')).toBe('nosniff');
		expect(h.get('Cache-Control')).toBe('no-store');
		expect(h.get('Content-Security-Policy')).toContain("default-src 'none'");
	});
});

describe('uniqueName', () => {
	it('adds the extension and numbers repeats, ignoring case', () => {
		const used = new Set<string>();
		expect(uniqueName('Notes', 'md', used)).toBe('Notes.md');
		expect(uniqueName('Notes', 'md', used)).toBe('Notes (2).md');
		expect(uniqueName('notes', 'md', used)).toBe('notes (3).md');
		expect(uniqueName('Notes', 'csv', used)).toBe('Notes.csv');
		expect(uniqueName('Notes (2)', 'md', used)).toBe('Notes (2) (2).md'); // a title that looks numbered never collides
		expect(used.size).toBe(5);
	});

	it('never produces a path: separators, dots, traversal and reserved names are neutralised', () => {
		const used = new Set<string>();
		for (const title of ['../../etc/passwd', '..\\..\\windows\\system32', '/absolute/path', 'C:\\x', '..', '.', '...hidden', 'a/b', 'con', 'NUL', '', '   ', 'x\u0000y', 'line\r\nbreak', 'evil\u202egnp.exe']) {
			const name = uniqueName(title, 'md', used);
			expect(name, title).not.toMatch(/[\\/:*?"<>|\u0000-\u001f\u202e]/);
			expect(name.startsWith('.'), title).toBe(false);
			expect(name.endsWith('.md'), title).toBe(true);
			expect(name.split('/').every((part) => part !== '..'), title).toBe(true);
		}
		expect(uniqueName('', 'md', new Set())).toBe('Untitled.md');
		expect(uniqueName('', 'md', new Set(), 'workspace')).toBe('workspace.md');
		expect(uniqueName('con', 'md', new Set())).toBe('_con.md');
	});

	it('keeps long titles short enough for every file system', () => {
		expect(uniqueName('x'.repeat(500), 'md', new Set()).length).toBeLessThanOrEqual(80 + 3);
		const used = new Set<string>();
		const names = Array.from({ length: 50 }, () => uniqueName('same', 'md', used));
		expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(50);
	});
});
