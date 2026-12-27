import { describe, expect, it } from 'vitest';
import { MIN_GAP, place, placeAt, slotIndex, type Sibling } from './placement.js';

const sibs = (...positions: number[]): Sibling[] => positions.map((position, i) => ({ id: `s${i}`, position }));
const all = (s: Sibling[]) => new Set(s.map((x) => x.id));

/** Apply a placement and return the resulting order of ids (the new page is called "new"). */
function order(siblings: Sibling[], at: number, p: ReturnType<typeof placeAt>): string[] {
	const positions = new Map(siblings.map((s) => [s.id, s.position]));
	for (const r of p.renumber) positions.set(r.id, r.position);
	positions.set('new', p.position);
	return [...positions.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id);
}

describe('slotIndex', () => {
	const s = sibs(1, 2, 3);
	it('resolves before / after / end', () => {
		expect(slotIndex(s, all(s), { before: 's1' })).toBe(1);
		expect(slotIndex(s, all(s), { after: 's1' })).toBe(2);
		expect(slotIndex(s, all(s), { end: true })).toBe(3);
	});
	it('index counts live siblings only and clamps to the end', () => {
		const live = new Set(['s0', 's2']); // s1 is trashed
		expect(slotIndex(s, live, { index: 0 })).toBe(0);
		expect(slotIndex(s, live, { index: 1 })).toBe(2); // in front of s2, after the trashed s1
		expect(slotIndex(s, live, { index: 2 })).toBe(3);
		expect(slotIndex(s, live, { index: 99 })).toBe(3);
	});
	it('rejects anchors that are unknown or trashed', () => {
		expect(slotIndex(s, all(s), { before: 'nope' })).toBeNull();
		expect(slotIndex(s, new Set(['s0', 's2']), { after: 's1' })).toBeNull();
	});
});

describe('placeAt', () => {
	it('puts a lone page at 1', () => {
		expect(placeAt([], 0)).toEqual({ position: 1, renumber: [] });
	});
	it('takes a midpoint between neighbours without touching anyone else', () => {
		expect(placeAt(sibs(1, 2, 3), 1)).toEqual({ position: 1.5, renumber: [] });
	});
	it('goes one step beyond the ends', () => {
		expect(placeAt(sibs(1, 2), 0)).toEqual({ position: 0, renumber: [] });
		expect(placeAt(sibs(1, 2), 2)).toEqual({ position: 3, renumber: [] });
	});
	it('renumbers when neighbours are equal or too close, keeping the order', () => {
		for (const positions of [[5, 5], [1, 1 + MIN_GAP / 2], [2, 1]]) {
			const s = sibs(...positions);
			const p = placeAt(s, 1);
			expect(p.renumber.length).toBeGreaterThan(0);
			expect(order(s, 1, p)).toEqual(['s0', 'new', 's1']);
		}
	});
	it('renumbers when floats no longer separate (huge positions) or are not finite', () => {
		const huge = sibs(1e300, 1e300 + 1e285);
		expect(order(huge, 1, placeAt(huge, 1))).toEqual(['s0', 'new', 's1']);
		const big = sibs(2 ** 60);
		const p = placeAt(big, 1);
		expect(order(big, 1, p)).toEqual(['s0', 'new']);
		expect(Number.isFinite(p.position)).toBe(true);
	});
	it('repeated insertion into the same gap stays ordered forever (renumbering kicks in)', () => {
		let s = sibs(1, 2);
		let expected = ['s0', 's1'];
		let renumbered = 0;
		for (let n = 0; n < 200; n++) {
			const p = placeAt(s, 1); // always right after s0
			if (p.renumber.length) renumbered++;
			const positions = new Map(s.map((x) => [x.id, x.position]));
			for (const r of p.renumber) positions.set(r.id, r.position);
			positions.set(`n${n}`, p.position);
			s = [...positions.entries()].map(([id, position]) => ({ id, position })).sort((a, b) => a.position - b.position);
			expected = ['s0', `n${n}`, ...expected.slice(1)];
			expect(s.map((x) => x.id)).toEqual(expected);
			expect(new Set(s.map((x) => x.position)).size).toBe(s.length); // all distinct
		}
		expect(renumbered).toBeGreaterThan(0);
	});
});

describe('place', () => {
	it('returns null for a missing anchor, otherwise a placement', () => {
		const s = sibs(1, 2);
		expect(place(s, all(s), { before: 'zzz' })).toBeNull();
		expect(place(s, all(s), { after: 's0' })).toEqual({ position: 1.5, renumber: [] });
	});
});
