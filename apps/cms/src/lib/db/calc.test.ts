import { describe, expect, it } from 'vitest';
import { calcLabel, calcOpsFor, computeCalc, isCalcAllowed, isCalcOp } from './calc.js';
import { CALC_OPS, PROPERTY_TYPES } from './types.js';
import type { CalcOp, CellValue, Property } from './types.js';
import { PROPS, local, makeRow, rng } from './test-kit.js';

const rowsOf = (id: string, values: CellValue[], created?: (i: number) => number) =>
	values.map((v, i) => makeRow({ [id]: v }, created ? created(i) : undefined, created ? created(i) : undefined));
const calc = (op: CalcOp, p: Property, values: CellValue[], extra: { locale?: string } = { locale: 'en-US' }) => computeCalc(op, p, rowsOf(p.id, values), extra);

describe('calcOpsFor', () => {
	it('offers sensible operations per type (count is always first)', () => {
		for (const t of PROPERTY_TYPES) {
			const ops = calcOpsFor(t);
			expect(ops[0], t).toBe('count');
			expect(new Set(ops).size).toBe(ops.length);
			for (const op of ops) expect(CALC_OPS).toContain(op);
		}
		expect(calcOpsFor('number')).toEqual(expect.arrayContaining(['sum', 'average', 'median', 'min', 'max', 'unique', 'count_empty']));
		expect(calcOpsFor('text')).not.toContain('sum');
		expect(calcOpsFor('checkbox')).toEqual(['count', 'checked', 'unchecked', 'percent_checked']);
		expect(calcOpsFor('date')).toEqual(expect.arrayContaining(['earliest', 'latest']));
		expect(calcOpsFor('created_time')).toEqual(['count', 'earliest', 'latest']);
		expect(calcOpsFor('select')).toContain('unique');
		expect(calcOpsFor('select')).not.toContain('earliest');
		expect(calcOpsFor('nope' as never)).toEqual(['count']);
		expect(isCalcAllowed('number', 'sum')).toBe(true);
		expect(isCalcAllowed('text', 'sum')).toBe(false);
		expect(isCalcOp('sum')).toBe(true);
		expect(isCalcOp('bogus')).toBe(false);
		for (const op of CALC_OPS) expect(calcLabel(op).length).toBeGreaterThan(0);
	});
});

describe('counts', () => {
	it('count counts every row; empty / filled follow isEmpty; percents are 0..100', () => {
		const vals = ['a', '', null, 'b', 'a', undefined as unknown as null];
		expect(calc('count', PROPS.text, vals)).toEqual({ value: 6, text: '6' });
		expect(calc('count_empty', PROPS.text, vals)).toEqual({ value: 3, text: '3' });
		expect(calc('count_filled', PROPS.text, vals)).toEqual({ value: 3, text: '3' });
		expect(calc('percent_filled', PROPS.text, vals)).toEqual({ value: 50, text: '50%' });
		expect(calc('percent_empty', PROPS.text, vals)).toEqual({ value: 50, text: '50%' });
		expect(calc('percent_filled', PROPS.text, ['a', null, null])).toEqual({ value: 33.3, text: '33.3%' });
		expect(calc('percent_empty', PROPS.text, ['a', null, null])).toEqual({ value: 66.7, text: '66.7%' });
		expect(calc('percent_filled', PROPS.text, ['a', 'b'])).toEqual({ value: 100, text: '100%' });
		expect(calc('count', PROPS.text, [])).toEqual({ value: 0, text: '0' });
		expect(calc('count_empty', PROPS.text, [])).toEqual({ value: 0, text: '0' });
		expect(calc('percent_filled', PROPS.text, [])).toEqual({ value: null, text: '' }); // no rows: no percentage
		expect(calc('count', PROPS.text, Array(1234).fill('x'))).toEqual({ value: 1234, text: '1,234' });
	});

	it('numbers: zero is filled; selects: stale ids are empty; checkbox false is empty', () => {
		expect(calc('count_filled', PROPS.num, [0, 1, null])).toMatchObject({ value: 2 });
		expect(calc('count_empty', PROPS.sel, ['o1', 'ghost', null, 'o2'])).toMatchObject({ value: 2 });
		expect(calc('count_filled', PROPS.multi, [['o1'], ['ghost'], [], ['o2', 'o3']])).toMatchObject({ value: 2 });
		expect(calc('count_empty', PROPS.date, ['2026-03-04', 'garbage', null])).toMatchObject({ value: 2 });
		expect(calc('count_filled', PROPS.list, [[{ id: 'a', text: 'x', done: false }], null, []])).toMatchObject({ value: 1 });
	});

	it('unique counts distinct non-empty values (multi_select: distinct options)', () => {
		expect(calc('unique', PROPS.text, ['a', 'b', 'a', '', null, 'A'])).toMatchObject({ value: 3 }); // exact comparison
		expect(calc('unique', PROPS.num, [1, 1.0, 2, null, 0])).toMatchObject({ value: 3 });
		expect(calc('unique', PROPS.sel, ['o1', 'o1', 'o2', 'ghost', null])).toMatchObject({ value: 2 });
		expect(calc('unique', PROPS.multi, [['o1', 'o2'], ['o2'], ['o3', 'ghost'], null])).toMatchObject({ value: 3 });
		expect(calc('unique', PROPS.text, [])).toMatchObject({ value: 0 });
	});
});

