import { describe, expect, it } from 'vitest';
import { cardCover } from './cover.js';
import {
	cardSlot,
	columnAt,
	focusAfterRemoval,
	insertionIndex,
	isNoopDrop,
	moveKeyBefore,
	navigate,
	normalizeGroupOrder,
	reorderToIndex,
	shiftKey,
	sizeOf
} from './helpers.js';

describe('normalizeGroupOrder', () => {
	it('leaves a trailing "none" out and removes duplicates', () => {
		expect(normalizeGroupOrder(['a', 'b', 'none'])).toEqual(['a', 'b']);
		expect(normalizeGroupOrder(['a', 'a', 'b'])).toEqual(['a', 'b']);
	});
	it('keeps "none" when it was placed somewhere else', () => {
		expect(normalizeGroupOrder(['a', 'none', 'b'])).toEqual(['a', 'none', 'b']);
		expect(normalizeGroupOrder(['none'])).toEqual([]);
	});
});

describe('moveKeyBefore', () => {
	it('moves in front of another key, or to the end', () => {
		expect(moveKeyBefore(['a', 'b', 'c'], 'c', 'a')).toEqual(['c', 'a', 'b']);
		expect(moveKeyBefore(['a', 'b', 'c'], 'a', null)).toEqual(['b', 'c', 'a']);
		expect(moveKeyBefore(['a', 'b', 'c'], 'a', 'zzz')).toEqual(['b', 'c', 'a']);
	});
	it('does not change the input and ignores unknown keys', () => {
		const input = ['a', 'b'];
		expect(moveKeyBefore(input, 'x', 'a')).toEqual(['a', 'b']);
		moveKeyBefore(input, 'b', 'a');
		expect(input).toEqual(['a', 'b']);
	});
});

describe('shiftKey', () => {
	const all = ['a', 'h', 'b', 'c', 'none'];
	const visible = ['a', 'b', 'c', 'none'];
	it('jumps over the visible neighbour (hidden columns stay where they are)', () => {
		expect(shiftKey(all, visible, 'b', -1)).toEqual(['b', 'a', 'h', 'c', 'none']);
		expect(shiftKey(all, visible, 'b', 1)).toEqual(['a', 'h', 'c', 'b', 'none']);
		expect(shiftKey(all, visible, 'c', 1)).toEqual(['a', 'h', 'b', 'none', 'c']);
	});
	it('is null at the ends and for unknown keys', () => {
		expect(shiftKey(all, visible, 'a', -1)).toBeNull();
		expect(shiftKey(all, visible, 'none', 1)).toBeNull();
		expect(shiftKey(all, visible, 'zzz', 1)).toBeNull();
	});
});

describe('reorderToIndex', () => {
	const all = ['a', 'b', 'c', 'd'];
	it('drops a column at an insertion slot', () => {
		expect(reorderToIndex(all, all, 'a', 3)).toEqual(['b', 'c', 'a', 'd']);
		expect(reorderToIndex(all, all, 'd', 0)).toEqual(['d', 'a', 'b', 'c']);
		expect(reorderToIndex(all, all, 'b', 4)).toEqual(['a', 'c', 'd', 'b']);
	});
	it('is null when the column stays where it is', () => {
		expect(reorderToIndex(all, all, 'b', 1)).toBeNull();
		expect(reorderToIndex(all, all, 'b', 2)).toBeNull();
	});
	it('keeps hidden columns in place and lands after the last visible column', () => {
		expect(reorderToIndex(['a', 'x', 'b', 'c'], ['a', 'b', 'c'], 'a', 3)).toEqual(['x', 'b', 'c', 'a']);
		expect(reorderToIndex(['a', 'b', 'x'], ['a', 'b'], 'a', 2)).toEqual(['b', 'a', 'x']);
	});
	it('clamps a slot outside the list', () => {
		expect(reorderToIndex(all, all, 'a', 99)).toEqual(['b', 'c', 'd', 'a']);
		expect(reorderToIndex(all, all, 'd', -5)).toEqual(['d', 'a', 'b', 'c']);
	});
});

