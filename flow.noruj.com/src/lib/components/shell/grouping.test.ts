import { describe, expect, it } from 'vitest';
import { filterByTitle, groupByRecency, moveRelative, shift } from './grouping.js';

describe('groupByRecency', () => {
	// Wednesday 2026-12-16, 15:00 local time
	const now = new Date(2026, 11, 16, 15, 0, 0).getTime();
	const at = (dayOffset: number, hour = 12) => new Date(2026, 11, 16 + dayOffset, hour, 0, 0).getTime();

	it('puts items in Today, This week and Earlier, newest first, and drops empty groups', () => {
		const items = [
			{ id: 'old', updated_at: at(-30) },
			{ id: 'earlyToday', updated_at: at(0, 0) },
			{ id: 'yesterday', updated_at: at(-1, 23) },
			{ id: 'sixDays', updated_at: at(-6, 0) },
			{ id: 'sevenDays', updated_at: at(-7, 23) },
			{ id: 'lateToday', updated_at: at(0, 14) },
			{ id: 'future', updated_at: at(3) }
		];
		const groups = groupByRecency(items, now);
		expect(groups.map((g) => [g.id, g.label, g.items.map((i) => i.id)])).toEqual([
			['today', 'Today', ['future', 'lateToday', 'earlyToday']],
			['week', 'This week', ['yesterday', 'sixDays']],
			['earlier', 'Earlier', ['sevenDays', 'old']]
		]);
		expect(groupByRecency([{ updated_at: at(-30) }], now).map((g) => g.id)).toEqual(['earlier']);
		expect(groupByRecency([], now)).toEqual([]);
	});
});

describe('filterByTitle', () => {
	const items = [{ title: 'Weekly Plan' }, { title: 'Travel plan 2027' }, { title: '' }];
	it('needs every word, ignores case, and treats an empty title as Untitled', () => {
		expect(filterByTitle(items, 'plan').length).toBe(2);
		expect(filterByTitle(items, 'PLAN travel').map((i) => i.title)).toEqual(['Travel plan 2027']);
		expect(filterByTitle(items, 'untitled').length).toBe(1);
		expect(filterByTitle(items, '   ')).toBe(items);
		expect(filterByTitle(items, 'zzz')).toEqual([]);
	});
});

describe('re-ordering', () => {
	const ids = ['a', 'b', 'c', 'd'];
	it('moveRelative puts an item before or after another', () => {
		expect(moveRelative(ids, 'd', 'a', false)).toEqual(['d', 'a', 'b', 'c']);
		expect(moveRelative(ids, 'a', 'c', true)).toEqual(['b', 'c', 'a', 'd']);
		expect(moveRelative(ids, 'a', 'c', false)).toEqual(['b', 'a', 'c', 'd']);
		expect(moveRelative(ids, 'b', 'a', true)).toEqual(['a', 'b', 'c', 'd']);
		expect(moveRelative(ids, 'a', 'a', true)).toBe(ids);
		expect(moveRelative(ids, 'x', 'a', true)).toBe(ids);
		expect(moveRelative(ids, 'a', 'x', true)).toBe(ids);
	});
	it('shift swaps with a neighbour and stops at the ends', () => {
		expect(shift(ids, 'b', -1)).toEqual(['b', 'a', 'c', 'd']);
		expect(shift(ids, 'b', 1)).toEqual(['a', 'c', 'b', 'd']);
		expect(shift(ids, 'a', -1)).toBe(ids);
		expect(shift(ids, 'd', 1)).toBe(ids);
		expect(shift(ids, 'x', 1)).toBe(ids);
		expect(ids).toEqual(['a', 'b', 'c', 'd']); // never mutates
	});
});
