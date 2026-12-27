import { describe, expect, it } from 'vitest';
import { monthGrid } from '#lib/db/dates.js';
import type { RowSummary } from '#lib/db/types.js';
import { agendaGroups, clockText, compareByTime, countOnHiddenDays, keyDelta, layoutWeek, monthBounds, moveEventToDay, overlapping, shiftDateValue, splitRows, toEvent, type CalEvent } from './model.js';

const row = (id: string, props: Record<string, unknown>): RowSummary =>
	({ id, page_id: 'p', props, position: 1, created_at: 1, updated_at: 1, icon: null, cover: null, has_content: false }) as RowSummary;
const ev = (id: string, start: string, end = start, startTime: string | null = null): CalEvent => ({
	id,
	title: id,
	icon: null,
	start,
	end,
	startTime,
	endTime: null,
	range: end !== start,
	value: start
});

describe('toEvent / splitRows', () => {
	it('reads a day, a datetime and a range; empty and malformed dates are unscheduled', () => {
		const rows = [
			row('a', { title: 'A', due: '2026-12-22' }),
			row('b', { title: 'B', due: '2026-12-23T09:30' }),
			row('c', { title: 'C', due: '2026-12-24/2026-12-27' }),
			row('d', { title: 'D' }),
			row('e', { title: 'E', due: 'next week' }),
			row('f', { title: 'F', due: '2026-12-30/2026-12-28' }) // end before start
		];
		const { events, unscheduled } = splitRows(rows, 'due', 'title');
		expect(events.map((e) => [e.id, e.start, e.end, e.startTime, e.range])).toEqual([
			['a', '2026-12-22', '2026-12-22', null, false],
			['b', '2026-12-23', '2026-12-23', '09:30', false],
			['c', '2026-12-24', '2026-12-27', null, true]
		]);
		expect(unscheduled.map((r) => r.id)).toEqual(['d', 'e', 'f']);
	});

	it('names an untitled row and keeps the view order unless asked to sort by time', () => {
		expect(toEvent(row('x', { due: '2026-01-02' }), 'due', 'title')!.title).toBe('Untitled');
		expect(toEvent(row('x', { title: '   ', due: '2026-01-02' }), 'due', 'title')!.title).toBe('Untitled');
		const rows = [row('late', { title: 'l', due: '2026-01-02T15:00' }), row('early', { title: 'e', due: '2026-01-02T08:00' }), row('allday', { title: 'a', due: '2026-01-02' }), row('first', { title: 'f', due: '2026-01-01' })];
		expect(splitRows(rows, 'due', 'title').events.map((e) => e.id)).toEqual(['late', 'early', 'allday', 'first']);
		expect(splitRows(rows, 'due', 'title', true).events.map((e) => e.id)).toEqual(['first', 'allday', 'early', 'late']);
		expect(compareByTime(ev('a', '2026-01-01'), ev('b', '2026-01-01'))).toBe(0);
	});
});

describe('shiftDateValue / moveEventToDay', () => {
	it('keeps the time of day and the length of a range', () => {
		expect(shiftDateValue('2026-12-22', 3)).toBe('2026-12-25');
		expect(shiftDateValue('2026-12-30T14:15', 3)).toBe('2027-01-02T14:15');
		expect(shiftDateValue('2026-12-30/2027-01-02', 5)).toBe('2027-01-04/2027-01-07');
		expect(shiftDateValue('2026-12-30T09:00/2027-01-01T17:30', -1)).toBe('2026-12-29T09:00/2026-12-31T17:30');
		expect(shiftDateValue('2026-03-01', -1)).toBe('2026-02-28');
		expect(shiftDateValue('2024-02-28', 1)).toBe('2024-02-29');
	});
	it('rejects what is not a date value', () => {
		expect(shiftDateValue('soon', 1)).toBeNull();
		expect(shiftDateValue(null, 1)).toBeNull();
		expect(shiftDateValue('2026-12-22', 1.5)).toBeNull();
	});
	it('moves the first day onto a target day', () => {
		expect(moveEventToDay('2026-12-22T10:00', '2026-12-25')).toBe('2026-12-25T10:00');
		expect(moveEventToDay('2026-12-22/2026-12-24', '2026-12-20')).toBe('2026-12-20/2026-12-22');
		expect(moveEventToDay('2026-12-22', 'nope')).toBeNull();
	});
});

describe('keyDelta', () => {
	it('maps arrows to a day or a week', () => {
		expect(keyDelta('ArrowLeft', '2026-12-22', true)).toBe(-1);
		expect(keyDelta('ArrowRight', '2026-12-22', true)).toBe(1);
		expect(keyDelta('ArrowUp', '2026-12-22', true)).toBe(-7);
		expect(keyDelta('ArrowDown', '2026-12-22', true)).toBe(7);
		expect(keyDelta('Enter', '2026-12-22', true)).toBeNull();
	});
	it('skips hidden weekends on a one-day step', () => {
		expect(keyDelta('ArrowRight', '2026-12-25', false)).toBe(3); // Fri -> Mon
		expect(keyDelta('ArrowLeft', '2026-12-28', false)).toBe(-3); // Mon -> Fri
		expect(keyDelta('ArrowRight', '2026-12-22', false)).toBe(1);
		expect(keyDelta('ArrowDown', '2026-12-25', false)).toBe(7);
	});
});

