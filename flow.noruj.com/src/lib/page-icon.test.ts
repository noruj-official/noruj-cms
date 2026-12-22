import { describe, expect, it } from 'vitest';
import { createPageSchema, iconSchema, updatePageSchema } from './schemas.js';
import { fileIcon, iconFileKey, isValidIcon, parseIcon } from './page-icon.js';
import { collectIconImageId } from './server/icons.js';
import { classifyFile, UUID_GLOB } from './server/sweep-scan.js';

const KEY = 'AbCdEf12_-xyz0123456789/0123abcd-4567-4abc-89ab-0123456789ab';

describe('page icons', () => {
	it('reads an emoji, an uploaded image, or nothing', () => {
		expect(parseIcon('🚀')).toEqual({ kind: 'emoji', text: '🚀' });
		expect(parseIcon('⚠\uFE0F')).toEqual({ kind: 'emoji', text: '⚠\uFE0F' });
		expect(parseIcon(fileIcon(KEY))).toEqual({ kind: 'file', key: KEY });
		for (const none of [null, undefined, '']) expect(parseIcon(none)).toBeNull();
	});
	it('refuses a file: value that is not exactly one of our upload keys', () => {
		for (const bad of ['file:', 'file:abc', 'file:../../etc/passwd', `file:${KEY}/x`, `file:${KEY}?x=1`, `file:https://evil.test/a.png`, 'file:user/not-a-uuid', `file: ${KEY}`, `File:${KEY}`.replace('File', 'FILE')]) {
			expect(parseIcon(bad), bad).toBeNull();
			expect(iconFileKey(bad), bad).toBeNull();
		}
	});
	it('gives the key of a file icon only', () => {
		expect(iconFileKey(fileIcon(KEY))).toBe(KEY);
		expect(iconFileKey('🚀')).toBeNull();
		expect(iconFileKey(null)).toBeNull();
	});
	it('limits an emoji icon to 16 characters', () => {
		expect(isValidIcon('a'.repeat(16))).toBe(true);
		expect(isValidIcon('a'.repeat(17))).toBe(false);
	});
	it('the API schema accepts emoji, file icons, null and "" and rejects everything else', () => {
		for (const ok of ['🚀', fileIcon(KEY), '']) expect(iconSchema.safeParse(ok).success, ok).toBe(true);
		for (const bad of ['x'.repeat(17), 'file:nope', `file:${KEY}x`, 'x'.repeat(500)]) expect(iconSchema.safeParse(bad).success, bad).toBe(false);
		expect(updatePageSchema.safeParse({ icon: null }).success).toBe(true);
		expect(updatePageSchema.safeParse({ icon: fileIcon(KEY) }).success).toBe(true);
		expect(updatePageSchema.safeParse({ icon: 'file:../x' }).success).toBe(false);
		expect(createPageSchema.safeParse({ kind: 'doc', icon: fileIcon(KEY) }).success).toBe(true);
		expect(createPageSchema.safeParse({ kind: 'doc', icon: 'file:evil' }).success).toBe(false);
	});
	it('the unused-image sweep recognises an uploaded icon as in use once it reads the icon column (see the report: sweep.ts must select it)', () => {
		const used = new Set<string>();
		collectIconImageId(fileIcon(KEY), used); // what sweep.ts must do with `pages.icon`
		for (const none of ['🚀', null, '', 'file:../x']) collectIconImageId(none, used); // nothing else is added
		expect([...used]).toEqual(['0123abcd-4567-4abc-89ab-0123456789ab']);
		const user = KEY.split('/')[0]!;
		const old = { key: KEY, created_at: 0 };
		expect(classifyFile(old, user, used, Date.now(), 24 * 3600 * 1000)).toBe('in-use');
		expect(classifyFile(old, user, new Set(), Date.now(), 24 * 3600 * 1000)).toBe('unused'); // not read: it would be deleted
		// the same GLOB that selects pages with an image in their content selects an icon column
		const glob = new RegExp(`^${UUID_GLOB.replace(/\?/g, '.').replace(/\*/g, '.*')}$`);
		expect(glob.test(fileIcon(KEY))).toBe(true);
		expect(glob.test('🚀')).toBe(false);
	});
});