describe('number calculations', () => {
	const nums = [4, 1, null, 10, 5, undefined as unknown as null];
	it('sum / average / median / min / max ignore empty cells', () => {
		expect(calc('sum', PROPS.num, nums)).toEqual({ value: 20, text: '20' });
		expect(calc('average', PROPS.num, nums)).toEqual({ value: 5, text: '5' });
		expect(calc('median', PROPS.num, nums)).toEqual({ value: 4.5, text: '4.5' }); // 1 4 5 10 -> (4+5)/2
		expect(calc('median', PROPS.num, [3, 1, 2])).toMatchObject({ value: 2 });
		expect(calc('median', PROPS.num, [7])).toMatchObject({ value: 7 });
		expect(calc('min', PROPS.num, nums)).toEqual({ value: 1, text: '1' });
		expect(calc('max', PROPS.num, nums)).toEqual({ value: 10, text: '10' });
		expect(calc('min', PROPS.num, [-3, 0, 2])).toMatchObject({ value: -3 });
		expect(calc('max', PROPS.num, [-3, -9])).toMatchObject({ value: -3 });
		expect(calc('sum', PROPS.num, [0, 0])).toEqual({ value: 0, text: '0' });
	});
	it('nothing to calculate gives null / empty text, never NaN', () => {
		for (const op of ['sum', 'average', 'median', 'min', 'max'] as CalcOp[]) {
			expect(calc(op, PROPS.num, [null, null])).toEqual({ value: null, text: '' });
			expect(calc(op, PROPS.num, [])).toEqual({ value: null, text: '' });
		}
		expect(calc('sum', PROPS.num, [1e308, 1e308])).toEqual({ value: null, text: '' }); // overflow to Infinity
	});
	it('removes floating-point noise and shows at most 2 decimals for non-integers', () => {
		expect(calc('sum', PROPS.num, [0.1, 0.2])).toEqual({ value: 0.3, text: '0.3' });
		expect(calc('average', PROPS.num, [1, 2, 2])).toEqual({ value: 1.66666666667, text: '1.67' });
		expect(calc('sum', PROPS.num, [0.1, 0.2, 0.7, 0.3])).toMatchObject({ value: 1.3 });
		expect(calc('sum', PROPS.num, [1234567.5, 1])).toEqual({ value: 1234568.5, text: '1,234,568.5' });
	});
	it('uses the property format (currency, percent, fixed decimals)', () => {
		const money: Property = { id: 'num', name: 'Price', type: 'number', config: { format: 'currency', currency: 'USD' } };
		expect(calc('sum', money, [1.5, 2])).toEqual({ value: 3.5, text: '$3.50' });
		expect(calc('max', money, [1000, 2])).toEqual({ value: 1000, text: '$1,000.00' });
		const pct: Property = { id: 'num', name: 'Share', type: 'number', config: { format: 'percent' } };
		expect(calc('sum', pct, [0.25, 0.5])).toEqual({ value: 0.75, text: '75%' });
		const fixed: Property = { id: 'num', name: 'N', type: 'number', config: { decimals: 3 } };
		expect(calc('average', fixed, [1, 2])).toEqual({ value: 1.5, text: '1.500' });
		expect(calc('sum', fixed, [1, 2])).toEqual({ value: 3, text: '3.000' });
	});
	it('only number columns calculate numbers', () => {
		expect(calc('sum', PROPS.text, ['1', '2'])).toEqual({ value: null, text: '' });
		expect(calc('average', PROPS.sel, ['o1'])).toEqual({ value: null, text: '' });
		expect(calc('earliest', PROPS.num, [1])).toEqual({ value: null, text: '' });
	});
});