describe('layoutWeek', () => {
	// December 2026 starts on a Tuesday; with Sunday first the week of the 20th is [20..26].
	const grid = monthGrid(2026, 12, 0);
	const week = grid.find((w) => w.some((d) => d.date === '2026-12-22'))!;
	const all = [0, 1, 2, 3, 4, 5, 6];

	it('draws a range as one bar that starts in its first column and continues in the others', () => {
		const days = layoutWeek(week, all, [ev('r', '2026-12-21', '2026-12-23')]);
		expect(days.map((d) => d.date)).toEqual(['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26']);
		const start = days[1]!.lanes[0];
		expect(start).toMatchObject({ col: 1, span: 3, lane: 0, fromPrev: false, toNext: false });
		expect(days[2]!.lanes[0]).toBe('cont');
		expect(days[3]!.lanes[0]).toBe('cont');
		expect(days[0]!.lanes[0]).toBeNull();
		expect(days[4]!.lanes[0]).toBeNull();
	});

	it('wraps a range across weeks: flat edges where it continues', () => {
		const range = ev('r', '2026-12-24', '2026-12-30');
		const first = layoutWeek(week, all, [range]);
		expect(first[4]!.lanes[0]).toMatchObject({ col: 4, span: 3, fromPrev: false, toNext: true });
		const nextWeek = grid[grid.indexOf(week) + 1]!;
		const second = layoutWeek(nextWeek, all, [range]);
		expect(second[0]!.lanes[0]).toMatchObject({ col: 0, span: 4, fromPrev: true, toNext: false });
		expect(second[4]!.lanes[0]).toBeNull();
	});

	it('puts the longer event on the upper lane and fills gaps', () => {
		const days = layoutWeek(week, all, [ev('one', '2026-12-22'), ev('long', '2026-12-21', '2026-12-24'), ev('after', '2026-12-25')]);
		expect((days[1]!.lanes[0] as { event: CalEvent }).event.id).toBe('long');
		expect((days[2]!.lanes[1] as { event: CalEvent }).event.id).toBe('one');
		expect((days[5]!.lanes[0] as { event: CalEvent }).event.id).toBe('after');
	});

	it('shows three events a day and counts the rest as hidden', () => {
		const five = ['a', 'b', 'c', 'd', 'e'].map((id) => ev(id, '2026-12-22'));
		const days = layoutWeek(week, all, five);
		const day = days[2]!;
		expect(day.lanes.every((l) => l !== null && l !== 'cont')).toBe(true);
		expect(day.hidden).toBe(2);
		expect(day.all.map((e) => e.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
		expect(days[1]!.hidden).toBe(0);
		expect(layoutWeek(week, all, five.slice(0, 3))[2]!.hidden).toBe(0);
	});

	it('leaves out hidden weekend columns and counts events that are only on them', () => {
		const keep = [1, 2, 3, 4, 5];
		const days = layoutWeek(week, keep, [ev('sat', '2026-12-26'), ev('fri-mon', '2026-12-25', '2026-12-28')]);
		expect(days.map((d) => d.date)).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25']);
		expect(days[4]!.lanes[0]).toMatchObject({ col: 4, span: 1, toNext: true });
		expect(days.flatMap((d) => d.all.map((e) => e.id))).toEqual(['fri-mon']);
		expect(countOnHiddenDays([ev('sat', '2026-12-26'), ev('sun', '2026-12-27'), ev('span', '2026-12-26', '2026-12-28'), ev('fri', '2026-12-25')], new Set(days.map((d) => d.date).concat('2026-12-28')))).toBe(2);
	});
});

describe('month helpers', () => {
	it('bounds a month, including February and December', () => {
		expect(monthBounds(2024, 2)).toEqual({ first: '2024-02-01', last: '2024-02-29' });
		expect(monthBounds(2026, 12)).toEqual({ first: '2026-12-01', last: '2026-12-31' });
		expect(monthBounds(2026, 4).last).toBe('2026-04-30');
	});
	it('keeps the events that touch a span', () => {
		const list = [ev('in', '2026-12-10'), ev('before', '2026-11-01', '2026-11-30'), ev('across', '2026-11-28', '2026-12-02'), ev('after', '2027-01-01')];
		expect(overlapping(list, '2026-12-01', '2026-12-31').map((e) => e.id)).toEqual(['in', 'across']);
	});
	it('groups the agenda by the first day an event shows in the month', () => {
		const list = [ev('b', '2026-12-10'), ev('a', '2026-11-28', '2026-12-02'), ev('c', '2026-12-10'), ev('z', '2026-12-31'), ev('out', '2027-01-03')];
		const groups = agendaGroups(list, '2026-12-01', '2026-12-31');
		expect(groups.map((g) => [g.date, g.events.map((e) => e.id)])).toEqual([
			['2026-12-01', ['a']],
			['2026-12-10', ['b', 'c']],
			['2026-12-31', ['z']]
		]);
	});
	it('formats a clock time', () => {
		expect(clockText('09:05', false)).toBe('09:05');
		expect(clockText('09:05', true)).toBe('9:05 AM');
		expect(clockText('00:10', true)).toBe('12:10 AM');
		expect(clockText('12:00', true)).toBe('12:00 PM');
		expect(clockText('23:59', true)).toBe('11:59 PM');
	});
});
