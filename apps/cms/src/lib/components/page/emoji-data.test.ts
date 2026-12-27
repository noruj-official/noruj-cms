import { describe, expect, it } from 'vitest';
import { EMOJI_CATEGORIES, EMOJIS, randomEmoji, searchEmoji } from './emoji-data.js';

describe('emoji data', () => {
	it('has a large, unique, well-formed set', () => {
		expect(EMOJIS.length).toBeGreaterThanOrEqual(200);
		expect(new Set(EMOJIS.map((e) => e.char)).size).toBe(EMOJIS.length);
		expect(EMOJI_CATEGORIES.length).toBeGreaterThanOrEqual(6);
		for (const e of EMOJIS) {
			expect(e.name, e.char).toMatch(/^[\w\s.'-]+$/); // plain words: they are searched and shown as a tooltip
			expect(EMOJI_CATEGORIES).toContain(e.category);
			expect(e.char.length, e.name).toBeLessThanOrEqual(16); // the API stores an icon in at most 16 UTF-16 units
			expect(e.char).toMatch(/\p{Extended_Pictographic}/u);
		}
	});
	it('keeps the old icon set available', () => {
		for (const c of ['📄', '📝', '📌', '✅', '📚', '💡', '🎯', '🗂️', '📅', '🧠', '🚀', '⭐', '🔥', '🛠️', '🧪', '🏠']) {
			expect(EMOJIS.map((e) => e.char), c).toContain(c);
		}
	});
	it('gives text-style symbols the emoji variation selector exactly once', () => {
		for (const e of EMOJIS) expect(e.char.match(/\uFE0F/g)?.length ?? 0).toBeLessThanOrEqual(1);
		expect(EMOJIS.find((e) => e.name === 'sun')!.char).toBe('☀\uFE0F');
	});
	it('searches names, keywords and categories; every word must match', () => {
		expect(searchEmoji('')).toBe(EMOJIS);
		expect(searchEmoji('rocket').map((e) => e.char)).toEqual(['🚀']);
		expect(searchEmoji('  ROCKET ').map((e) => e.char)).toEqual(['🚀']);
		expect(searchEmoji('heart').length).toBeGreaterThan(5);
		expect(searchEmoji('red heart').map((e) => e.char)).toEqual(['❤\uFE0F']);
		expect(searchEmoji('flags finish').map((e) => e.char)).toEqual(['🏁']);
		expect(searchEmoji('zzzz-nothing')).toEqual([]);
	});
	it('picks a random emoji from the set, never a flag, and handles the ends of the range', () => {
		const set = new Set(EMOJIS.map((e) => e.char));
		const flags = new Set(EMOJIS.filter((e) => e.category === 'Flags').map((e) => e.char));
		for (const r of [0, 0.25, 0.5, 0.999999, 1]) {
			const pick = randomEmoji(() => r);
			expect(set.has(pick), String(r)).toBe(true);
			expect(flags.has(pick), String(r)).toBe(false);
		}
		expect(new Set(Array.from({ length: 60 }, () => randomEmoji())).size).toBeGreaterThan(10);
	});
});
