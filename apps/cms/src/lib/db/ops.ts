// Filter operators per property type: which operators exist, their labels, what kind of value each one takes, and the
// defaults for a new filter. The operator list is THE contract of types.ts (the UI offers exactly these, the server
// rejects others). PURE.

import type { Filter, FilterOp, Property, PropertyType } from './types.js';

/** What the value editor of a filter should be: nothing, text, a number, a date (or "@today+N" token), option ids, row ids. */
export type ValueKind = 'none' | 'text' | 'number' | 'date' | 'options' | 'rows';
export type OpInfo = { op: FilterOp; label: string };

const T = (op: FilterOp, label: string): OpInfo => ({ op, label });
const EMPTY: OpInfo[] = [T('empty', 'is empty'), T('not_empty', 'is not empty')];

const TEXT_OPS: OpInfo[] = [
	T('is', 'is'),
	T('is_not', 'is not'),
	T('contains', 'contains'),
	T('not_contains', 'does not contain'),
	T('starts_with', 'starts with'),
	T('ends_with', 'ends with'),
	...EMPTY
];
const NUMBER_OPS: OpInfo[] = [
	T('eq', '='),
	T('neq', '\u2260'),
	T('gt', '>'),
	T('gte', '\u2265'),
	T('lt', '<'),
	T('lte', '\u2264'),
	...EMPTY
];
const DATE_OPS: OpInfo[] = [
	T('is', 'is'),
	T('before', 'is before'),
	T('after', 'is after'),
	T('on_or_before', 'is on or before'),
	T('on_or_after', 'is on or after'),
	T('between', 'is between'),
	...EMPTY
];

const BY_TYPE: Record<PropertyType, OpInfo[]> = {
	title: TEXT_OPS,
	text: TEXT_OPS,
	url: TEXT_OPS,
	number: NUMBER_OPS,
	select: [T('is_any', 'is'), T('is_none', 'is not'), ...EMPTY],
	multi_select: [T('is_any', 'has any of'), T('is_none', 'has none of'), T('has_all', 'has all of'), ...EMPTY],
	checkbox: [T('checked', 'is checked'), T('unchecked', 'is unchecked')],
	checklist: [T('complete', 'is complete'), T('incomplete', 'is incomplete'), ...EMPTY],
	date: DATE_OPS,
	created_time: DATE_OPS,
	last_edited_time: DATE_OPS,
	relation: [T('has_any', 'has any of'), ...EMPTY],
	media: EMPTY
};

/** The operators of a property type, in display order, with human labels. Unknown types have none. */
export const opsFor = (type: PropertyType): OpInfo[] => BY_TYPE[type] ?? [];

export const isOpAllowed = (type: PropertyType, op: unknown): op is FilterOp => opsFor(type).some((o) => o.op === op);

export const opLabel = (type: PropertyType, op: FilterOp): string => opsFor(type).find((o) => o.op === op)?.label ?? op;

/** The kind of value an operator needs ('none' for empty / checked / ... and for an operator the type does not have). */
export function valueKind(type: PropertyType, op: FilterOp): ValueKind {
	if (!isOpAllowed(type, op) || op === 'empty' || op === 'not_empty') return 'none';
	switch (type) {
		case 'title':
		case 'text':
		case 'url':
			return 'text';
		case 'number':
			return 'number';
		case 'select':
		case 'multi_select':
			return 'options';
		case 'date':
		case 'created_time':
		case 'last_edited_time':
			return 'date';
		case 'relation':
			return 'rows';
		default:
			return 'none';
	}
}

/** `between` is the only operator with a second value (`value2`). */
export const hasSecondValue = (op: FilterOp): boolean => op === 'between';

/** A new filter for a property: its first sensible operator and an empty value (an empty value does not filter yet). */
export function defaultFilter(property: Property, id: string): Filter {
	const base = { id, prop: property.id };
	switch (property.type) {
		case 'title':
		case 'text':
		case 'url':
			return { ...base, op: 'contains', value: '' };
		case 'number':
			return { ...base, op: 'eq' };
		case 'select':
		case 'multi_select':
			return { ...base, op: 'is_any', value: [] };
		case 'checkbox':
			return { ...base, op: 'checked' };
		case 'checklist':
			return { ...base, op: 'incomplete' };
		case 'date':
		case 'created_time':
		case 'last_edited_time':
			return { ...base, op: 'is' };
		case 'relation':
			return { ...base, op: 'has_any', value: [] };
		default:
			return { ...base, op: 'not_empty' };
	}
}

/** Changes the operator of a filter, keeping value / value2 only where the new operator can still use them. */
export function withOp(filter: Filter, property: Property, op: FilterOp): Filter {
	if (!isOpAllowed(property.type, op)) return filter;
	const before = valueKind(property.type, filter.op);
	const after = valueKind(property.type, op);
	const next: Filter = { id: filter.id, prop: filter.prop, op };
	if (after === 'none') return next;
	if (after === before) {
		if (filter.value !== undefined) next.value = filter.value;
		if (hasSecondValue(op) && filter.value2 !== undefined) next.value2 = filter.value2;
		return next;
	}
	return { ...defaultFilter(property, filter.id), prop: filter.prop, op };
}

const TOKEN_RE = /^@today(?:[+-]\d{1,4})?$/i;
const DAY_RE = /^\d{4}-\d{2}-\d{2}/;
/** Is the text something a date filter can resolve (a date text or a relative token)? Syntax only; filter.ts resolves it. */
export const isDateFilterText = (v: unknown): v is string => typeof v === 'string' && (TOKEN_RE.test(v.trim()) || DAY_RE.test(v.trim()));

/** The finite number a number filter value stands for (a number or numeric text), else null. */
export function filterNumber(v: unknown): number | null {
	if (typeof v === 'number') return Number.isFinite(v) ? v : null;
	if (typeof v === 'string' && v.trim() !== '') {
		const n = Number(v);
		return Number.isFinite(n) ? n : null;
	}
	return null;
}

/** The option / row ids of a filter value (a string array, or a single string), without blanks and duplicates. */
export function filterIds(v: unknown): string[] {
	const list = Array.isArray(v) ? v : typeof v === 'string' ? [v] : [];
	return [...new Set(list.filter((x): x is string => typeof x === 'string' && x !== ''))];
}

/**
 * Can this filter constrain anything? False for a missing property, an operator the type does not have, and an empty value
 * (a text filter without text, a number filter without a number, an option filter without options, a date filter without a
 * valid date, `between` without both dates). Inactive filters are IGNORED by the query engine, like an unfinished row of the
 * filter menu.
 */
export function isFilterActive(filter: Filter, property: Property | undefined): boolean {
	if (!property || !filter || !isOpAllowed(property.type, filter.op)) return false;
	switch (valueKind(property.type, filter.op)) {
		case 'none':
			return true;
		case 'text':
			return typeof filter.value === 'string' && filter.value !== '';
		case 'number':
			return filterNumber(filter.value) !== null;
		case 'options':
		case 'rows':
			return filterIds(filter.value).length > 0;
		case 'date':
			return isDateFilterText(filter.value) && (!hasSecondValue(filter.op) || isDateFilterText(filter.value2));
	}
}
