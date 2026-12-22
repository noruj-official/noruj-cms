import { describe, expect, it } from 'vitest';
import type { RowSummary } from '#lib/db/types.js';
import { insertSorted, normalizeCell, positionBetween, sameCell, sameRow, slotPosition, toSummary } from './row-ops.js';

const row = (id: string, position: number): RowSummary => ({ id, page_id: 'p', props: {}, position, created_at: 1, updated_at: 1, icon: null, cover: null, has_content: false });

describe('normalizeCell', () => {
	it('treats every kind of empty as null', () => {
		for (const v of [undefined, null, '', false, [], NaN, Infinity]) expect(normalizeCell(v)).toBeNull();
	});
	it('keeps real values', () => {
		expect(normalizeCell('x')).toBe('x');
		expect(normalizeCell(0)).toBe(0);
		expect(normalizeCell(true)).toBe(true);
		expect(normalizeCell(['a'])).toEqual(['a']);
	});
	it('sameCell compares after normalising', () => {
		expect(sameCell('', undefined)).toBe(true);
		expect(sameCell(false, null)).toBe(true);
		expect(sameCell(0, null)).toBe(false);
		expect(sameCell(['a'], ['a'])).toBe(true);
		expect(sameCell(['a'], ['b'])).toBe(false);
	});
});

describe('positions', () => {
	it('positionBetween handles the ends and the middle', () => {
		expect(positionBetween(undefined, undefined)).toBe(1);
		expect(positionBetween(undefined, 5)).toBe(4);
		expect(positionBetween(5, undefined)).toBe(6);
		expect(positionBetween(1, 2)).toBe(1.5);
	});

	const rows = [row('a', 1), row('b', 2), row('c', 3)];
	it('slotPosition places before / after / at the end', () => {
		expect(slotPosition(rows, { before: 'a' })).toBe(0);
		expect(slotPosition(rows, { before: 'b' })).toBe(1.5);
		expect(slotPosition(rows, { after: 'b' })).toBe(2.5);
		expect(slotPosition(rows, { after: 'c' })).toBe(4);
		expect(slotPosition(rows, { end: true })).toBe(4);
		expect(slotPosition([], { end: true })).toBe(1);
		expect(slotPosition(rows, { before: 'zzz' })).toBeNull();
	});

	it('a moving row is not its own neighbour', () => {
		expect(slotPosition(rows, { after: 'a' }, 'b')).toBe(2); // between a (1) and c (3)
		expect(slotPosition(rows, { before: 'c' }, 'b')).toBe(2);
		expect(slotPosition(rows, { before: 'b' }, 'b')).toBeNull();
	});

	it('insertSorted keeps position order and does not touch the input', () => {
		const out = insertSorted(rows, row('n', 2.5));
		expect(out.map((r) => r.id)).toEqual(['a', 'b', 'n', 'c']);
		expect(rows).toHaveLength(3);
		expect(insertSorted(rows, row('e', 9)).map((r) => r.id)).toEqual(['a', 'b', 'c', 'e']);
		expect(insertSorted(rows, row('s', 0)).map((r) => r.id)).toEqual(['s', 'a', 'b', 'c']);
	});
});

describe('toSummary / sameRow', () => {
	it('strips the body and derives has_content for the old row shape', () => {
		const s = toSummary({ id: 'r', page_id: 'p', position: 1, created_at: 1, updated_at: 2, props: { a: 'x' }, content: { type: 'doc' } });
		expect(s).toEqual({ id: 'r', page_id: 'p', position: 1, created_at: 1, updated_at: 2, props: { a: 'x' }, icon: null, cover: null, has_content: true, issue_key: null, sprint_id: null });
		expect('content' in s).toBe(false);
		expect(toSummary({ id: 'r', page_id: 'p', position: 1, created_at: 1, updated_at: 2, content: null }).has_content).toBe(false);
		expect(toSummary({ id: 'r', page_id: 'p', position: 1, created_at: 1, updated_at: 2, has_content: true }).has_content).toBe(true);
	});

	it('sameRow notices a changed cell, position or timestamp', () => {
		const a = { ...row('a', 1), props: { x: 'y' } };
		expect(sameRow(a, { ...a, props: { x: 'y' } })).toBe(true);
		expect(sameRow(a, { ...a, props: { x: 'z' } })).toBe(false);
		expect(sameRow(a, { ...a, position: 2 })).toBe(false);
		expect(sameRow(a, { ...a, updated_at: 3 })).toBe(false);
	});
});