describe('insertionIndex / isNoopDrop / cardSlot', () => {
	it('counts the midpoints above the pointer', () => {
		expect(insertionIndex([10, 30, 50], 5)).toBe(0);
		expect(insertionIndex([10, 30, 50], 31)).toBe(2);
		expect(insertionIndex([10, 30, 50], 500)).toBe(3);
		expect(insertionIndex([], 5)).toBe(0);
	});
	it('recognises a drop that changes nothing', () => {
		const ids = ['a', 'b', 'c'];
		expect(isNoopDrop(ids, 1, 'b')).toBe(true);
		expect(isNoopDrop(ids, 2, 'b')).toBe(true);
		expect(isNoopDrop(ids, 0, 'b')).toBe(false);
		expect(isNoopDrop(ids, 3, 'b')).toBe(false);
		expect(isNoopDrop(ids, 0, 'zzz')).toBe(false); // another column's card
	});
	it('turns a slot into a row-order slot that never names the moving card', () => {
		const ids = ['a', 'b', 'c'];
		expect(cardSlot(ids, 0, 'x')).toEqual({ before: 'a' });
		expect(cardSlot(ids, 2, 'x')).toEqual({ before: 'c' });
		expect(cardSlot(ids, 3, 'x')).toEqual({ after: 'c' });
		expect(cardSlot(ids, 3, 'c')).toEqual({ after: 'b' });
		expect(cardSlot(ids, 0, 'a')).toEqual({ before: 'b' });
		expect(cardSlot([], 0, 'x')).toBeNull();
		expect(cardSlot(['x'], 0, 'x')).toBeNull();
	});
});

describe('navigate', () => {
	const cols = [
		{ key: 'one', ids: ['a', 'b', 'c'] },
		{ key: 'empty', ids: [] },
		{ key: 'two', ids: ['d'] }
	];
	it('moves along the cards and up to the column itself', () => {
		expect(navigate(cols, { key: 'one', id: 'b' }, 'down')).toEqual({ key: 'one', id: 'c' });
		expect(navigate(cols, { key: 'one', id: 'c' }, 'down')).toBeNull();
		expect(navigate(cols, { key: 'one', id: 'b' }, 'up')).toEqual({ key: 'one', id: 'a' });
		expect(navigate(cols, { key: 'one', id: 'a' }, 'up')).toEqual({ key: 'one', id: null });
		expect(navigate(cols, { key: 'one', id: null }, 'up')).toBeNull();
		expect(navigate(cols, { key: 'one', id: null }, 'down')).toEqual({ key: 'one', id: 'a' });
	});
	it('moves between columns at the same height, clamped, and onto an empty column itself', () => {
		expect(navigate(cols, { key: 'one', id: 'b' }, 'left')).toBeNull();
		expect(navigate(cols, { key: 'one', id: 'b' }, 'right')).toEqual({ key: 'empty', id: null });
		expect(navigate(cols, { key: 'empty', id: null }, 'right')).toEqual({ key: 'two', id: null });
		expect(navigate(cols, { key: 'two', id: 'd' }, 'left')).toEqual({ key: 'empty', id: null });
		expect(navigate([cols[0]!, cols[2]!], { key: 'one', id: 'c' }, 'right')).toEqual({ key: 'two', id: 'd' });
		expect(navigate(cols, { key: 'nope', id: null }, 'right')).toBeNull();
	});
});

describe('focusAfterRemoval / columnAt / sizeOf', () => {
	it('picks the next card, else the previous one, else nothing', () => {
		expect(focusAfterRemoval(['a', 'b', 'c'], 'b')).toBe('c');
		expect(focusAfterRemoval(['a', 'b', 'c'], 'c')).toBe('b');
		expect(focusAfterRemoval(['a'], 'a')).toBeNull();
		expect(focusAfterRemoval(['a'], 'zzz')).toBeNull();
	});
	it('finds the neighbouring column', () => {
		expect(columnAt(['a', 'b', 'c'], 'b', -1)).toBe('a');
		expect(columnAt(['a', 'b', 'c'], 'c', 1)).toBeNull();
		expect(columnAt(['a', 'b', 'c'], 'zzz', 1)).toBeNull();
	});
	it('falls back to medium for an unknown card size', () => {
		expect(sizeOf('lg')).toBe('lg');
		expect(sizeOf('sm')).toBe('sm');
		expect(sizeOf(undefined)).toBe('md');
		expect(sizeOf('xl')).toBe('md');
	});
});

const KEY = 'user_12345678/0a1b2c3d-0000-4000-8000-000000000001';
const KEY2 = 'user_12345678/0a1b2c3d-0000-4000-8000-000000000002';

describe('cardCover', () => {
	it('prefers the media property the view names, then the row cover', () => {
		const row = { props: { pics: [`file:${KEY}`] }, cover: 'sunset' };
		expect(cardCover(row, { cover: 'pics' })).toEqual({ kind: 'file', key: KEY });
		expect(cardCover(row, {})).toMatchObject({ kind: 'preset' });
		expect(cardCover({ props: {}, cover: `file:${KEY2}` }, {})).toEqual({ kind: 'file', key: KEY2 });
		expect(cardCover({ props: {}, cover: null }, { cover: 'pics' })).toBeNull();
		expect(cardCover({ props: { pics: [] }, cover: null }, { cover: 'pics' })).toBeNull();
	});
	it('ignores values that are not uploaded images', () => {
		expect(cardCover({ props: { pics: ['https://x.test/a.png'] }, cover: 'bogus' }, { cover: 'pics' })).toBeNull();
	});
});
