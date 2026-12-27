// Footer calculations of a column. PURE; never throws.
//
//   count            every row                              count_empty / count_filled     rows with / without a value
//   percent_empty / percent_filled   0..100 (null when there are no rows)
//   unique           distinct non-empty values (multi_select: distinct options used; text compared exactly)
//   sum average median min max         number columns; ignore empty cells; null when there is nothing to calculate
//   checked unchecked percent_checked  checkbox columns (unchecked = rows - checked)
//   earliest latest                    date columns: the first start / the last END ("YYYY-MM-DD[THH:mm]");
//                                       created / last-edited time: the earliest / latest row timestamp
// `value` is the machine value (number, ISO text, or null), `text` the display text ('' when there is no value).
// Floating-point noise is removed from sums and averages (12 significant digits).

import { CALC_OPS } from './types.js';
import type { CalcOp, PropertyType, Property } from './types.js';
import { dayOfTimestamp, formatDateValue, formatTimestamp, parseDateValue, toIsoDateTime } from './dates.js';
import { cleanValue, displayNumber, isEmpty, liveIds, rowValue } from './values.js';
import type { RowLike } from './values.js';

export type CalcResult = { value: number | string | null; text: string };
export type CalcCtx = { locale?: string };

const COUNTS: CalcOp[] = ['count', 'count_empty', 'count_filled', 'percent_empty', 'percent_filled'];
const NUMERIC: CalcOp[] = ['sum', 'average', 'median', 'min', 'max'];

/** The calculations offered for a property type (the first one, "count", is always available). */
export function calcOpsFor(type: PropertyType): CalcOp[] {
	switch (type) {
		case 'title':
		case 'text':
		case 'url':
		case 'select':
		case 'multi_select':
			return [...COUNTS, 'unique'];
		case 'number':
			return [...COUNTS, 'unique', ...NUMERIC];
		case 'date':
			return [...COUNTS, 'earliest', 'latest'];
		case 'checkbox':
			return ['count', 'checked', 'unchecked', 'percent_checked'];
		case 'created_time':
		case 'last_edited_time':
			return ['count', 'earliest', 'latest'];
		case 'checklist':
		case 'relation':
		case 'media':
			return [...COUNTS];
		default:
			return ['count'];
	}
}

export const isCalcOp = (v: unknown): v is CalcOp => typeof v === 'string' && (CALC_OPS as readonly string[]).includes(v);
export const isCalcAllowed = (type: PropertyType, op: unknown): op is CalcOp => calcOpsFor(type).includes(op as CalcOp);

const LABELS: Record<CalcOp, string> = {
	count: 'Count',
	count_empty: 'Empty',
	count_filled: 'Filled',
	percent_empty: 'Percent empty',
	percent_filled: 'Percent filled',
	unique: 'Unique',
	sum: 'Sum',
	average: 'Average',
	median: 'Median',
	min: 'Min',
	max: 'Max',
	checked: 'Checked',
	unchecked: 'Unchecked',
	percent_checked: 'Percent checked',
	earliest: 'Earliest',
	latest: 'Latest'
};
export const calcLabel = (op: CalcOp): string => LABELS[op] ?? op;

const NONE: CalcResult = { value: null, text: '' };
const denoise = (n: number): number => Number(n.toPrecision(12));
const round1 = (n: number): number => Math.round(n * 10) / 10;

function pct(part: number, total: number, locale?: string): CalcResult {
	if (total === 0) return NONE;
	const value = round1((part / total) * 100);
	return { value, text: `${displayNumber(value, { decimals: Number.isInteger(value) ? 0 : 1 }, locale)}%` };
}

function numberResult(value: number | null, property: Property, locale?: string): CalcResult {
	if (value === null || !Number.isFinite(value)) return NONE;
	const v = denoise(value);
	const decimals = property.config?.decimals;
	return { value: v, text: displayNumber(v, property.config, locale, decimals === undefined && !Number.isInteger(v) ? { maxDecimals: 2 } : undefined) };
}

