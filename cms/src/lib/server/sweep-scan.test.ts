import { describe, expect, it } from 'vitest';
import { classifyFile, collectImageIds, imageIdOfKey, UUID_GLOB } from './sweep-scan.js';

const A = '0b0f2d9c-5b53-4b8f-8f3c-0d1e7a3b1c11';
const B = '7f3a9a52-61a4-4d0e-9b0a-2c1d5e8f4a77';
const DAY = 24 * 3600 * 1000;

describe('UUID_GLOB (the database-side prefilter)', () => {
	// A GLOB with only `*` and `?` is a regular expression in disguise, so the pattern can be checked here.
	const glob = new RegExp(`^${UUID_GLOB.replaceAll('*', '.*').replaceAll('?', '.')}$`, 's');

	it('is short enough for D1 (patterns over 50 bytes are refused)', () => {
		expect(new TextEncoder().encode(UUID_GLOB).length).toBeLessThanOrEqual(50);
	});

	it('matches every text that collectImageIds finds something in (it may match a few more, never fewer)', () => {
		const texts = [
			`/api/files/user1234567/${A}`,
			`\\/api\\/files\\/u\\/${B.toUpperCase()}`,
			`x ${A}y`,
			`${A.slice(0, -1)}`, // one digit short
			A.replaceAll('-', ''),
			'',
			'plain text with 12345678-1234 and a-b-c-d-e',
			`line one\n${A}\nline three`,
			'g'.repeat(100) + '0b0f2d9c-5b53-4b8f-8f3c-0d1e7a3b1c1g'
		];
		for (const t of texts) {
			const found = new Set<string>();
			collectImageIds(t, found);
			if (found.size > 0) expect(glob.test(t), JSON.stringify(t)).toBe(true);
		}
	});

	it('skips ordinary text, which is what makes it worth having', () => {
		for (const t of ['', 'plain prose, well-known and so on', '{"type":"doc","content":[{"type":"paragraph"}]}', '2026-12-21 10:30', 'a-b-c-d-e', '12345678-1234']) expect(glob.test(t), t).toBe(false);
	});
});

describe('collectImageIds', () => {
	it('finds image ids in document JSON, however they are written', () => {
		const set = new Set<string>();
		collectImageIds(JSON.stringify({ type: 'doc', content: [{ type: 'image', attrs: { src: `/api/files/user1234567/${A}` } }] }), set);
		collectImageIds(`escaped slashes: \\/api\\/files\\/user1234567\\/${B.toUpperCase()} end`, set);
		expect([...set].sort()).toEqual([A, B].sort());
	});

	it('also counts a plain mention (a pasted key, a cover key, text in a cell), erring on the side of keeping files', () => {
		const set = new Set<string>();
		collectImageIds(`see user1234567/${A} please`, set);
		expect(set.has(A)).toBe(true);
	});

	it('ignores nothing, null, and near misses', () => {
		const set = new Set<string>();
		collectImageIds(null, set);
		collectImageIds(undefined, set);
		collectImageIds('', set);
		collectImageIds('0b0f2d9c-5b53-4b8f-8f3c-0d1e7a3b1c1', set); // one digit short
		collectImageIds('0b0f2d9c5b534b8f8f3c0d1e7a3b1c11', set); // no dashes
		expect(set.size).toBe(0);
	});

	it('is linear on a 2 MB document of near misses', () => {
		const t0 = performance.now();
		const set = new Set<string>();
		collectImageIds('0b0f2d9c-5b53-4b8f-8f3c-0d1e7a3b1c1x'.repeat(55_000), set);
		collectImageIds('a'.repeat(2_000_000), set);
		collectImageIds('0-'.repeat(1_000_000), set);
		expect(performance.now() - t0).toBeLessThan(2000);
		expect(set.size).toBe(0);
	});
});

describe('imageIdOfKey', () => {
	it('takes the uuid after the user prefix', () => {
		expect(imageIdOfKey(`user1234567/${A}`)).toBe(A);
		expect(imageIdOfKey(`user1234567/${A.toUpperCase()}`)).toBe(A);
		expect(imageIdOfKey('user1234567/not-a-uuid')).toBeNull();
		expect(imageIdOfKey(A)).toBeNull();
		expect(imageIdOfKey('/' + A)).toBeNull();
	});
});

describe('classifyFile', () => {
	const now = 1_800_000_000_000;
	const me = 'user1234567';
	const used = new Set([A]);
	const file = (key: string, ageMs: number) => ({ key, created_at: now - ageMs });

	it('keeps referenced files whatever their age', () => {
		expect(classifyFile(file(`${me}/${A}`, 400 * DAY), me, used, now, DAY)).toBe('in-use');
	});
	it('keeps unreferenced files younger than the grace period', () => {
		expect(classifyFile(file(`${me}/${B}`, 1000), me, used, now, DAY)).toBe('recent');
		expect(classifyFile(file(`${me}/${B}`, DAY - 1), me, used, now, DAY)).toBe('recent');
	});
	it('marks unreferenced old files as unused', () => {
		expect(classifyFile(file(`${me}/${B}`, DAY), me, used, now, DAY)).toBe('unused');
		expect(classifyFile(file(`${me}/${B}`, 90 * DAY), me, used, now, DAY)).toBe('unused');
	});
	it('never touches another user\u2019s key or a key of an unknown shape', () => {
		expect(classifyFile(file(`someone-else/${B}`, 90 * DAY), me, used, now, DAY)).toBe('foreign');
		expect(classifyFile(file(`${me}x/${B}`, 90 * DAY), me, used, now, DAY)).toBe('foreign');
		expect(classifyFile(file(`${me}/weird`, 90 * DAY), me, used, now, DAY)).toBe('in-use'); // not ours to judge: keep
	});
});
