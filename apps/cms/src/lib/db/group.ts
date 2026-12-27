// Grouping of rows (board columns, grouped tables). PURE; never throws; the input rows are not changed.
//
// Group KEYS are stable strings (the UI uses them as ids, the view stores them in groupOrder / groupHidden, prefill and
// card moves turn them back into cell values):
//   select / multi_select   the option id                       (a multi_select row appears in EVERY one of its groups)
//   checkbox                "false" (unchecked) and "true"
//   date, dateGroup:        day "2026-03-04" | week "2026-03-02" (the week's first day) | month "2026-03" | year "2026"
//                           relative: earlier, last30, last7, yesterday, today, tomorrow, next7, next30, later
//   "none"                  no value (also: only stale option ids, an invalid date). Never present for checkbox.
// A date row is placed by the START day of its value (the day of the timestamp for created / last-edited time).
// Order: keys listed in `view.groupOrder` first (in that order), then the remaining groups in their natural order (option
// order / false,true / chronological / the fixed relative order), with "none" last unless groupOrder places it.
// `groupHidden` and `hideEmptyGroups` remove groups (or flag them with `hidden` when `includeHidden` is set).

import type { CellValue, Color, DateGroup, Property, View } from './types.js';
import { addDays, dayOfTimestamp, daysBetween, formatDateValue, monthLabel, parseDateValue, startOfWeek, dayPart } from './dates.js';
import type { FirstDay } from './dates.js';
import { liveIds, rowValue } from './values.js';
import type { RowLike } from './values.js';

export const NONE_KEY = 'none';
export type Group<R> = {
	key: string;
	label: string;
	/** select / multi_select: the option the group stands for */
	optionId?: string;
	color?: Color;
	/** only with `includeHidden`: the group is in groupHidden, or empty while hideEmptyGroups is on */
	hidden?: boolean;
	rows: R[];
};
export type GroupCtx = { today: string; locale?: string; firstDay?: FirstDay | number };
type Schema = { properties: readonly Property[] };

const GROUPABLE = new Set(['select', 'multi_select', 'checkbox', 'date', 'created_time', 'last_edited_time']);
export const RELATIVE_KEYS = ['earlier', 'last30', 'last7', 'yesterday', 'today', 'tomorrow', 'next7', 'next30', 'later'] as const;
const RELATIVE_LABELS: Record<string, string> = {
	earlier: 'Earlier',
	last30: 'Last 30 days',
	last7: 'Last 7 days',
	yesterday: 'Yesterday',
	today: 'Today',
	tomorrow: 'Tomorrow',
	next7: 'Next 7 days',
	next30: 'Next 30 days',
	later: 'Later'
};
/** The day (relative to today) a relative bucket stands for when a new card is created in it. */
const RELATIVE_OFFSET: Record<string, number> = { earlier: -31, last30: -8, last7: -2, yesterday: -1, today: 0, tomorrow: 1, next7: 2, next30: 8, later: 31 };

/** The property a view groups by, or null when `groupBy` is unset, unknown or not groupable. */
export function groupProperty(view: Pick<View, 'groupBy'> | undefined | null, schema: Schema): Property | null {
	if (!view?.groupBy) return null;
	const p = schema?.properties?.find((x) => x.id === view.groupBy);
	return p && GROUPABLE.has(p.type) ? p : null;
}

const isDateType = (p: Property): boolean => p.type === 'date' || p.type === 'created_time' || p.type === 'last_edited_time';

function relativeKey(diff: number): string {
	if (diff === 0) return 'today';
	if (diff === -1) return 'yesterday';
	if (diff === 1) return 'tomorrow';
	if (diff < 0) return diff >= -7 ? 'last7' : diff >= -30 ? 'last30' : 'earlier';
	return diff <= 7 ? 'next7' : diff <= 30 ? 'next30' : 'later';
}

/** The bucket key of a day ("YYYY-MM-DD") for a date grouping mode. */
export function dateBucket(day: string, mode: DateGroup | undefined, ctx: GroupCtx, firstDay?: number): string {
	switch (mode ?? 'month') {
		case 'day':
			return day;
		case 'week':
			return startOfWeek(day, firstDay ?? ctx.firstDay ?? 1);
		case 'year':
			return day.slice(0, 4);
		case 'relative':
			return relativeKey(daysBetween(ctx.today, day));
		default:
			return day.slice(0, 7);
	}
}

/** Display text of a date bucket key. */
export function bucketLabel(key: string, mode: DateGroup | undefined, ctx: GroupCtx): string {
	switch (mode ?? 'month') {
		case 'day':
			return formatDateValue(key, { dateFormat: 'friendly' }, ctx.locale);
		case 'week':
			return `Week of ${formatDateValue(key, { dateFormat: 'friendly' }, ctx.locale)}`;
		case 'year':
			return key;
		case 'relative':
			return RELATIVE_LABELS[key] ?? key;
		default:
			return monthLabel(+key.slice(0, 4), +key.slice(5, 7), ctx.locale) || key;
	}
}

/** The start day of a row's date for grouping, or null (empty / invalid). */
function rowDay(property: Property, row: RowLike): string | null {
	const v = rowValue(property, row);
	if (property.type === 'created_time' || property.type === 'last_edited_time') return dayOfTimestamp(v as number) || null;
	const p = parseDateValue(v);
	return p ? dayPart(p.start) : null;
}

