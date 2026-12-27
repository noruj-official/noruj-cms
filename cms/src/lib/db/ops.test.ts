import { describe, expect, it } from 'vitest';
import {
	defaultFilter,
	filterIds,
	filterNumber,
	hasSecondValue,
	isDateFilterText,
	isFilterActive,
	isOpAllowed,
	opLabel,
	opsFor,
	valueKind,
	withOp
} from './ops.js';
import { FILTER_OPS, PROPERTY_TYPES } from './types.js';
import type { Filter, FilterOp, PropertyType } from './types.js';
import { PROPS } from './test-kit.js';

// The table of types.ts, written out independently
const TABLE: Record<PropertyType, FilterOp[]> = {
	title: ['is', 'is_not', 'contains', 'not_contains', 'starts_with', 'ends_with', 'empty', 'not_empty'],
	text: ['is', 'is_not', 'contains', 'not_contains', 'starts_with', 'ends_with', 'empty', 'not_empty'],
	url: ['is', 'is_not', 'contains', 'not_contains', 'starts_with', 'ends_with', 'empty', 'not_empty'],
	number: ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'empty', 'not_empty'],
	select: ['is_any', 'is_none', 'empty', 'not_empty'],
	multi_select: ['is_any', 'is_none', 'has_all', 'empty', 'not_empty'],
	checkbox: ['checked', 'unchecked'],
	checklist: ['complete', 'incomplete', 'empty', 'not_empty'],
	date: ['is', 'before', 'after', 'on_or_before', 'on_or_after', 'between', 'empty', 'not_empty'],
	created_time: ['is', 'before', 'after', 'on_or_before', 'on_or_after', 'between', 'empty', 'not_empty'],
	last_edited_time: ['is', 'before', 'after', 'on_or_before', 'on_or_after', 'between', 'empty', 'not_empty'],
	relation: ['has_any', 'empty', 'not_empty'],
	media: ['empty', 'not_empty']
};

describe('opsFor', () => {
	it('offers exactly the operators of the contract table, with labels', () => {
		for (const type of PROPERTY_TYPES) {
			expect(opsFor(type).map((o) => o.op), type).toEqual(TABLE[type]);
			for (const o of opsFor(type)) {
				expect(o.label.length).toBeGreaterThan(0);
				expect(FILTER_OPS).toContain(o.op);
			}
		}
		expect(opsFor('nope' as PropertyType)).toEqual([]);
	});
	it('isOpAllowed matches the table for every type x operator', () => {
		for (const type of PROPERTY_TYPES) {
			for (const op of FILTER_OPS) expect(isOpAllowed(type, op), `${type} ${op}`).toBe(TABLE[type].includes(op));
		}
		expect(isOpAllowed('text', 'bogus')).toBe(false);
	});
	it('labels read naturally', () => {
		expect(opLabel('number', 'gte')).toBe('\u2265');
		expect(opLabel('select', 'is_any')).toBe('is');
		expect(opLabel('multi_select', 'is_any')).toBe('has any of');
		expect(opLabel('text', 'not_contains')).toBe('does not contain');
		expect(opLabel('text', 'checked')).toBe('checked'); // unknown pair falls back to the operator name
	});
});

describe('valueKind', () => {
	it('says what editor an operator needs', () => {
		expect(valueKind('text', 'contains')).toBe('text');
		expect(valueKind('title', 'is')).toBe('text');
		expect(valueKind('url', 'ends_with')).toBe('text');
		expect(valueKind('text', 'empty')).toBe('none');
		expect(valueKind('text', 'not_empty')).toBe('none');
		expect(valueKind('number', 'gt')).toBe('number');
		expect(valueKind('number', 'empty')).toBe('none');
		expect(valueKind('select', 'is_any')).toBe('options');
		expect(valueKind('multi_select', 'has_all')).toBe('options');
		expect(valueKind('multi_select', 'not_empty')).toBe('none');
		expect(valueKind('date', 'between')).toBe('date');
		expect(valueKind('created_time', 'before')).toBe('date');
		expect(valueKind('last_edited_time', 'on_or_after')).toBe('date');
		expect(valueKind('date', 'empty')).toBe('none');
		expect(valueKind('relation', 'has_any')).toBe('rows');
		expect(valueKind('checkbox', 'checked')).toBe('none');
		expect(valueKind('checklist', 'complete')).toBe('none');
		expect(valueKind('media', 'not_empty')).toBe('none');
		// an operator the type does not have
		expect(valueKind('number', 'contains')).toBe('none');
		expect(hasSecondValue('between')).toBe(true);
		expect(hasSecondValue('is')).toBe(false);
	});
});

