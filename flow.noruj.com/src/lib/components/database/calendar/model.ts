// Pure helpers of the month calendar: which rows are events, how a date value moves, how a week of events is laid out
// into lanes (so a range is ONE bar per week), the phone agenda. No DOM, no clock (callers pass "today"), no store.

import { addDays, dayNumber, dayPart, daysBetween, formatDateValue, fromDayNumber, parseDateValue, weekdayOf, type GridDay } from '#lib/db/dates.js';
import type { PropertyConfig, RowSummary } from '#lib/db/types.js';

/** Events a day cell shows before "+N more". */
export const MAX_LANES = 3;

export type CalEvent = {
	/** The row id. */
	id: string;
	title: string;
	icon: string | null;
	/** First and last DAY ("YYYY-MM-DD"); equal for a single day. */
	start: string;
	end: string;
	/** "HH:mm" of the start / end when the value has a time, else null. */
	startTime: string | null;
	endTime: string | null;
	/** Covers more than one day. */
	range: boolean;
	/** The stored date text. */
	value: string;
};

/** The event of one row, or null when its date property is empty / not a valid date value. */
export function toEvent(row: RowSummary, dateId: string, titleId: string): CalEvent | null {
	const p = parseDateValue(row.props[dateId]);
	if (!p) return null;
	const start = dayPart(p.start);
	const end = dayPart(p.end ?? p.start);
	const title = row.props[titleId];
	return {
		id: row.id,
		title: typeof title === 'string' && title.trim() ? title : 'Untitled',
		icon: row.icon,
		start,
		end,
		startTime: p.hasTime ? p.start.slice(11) : null,
		endTime: p.hasTime && p.end ? p.end.slice(11) : null,
		range: end !== start,
		value: row.props[dateId] as string
	};
}

/**
 * Splits the rows of a view into calendar events and "unscheduled" rows (no usable date). Both keep the order of `rows`
 * (the view's own filters and sorts); with `byTime` the events are then ordered by day and time of day instead.
 */
export function splitRows(rows: readonly RowSummary[], dateId: string, titleId: string, byTime = false): { events: CalEvent[]; unscheduled: RowSummary[] } {
	const events: CalEvent[] = [];
	const unscheduled: RowSummary[] = [];
	for (const row of rows) {
		const ev = toEvent(row, dateId, titleId);
		if (ev) events.push(ev);
		else unscheduled.push(row);
	}
	if (byTime) events.sort(compareByTime); // Array#sort is stable: equal events keep the view's order
	return { events, unscheduled };
}

/** Earlier day first, all-day before timed, then the time of day. */
export function compareByTime(a: CalEvent, b: CalEvent): number {
	if (a.start !== b.start) return a.start < b.start ? -1 : 1;
	if (a.startTime === b.startTime) return 0;
	if (a.startTime === null) return -1;
	if (b.startTime === null) return 1;
	return a.startTime < b.startTime ? -1 : 1;
}

// ------------------------------------------------------------------------------------------------------- moving
/** A date value moved by `delta` days. Times of day stay, a range keeps its length. null when nothing valid comes out. */
export function shiftDateValue(value: unknown, delta: number): string | null {
	const p = parseDateValue(value);
	if (!p || !Number.isInteger(delta)) return null;
	const move = (half: string): string => {
		const day = addDays(half, delta);
		return day === '' ? '' : day + half.slice(10);
	};
	const start = move(p.start);
	const end = p.end === null ? null : move(p.end);
	if (!start || end === '') return null;
	const next = end === null ? start : `${start}/${end}`;
	return parseDateValue(next) ? next : null;
}

/** The event's value with its first day on `day` (time of day and length kept). */
export function moveEventToDay(value: unknown, day: string): string | null {
	const p = parseDateValue(value);
	if (!p || dayNumber(day) === null) return null;
	return shiftDateValue(value, daysBetween(dayPart(p.start), day));
}

/**
 * The days to move for an Alt+Arrow key: one day (left / right) or one week (up / down). While weekends are hidden a one-day
 * step skips them, so the event never lands on a column that is not drawn.
 */
export function keyDelta(key: string, from: string, showWeekends: boolean): number | null {
	const step = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : key === 'ArrowUp' ? -7 : key === 'ArrowDown' ? 7 : null;
	if (step === null) return null;
	if (showWeekends || Math.abs(step) !== 1) return step;
	let delta = step;
	for (let i = 0; i < 3; i++) {
		const dow = weekdayOf(addDays(from, delta));
		if (dow !== 0 && dow !== 6) break;
		delta += step;
	}
	return delta;
}

// ------------------------------------------------------------------------------------------------------- layout
/** One event in one week: a bar starting in column `col` (0-based among the DRAWN columns) and covering `span` columns. */
export type Seg = {
	event: CalEvent;
	col: number;
	span: number;
	lane: number;
	/** The event began before this week / goes on after it (the bar gets a flat edge there). */
	fromPrev: boolean;
	toNext: boolean;
};
/** What one lane of one day cell holds: the bar that starts here, "cont" for the middle of a bar that starts further left, or nothing. */
export type LaneSlot = Seg | 'cont' | null;
export type DayLayout = {
	date: string;
	inMonth: boolean;
	lanes: LaneSlot[];
	/** Events beyond the visible lanes on this day. */
	hidden: number;
	/** Every event of this day, in lane order (what the "+N more" popover lists). */
	all: CalEvent[];
};