describe('checkbox calculations', () => {
	it('checked / unchecked / percent_checked', () => {
		const vals = [true, null, true, null, null];
		expect(calc('checked', PROPS.chk, vals)).toEqual({ value: 2, text: '2' });
		expect(calc('unchecked', PROPS.chk, vals)).toEqual({ value: 3, text: '3' });
		expect(calc('percent_checked', PROPS.chk, vals)).toEqual({ value: 40, text: '40%' });
		expect(calc('percent_checked', PROPS.chk, [])).toEqual({ value: null, text: '' });
		expect(calc('percent_checked', PROPS.chk, [true])).toEqual({ value: 100, text: '100%' });
		expect(calc('checked', PROPS.text, ['x'])).toEqual({ value: null, text: '' });
	});
});

describe('date calculations', () => {
	it('earliest takes the first START, latest the last END', () => {
		const vals = ['2026-03-05', null, '2026-03-01/2026-03-20', '2026-02-27T10:00', 'garbage', '2026-03-10'];
		expect(calc('earliest', PROPS.date, vals)).toEqual({ value: '2026-02-27T10:00', text: 'Feb 27, 2026 10:00 AM' });
		expect(calc('latest', PROPS.date, vals)).toEqual({ value: '2026-03-20', text: 'Mar 20, 2026' });
		expect(calc('earliest', PROPS.date, ['2026-03-01', '2026-03-01T08:00'])).toMatchObject({ value: '2026-03-01' }); // all-day = 00:00
		expect(calc('latest', PROPS.date, ['2026-03-01', '2026-03-01T08:00'])).toMatchObject({ value: '2026-03-01T08:00' });
		expect(calc('earliest', PROPS.date, [null, 'bad'])).toEqual({ value: null, text: '' });
		expect(calc('latest', PROPS.date, [])).toEqual({ value: null, text: '' });
		const iso: Property = { id: 'date', name: 'D', type: 'date', config: { dateFormat: 'iso' } };
		expect(calc('earliest', iso, ['2026-03-05', '2026-03-01'])).toEqual({ value: '2026-03-01', text: '2026-03-01' });
	});
	it('created / last-edited time use the row timestamps', () => {
		const stamps = [local(2026, 3, 4, 9, 30), local(2026, 1, 2, 18, 0), local(2026, 2, 1)];
		const rows = stamps.map((t) => makeRow({}, t, t + 1000));
		const earliest = computeCalc('earliest', PROPS.created, rows, { locale: 'en-US' });
		expect(earliest.value).toBe('2026-01-02T18:00');
		expect(earliest.text).toBe('Jan 2, 2026');
		expect(computeCalc('latest', PROPS.created, rows, { locale: 'en-US' }).value).toBe('2026-03-04T09:30');
		const timed: Property = { ...PROPS.edited, config: { time: true, hour12: false, dateFormat: 'iso' } };
		expect(computeCalc('latest', timed, rows, {}).text).toBe('2026-03-04 09:30');
		expect(computeCalc('count', PROPS.created, rows, {})).toMatchObject({ value: 3 });
		expect(computeCalc('earliest', PROPS.created, [], {})).toEqual({ value: null, text: '' });
	});
});

describe('robustness', () => {
	it('unsupported combinations and junk give an empty result, never throw', () => {
		expect(calc('bogus' as CalcOp, PROPS.text, ['a'])).toEqual({ value: null, text: '' });
		expect(calc('sum', PROPS.url, ['a'])).toEqual({ value: null, text: '' });
		expect(computeCalc('count', PROPS.text, undefined as never, {})).toEqual({ value: null, text: '' });
		expect(computeCalc('count', PROPS.text, [null, undefined] as never, {})).toMatchObject({ value: 2 }); // they are still rows
		expect(computeCalc('count_filled', PROPS.text, [null, undefined] as never, {})).toEqual({ value: null, text: '' });
		const r = rng(3);
		for (const p of Object.values(PROPS)) {
			for (const op of CALC_OPS) {
				const rows = Array.from({ length: 20 }, () =>
					makeRow({ [p.id]: r.pick([null, '', 'x', 5, true, [], ['o1'], ['2026-03-04'], { a: 1 }, NaN, '2026-03-04']) as CellValue })
				);
				const out = computeCalc(op, p, rows, {});
				expect(typeof out.text).toBe('string');
				if (typeof out.value === 'number') expect(Number.isFinite(out.value)).toBe(true);
			}
		}
	});
});