/** The group keys one row belongs to (always at least one; "none" when it has no usable value). */
export function rowGroupKeys(row: RowLike, view: Pick<View, 'dateGroup' | 'firstDay'>, property: Property, ctx: GroupCtx): string[] {
	const v = rowValue(property, row);
	switch (property.type) {
		case 'select':
		case 'multi_select': {
			const ids = liveIds(property, v);
			return ids.length > 0 ? (property.type === 'select' ? [ids[0]] : ids) : [NONE_KEY];
		}
		case 'checkbox':
			return [v === true ? 'true' : 'false'];
		default: {
			const day = rowDay(property, row);
			return day ? [dateBucket(day, view.dateGroup, ctx, view.firstDay)] : [NONE_KEY];
		}
	}
}

export function groupRows<R extends RowLike>(
	rows: readonly R[],
	view: View,
	schema: Schema,
	ctx: GroupCtx,
	opts: { includeHidden?: boolean } = {}
): Group<R>[] {
	const property = groupProperty(view, schema);
	if (!property) return [];
	const byKey = new Map<string, Group<R>>();
	const base: string[] = []; // natural order
	const add = (key: string, label: string, extra: Partial<Group<R>> = {}) => {
		if (byKey.has(key)) return;
		byKey.set(key, { key, label, rows: [], ...extra });
		base.push(key);
	};

	if (property.type === 'select' || property.type === 'multi_select') {
		for (const o of property.options ?? []) add(o.id, o.name, { optionId: o.id, color: o.color });
	} else if (property.type === 'checkbox') {
		add('false', 'Unchecked');
		add('true', 'Checked');
	} else if (view.dateGroup === 'relative') {
		for (const k of RELATIVE_KEYS) add(k, RELATIVE_LABELS[k]);
	}

	const perRow: string[][] = rows.map((row) => rowGroupKeys(row, view, property, ctx));
	if (isDateType(property) && view.dateGroup !== 'relative') {
		const found = new Set<string>();
		for (const keys of perRow) for (const k of keys) if (k !== NONE_KEY) found.add(k);
		for (const k of [...found].sort()) add(k, bucketLabel(k, view.dateGroup, ctx));
	}
	if (property.type !== 'checkbox') add(NONE_KEY, 'No value');

	for (let i = 0; i < rows.length; i++) for (const k of perRow[i]) byKey.get(k)?.rows.push(rows[i]);

	const order: string[] = [];
	const seen = new Set<string>();
	for (const k of [...(view.groupOrder ?? []), ...base]) {
		if (!seen.has(k) && byKey.has(k)) {
			seen.add(k);
			order.push(k);
		}
	}
	// "none" stays last unless groupOrder placed it explicitly
	if (!(view.groupOrder ?? []).includes(NONE_KEY) && order.includes(NONE_KEY)) {
		order.splice(order.indexOf(NONE_KEY), 1);
		order.push(NONE_KEY);
	}

	const hiddenKeys = new Set(view.groupHidden ?? []);
	const out: Group<R>[] = [];
	for (const k of order) {
		const g = byKey.get(k) as Group<R>;
		const hidden = hiddenKeys.has(k) || (view.hideEmptyGroups === true && g.rows.length === 0);
		if (!hidden) out.push(g);
		else if (opts.includeHidden) out.push({ ...g, hidden: true });
	}
	return out;
}

/**
 * The cell value that places a row into the group `key` (used to pre-fill a new card and to move a card between columns):
 * select -> the option id, multi_select -> [id], checkbox -> true / null, a date bucket -> a date text (month -> its 1st,
 * relative -> a representative day, which needs `ctx.today`). null for "none" (= no value) and for keys that mean nothing for
 * this property (stale option id, unknown bucket).
 */
export function groupValueFor(view: Pick<View, 'dateGroup'>, property: Property, key: string, ctx?: { today?: string }): CellValue {
	if (key === NONE_KEY) return null;
	switch (property.type) {
		case 'select':
			return liveIds(property, key).length > 0 ? key : null;
		case 'multi_select':
			return liveIds(property, key).length > 0 ? [key] : null;
		case 'checkbox':
			return key === 'true' ? true : null;
		case 'date':
			switch (view.dateGroup ?? 'month') {
				case 'day':
				case 'week':
					return parseDateValue(key) ? key : null;
				case 'year':
					return /^\d{4}$/.test(key) && parseDateValue(`${key}-01-01`) ? `${key}-01-01` : null;
				case 'relative': {
					const off = RELATIVE_OFFSET[key];
					const day = off === undefined || !ctx?.today ? '' : addDays(ctx.today, off);
					return day || null;
				}
				default:
					return /^\d{4}-\d{2}$/.test(key) && parseDateValue(`${key}-01`) ? `${key}-01` : null;
			}
		default:
			return null; // created / last-edited time can not be set
	}
}

/**
 * The new value of the grouped property after a card moves from group `fromKey` to `toKey`. multi_select swaps just that
 * one option (the card's other options stay); everything else is the value of the target group. null = clear the cell.
 * `undefined` when the view does not group by a settable property.
 */
export function valueAfterMove(
	view: View,
	schema: Schema,
	current: CellValue | undefined,
	fromKey: string,
	toKey: string,
	ctx?: { today?: string }
): { prop: string; value: CellValue } | undefined {
	const property = groupProperty(view, schema);
	if (!property || !(property.type === 'select' || property.type === 'multi_select' || property.type === 'checkbox' || property.type === 'date')) return undefined;
	if (property.type === 'multi_select') {
		const ids = liveIds(property, current).filter((id) => id !== fromKey);
		if (toKey !== NONE_KEY && liveIds(property, toKey).length > 0 && !ids.includes(toKey)) ids.push(toKey);
		return { prop: property.id, value: ids.length > 0 ? ids : null };
	}
	return { prop: property.id, value: groupValueFor(view, property, toKey, ctx) };
}