/**
 * Lays out one week. `week` is the 7 days of the week, `keep` the indexes of the columns that are drawn (weekends may be
 * hidden), `events` are in priority order. Longer events and earlier starts get the upper lanes; every event is a single
 * bar per week, so a range is a bar that continues across the days and wraps to the next week.
 */
export function layoutWeek(week: readonly GridDay[], keep: readonly number[], events: readonly CalEvent[], maxLanes = MAX_LANES): DayLayout[] {
	const days = keep.map((i) => week[i]!);
	const weekFirst = week[0]!.date;
	const weekLast = week[week.length - 1]!.date;
	const segs: (Seg & { order: number })[] = [];
	events.forEach((event, order) => {
		let col = -1;
		let span = 0;
		days.forEach((d, i) => {
			if (d.date >= event.start && d.date <= event.end) {
				if (col < 0) col = i;
				span++;
			}
		});
		if (col >= 0) segs.push({ event, col, span, lane: 0, fromPrev: event.start < weekFirst, toNext: event.end > weekLast, order });
	});
	segs.sort((a, b) => a.col - b.col || b.span - a.span || a.order - b.order);

	const lanes: (Seg | null)[][] = []; // lanes[lane][col] = the seg that occupies it
	for (const seg of segs) {
		let lane = 0;
		for (;;) {
			const row = (lanes[lane] ??= Array.from({ length: days.length }, () => null));
			let free = true;
			for (let c = seg.col; c < seg.col + seg.span; c++) if (row[c]) free = false;
			if (free) {
				for (let c = seg.col; c < seg.col + seg.span; c++) row[c] = seg;
				seg.lane = lane;
				break;
			}
			lane++;
		}
	}

	return days.map((d, c) => {
		const slots: LaneSlot[] = [];
		for (let l = 0; l < maxLanes; l++) {
			const s = lanes[l]?.[c] ?? null;
			slots.push(s ? (s.col === c ? s : 'cont') : null);
		}
		const all: CalEvent[] = [];
		let hidden = 0;
		for (let l = 0; l < lanes.length; l++) {
			const s = lanes[l]![c];
			if (!s) continue;
			all.push(s.event);
			if (l >= maxLanes) hidden++;
		}
		return { date: d.date, inMonth: d.inMonth, lanes: slots, hidden, all };
	});
}

/** Events that touch at least one day of [first, last]. */
export const overlapping = (events: readonly CalEvent[], first: string, last: string): CalEvent[] => events.filter((e) => e.end >= first && e.start <= last);

/** How many events are only on days the grid does not draw (hidden weekend columns). */
export function countOnHiddenDays(events: readonly CalEvent[], drawn: ReadonlySet<string>): number {
	let n = 0;
	for (const e of events) {
		let seen = false;
		for (let d = dayNumber(e.start)!, last = dayNumber(e.end)!; d <= last && !seen; d++) seen = drawn.has(fromDayNumber(d));
		if (!seen) n++;
	}
	return n;
}

// ------------------------------------------------------------------------------------------------------- agenda
export type AgendaGroup = { date: string; events: CalEvent[] };
/** The events of a month grouped by the first day of the month on which they appear, earliest day first. */
export function agendaGroups(events: readonly CalEvent[], monthFirst: string, monthLast: string): AgendaGroup[] {
	const groups = new Map<string, CalEvent[]>();
	for (const e of overlapping(events, monthFirst, monthLast)) {
		const day = e.start < monthFirst ? monthFirst : e.start;
		const list = groups.get(day);
		if (list) list.push(e);
		else groups.set(day, [e]);
	}
	return [...groups.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([date, list]) => ({ date, events: list }));
}

/** First and last day of a month (month 1..12). */
export function monthBounds(year: number, month: number): { first: string; last: string } {
	const first = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;
	const next = month === 12 ? `${String(year + 1).padStart(4, '0')}-01-01` : `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-01`;
	return { first, last: addDays(next, -1) };
}

// ------------------------------------------------------------------------------------------------------- labels
const longDay = new Intl.DateTimeFormat(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
const shortDay = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const utcOf = (day: string): Date | null => {
	const n = dayNumber(day);
	return n === null ? null : new Date(n * 86_400_000);
};
/** "Tuesday, December 22, 2026" (the cell's accessible name). */
export const longDayLabel = (day: string): string => {
	const d = utcOf(day);
	return d ? longDay.format(d) : day;
};
/** "Tue, Dec 22" (agenda headings). */
export const shortDayLabel = (day: string): string => {
	const d = utcOf(day);
	return d ? shortDay.format(d) : day;
};

/** "09:30" or "9:30 AM" for a start time. */
export function clockText(hhmm: string, hour12: boolean): string {
	if (!hour12) return hhmm;
	const h = +hhmm.slice(0, 2);
	return `${h % 12 === 0 ? 12 : h % 12}:${hhmm.slice(3, 5)} ${h < 12 ? 'AM' : 'PM'}`;
}

/** The whole date of an event for a list ("Dec 22, 2026 -> Dec 24, 2026"). */
export const eventWhen = (e: CalEvent, config?: PropertyConfig): string => formatDateValue(e.value, config);