function countResult(n: number, locale?: string): CalcResult {
	return { value: n, text: displayNumber(n, undefined, locale) };
}

/** Computes one footer calculation over `rows` (the rows the view shows). Unknown / unsupported combinations give `{value: null, text: ''}`. */
export function computeCalc(op: CalcOp, property: Property, rows: readonly RowLike[], ctx: CalcCtx = {}): CalcResult {
	try {
		return compute(op, property, rows, ctx);
	} catch {
		return NONE;
	}
}

function compute(op: CalcOp, property: Property, rows: readonly RowLike[], ctx: CalcCtx): CalcResult {
	const loc = ctx.locale;
	const total = rows.length;
	if (op === 'count') return countResult(total, loc);
	if (!isCalcAllowed(property.type, op)) return NONE;
	const values = rows.map((r) => rowValue(property, r));

	switch (op) {
		case 'count_empty':
		case 'count_filled':
		case 'percent_empty':
		case 'percent_filled': {
			let empty = 0;
			for (const v of values) if (isEmpty(property, v)) empty++;
			const filled = total - empty;
			if (op === 'count_empty') return countResult(empty, loc);
			if (op === 'count_filled') return countResult(filled, loc);
			return pct(op === 'percent_empty' ? empty : filled, total, loc);
		}
		case 'unique': {
			const seen = new Set<string | number>();
			for (const v of values) {
				if (property.type === 'multi_select') for (const id of liveIds(property, v)) seen.add(id);
				else {
					const c = cleanValue(property, v);
					if (c !== null) seen.add(typeof c === 'number' ? c : String(c));
				}
			}
			return countResult(seen.size, loc);
		}
		case 'sum':
		case 'average':
		case 'median':
		case 'min':
		case 'max': {
			const nums: number[] = [];
			for (const v of values) if (typeof v === 'number' && Number.isFinite(v)) nums.push(v);
			if (nums.length === 0) return NONE;
			if (op === 'sum') return numberResult(nums.reduce((a, b) => a + b, 0), property, loc);
			if (op === 'average') return numberResult(nums.reduce((a, b) => a + b, 0) / nums.length, property, loc);
			if (op === 'min') return numberResult(nums.reduce((a, b) => (b < a ? b : a)), property, loc);
			if (op === 'max') return numberResult(nums.reduce((a, b) => (b > a ? b : a)), property, loc);
			nums.sort((a, b) => a - b);
			const mid = nums.length >> 1;
			return numberResult(nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2, property, loc);
		}
		case 'checked':
		case 'unchecked':
		case 'percent_checked': {
			let checked = 0;
			for (const v of values) if (v === true) checked++;
			if (op === 'checked') return countResult(checked, loc);
			if (op === 'unchecked') return countResult(total - checked, loc);
			return pct(checked, total, loc);
		}
		case 'earliest':
		case 'latest': {
			if (property.type === 'created_time' || property.type === 'last_edited_time') {
				let best: number | null = null;
				for (const v of values) {
					if (typeof v !== 'number' || !Number.isFinite(v)) continue;
					if (best === null || (op === 'earliest' ? v < best : v > best)) best = v;
				}
				if (best === null || !dayOfTimestamp(best)) return NONE;
				return { value: toIsoDateTime(new Date(best)), text: formatTimestamp(best, property.config, loc) };
			}
			let best: string | null = null;
			let bestKey = '';
			for (const v of values) {
				const p = parseDateValue(v);
				if (!p) continue;
				const half = op === 'earliest' ? p.start : (p.end ?? p.start);
				const key = half.length === 10 ? `${half}T00:00` : half;
				if (best === null || (op === 'earliest' ? key < bestKey : key > bestKey)) {
					best = half;
					bestKey = key;
				}
			}
			if (best === null) return NONE;
			return { value: best, text: formatDateValue(best, property.config, loc) };
		}
		default:
			return NONE;
	}
}