describe('defaultFilter / isFilterActive', () => {
	it('every default filter uses an allowed operator and is unfinished until it has a value', () => {
		for (const p of Object.values(PROPS)) {
			const f = defaultFilter(p, 'f1');
			expect(f.id).toBe('f1');
			expect(f.prop).toBe(p.id);
			expect(isOpAllowed(p.type, f.op), p.type).toBe(true);
			const needsValue = valueKind(p.type, f.op) !== 'none';
			expect(isFilterActive(f, p), `${p.type} default`).toBe(!needsValue);
		}
		expect(defaultFilter(PROPS.chk, 'x').op).toBe('checked');
		expect(defaultFilter(PROPS.text, 'x')).toMatchObject({ op: 'contains', value: '' });
	});

	it('knows when a filter can constrain', () => {
		const f = (prop: string, op: FilterOp, value?: Filter['value'], value2?: Filter['value2']): Filter => ({ id: 'f', prop, op, value, value2 });
		expect(isFilterActive(f('text', 'contains', 'x'), PROPS.text)).toBe(true);
		expect(isFilterActive(f('text', 'contains', ''), PROPS.text)).toBe(false);
		expect(isFilterActive(f('text', 'contains'), PROPS.text)).toBe(false);
		expect(isFilterActive(f('text', 'contains', 5 as unknown as string), PROPS.text)).toBe(false);
		expect(isFilterActive(f('text', 'empty'), PROPS.text)).toBe(true);
		expect(isFilterActive(f('num', 'eq', 0), PROPS.num)).toBe(true);
		expect(isFilterActive(f('num', 'eq', '12'), PROPS.num)).toBe(true);
		expect(isFilterActive(f('num', 'eq', 'abc'), PROPS.num)).toBe(false);
		expect(isFilterActive(f('num', 'eq', NaN), PROPS.num)).toBe(false);
		expect(isFilterActive(f('num', 'gt'), PROPS.num)).toBe(false);
		expect(isFilterActive(f('sel', 'is_any', []), PROPS.sel)).toBe(false);
		expect(isFilterActive(f('sel', 'is_any', ['ghost']), PROPS.sel)).toBe(true); // stale ids still filter (they match nothing)
		expect(isFilterActive(f('rel', 'has_any', ['x']), PROPS.rel)).toBe(true);
		expect(isFilterActive(f('date', 'is', '@today'), PROPS.date)).toBe(true);
		expect(isFilterActive(f('date', 'is', '2026-03-04'), PROPS.date)).toBe(true);
		expect(isFilterActive(f('date', 'is', 'tomorrow'), PROPS.date)).toBe(false);
		expect(isFilterActive(f('date', 'between', '2026-03-01'), PROPS.date)).toBe(false);
		expect(isFilterActive(f('date', 'between', '2026-03-01', '@today+2'), PROPS.date)).toBe(true);
		expect(isFilterActive(f('date', 'empty'), PROPS.date)).toBe(true);
		// unknown property, wrong operator
		expect(isFilterActive(f('ghost', 'empty'), undefined)).toBe(false);
		expect(isFilterActive(f('text', 'eq', 1), PROPS.text)).toBe(false);
		expect(isFilterActive(f('chk', 'checked'), PROPS.chk)).toBe(true);
	});

	it('withOp keeps the value only when the new operator can use it', () => {
		const contains: Filter = { id: 'f', prop: 'text', op: 'contains', value: 'abc' };
		expect(withOp(contains, PROPS.text, 'starts_with')).toEqual({ id: 'f', prop: 'text', op: 'starts_with', value: 'abc' });
		expect(withOp(contains, PROPS.text, 'empty')).toEqual({ id: 'f', prop: 'text', op: 'empty' });
		expect(withOp({ id: 'f', prop: 'text', op: 'empty' }, PROPS.text, 'contains')).toMatchObject({ op: 'contains', value: '' });
		expect(withOp(contains, PROPS.text, 'gt' as FilterOp)).toBe(contains); // not allowed: unchanged
		const between: Filter = { id: 'g', prop: 'date', op: 'between', value: '2026-03-01', value2: '2026-03-09' };
		expect(withOp(between, PROPS.date, 'before')).toEqual({ id: 'g', prop: 'date', op: 'before', value: '2026-03-01' });
		expect(withOp({ id: 'g', prop: 'date', op: 'before', value: '2026-03-01' }, PROPS.date, 'between')).toEqual({
			id: 'g',
			prop: 'date',
			op: 'between',
			value: '2026-03-01'
		});
		const any: Filter = { id: 'h', prop: 'multi', op: 'is_any', value: ['o1'] };
		expect(withOp(any, PROPS.multi, 'has_all')).toEqual({ id: 'h', prop: 'multi', op: 'has_all', value: ['o1'] });
	});

	it('value helpers', () => {
		expect(filterNumber(5)).toBe(5);
		expect(filterNumber(' 5.5 ')).toBe(5.5);
		expect(filterNumber('')).toBeNull();
		expect(filterNumber('x')).toBeNull();
		expect(filterNumber(Infinity)).toBeNull();
		expect(filterNumber(null)).toBeNull();
		expect(filterIds(['a', 'b', 'a', ''])).toEqual(['a', 'b']);
		expect(filterIds('a')).toEqual(['a']);
		expect(filterIds(undefined)).toEqual([]);
		expect(filterIds([1, 'x'] as unknown as string[])).toEqual(['x']);
		expect(isDateFilterText('@today-30')).toBe(true);
		expect(isDateFilterText('2026-01-01')).toBe(true);
		expect(isDateFilterText('soon')).toBe(false);
	});
});
