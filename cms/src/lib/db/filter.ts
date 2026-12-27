// Filter evaluation (nested AND / OR) with the exact operator semantics of the table in types.ts. PURE; never throws.
//
// How a row is compared (every rule below is tested):
//   * An UNFINISHED condition (no text / number / option / date yet, an operator the type does not have, a property that no
//     longer exists, a date token that does not resolve) is IGNORED: it constrains nothing. A group with no usable
//     conditions matches every row; so does an absent filter. (`isFilterActive` in ops.ts is the one definition.)
//   * Text (title / text / url): case-insensitive and Unicode-folded (NFKC) on both sides. is / contains / starts_with /
//     ends_with need a non-empty cell value to match; is_not and not_contains also match EMPTY cells.
//   * Number: eq, gt, gte, lt, lte never match an empty cell; neq matches it.
//   * select: is_any = the cell holds one of the ids; is_none = it does not (empty cells included). multi_select: is_any =
//     at least one; is_none = none of them (empty included); has_all = every listed id. Stale ids (options that no longer
//     exist) in a CELL are ignored; stale ids in the FILTER simply match nothing.
//   * checkbox: checked / unchecked (unchecked = anything but true). checklist: complete = at least one item and all done;
//     incomplete = at least one item and not all done; a checklist without items is only `empty`.
//   * Dates work on whole DAYS of the local calendar (times are ignored). A cell covers [start day, end day] (a single date
//     is one day; created / last-edited time is the day of the row timestamp). With D the filter day:
//       is          start <= D <= end          (the range covers D)
//       before      end < D                    (entirely before)        after        start > D   (entirely after)
//       on_or_before  start <= D  (= before OR is)                     on_or_after  end >= D    (= after OR is)
//       between D1..D2 (inclusive, either order)  the range overlaps [D1, D2]
//     An empty cell matches none of these, only `empty`. D comes from "YYYY-MM-DD" or "@today", "@today+N", "@today-N".
//   * relation: has_any = the cell links at least one of the ids. media: only empty / not_empty.
//   * `empty` means: absent, null, "", [], false, an invalid date, or only stale option ids (see values.ts isEmpty).
//
// Also: small immutable helpers to build and edit the filter tree (used by the filter menu and the store).

import { LIMITS } from './types.js';
import type { FilterGroup, Filter, Property } from './types.js';
import { dayOfTimestamp, dayPart, parseDateValue, resolveDateToken } from './dates.js';
import { filterIds, filterNumber, isFilterActive, isOpAllowed } from './ops.js';
import { cleanValue, foldText, isComputedType, rowValue } from './values.js';
import type { RowLike } from './values.js';

export type FilterCtx = { today: string };
type Schema = { properties: readonly Property[] };
type Pred = (row: RowLike) => boolean;
export type FilterNode = Filter | FilterGroup;

const MAX_DEPTH = 8; // evaluation guard only; the contract allows 3
const always: Pred = () => true;

export const isFilterGroup = (node: unknown): node is FilterGroup =>
	!!node && typeof node === 'object' && Array.isArray((node as FilterGroup).items);

function dayBounds(property: Property, row: RowLike): [string, string] | null {
	const v = rowValue(property, row);
	if (isComputedType(property.type)) {
		const day = dayOfTimestamp(v as number);
		return day ? [day, day] : null;
	}
	const p = parseDateValue(v);
	return p ? [dayPart(p.start), dayPart(p.end ?? p.start)] : null;
}

function compileLeaf(f: Filter, property: Property | undefined, today: string): Pred | null {
	if (!property || !isFilterActive(f, property)) return null;
	const op = f.op;
	const get = (row: RowLike) => rowValue(property, row);
	const live = new Set((property.options ?? []).map((o) => o.id));

	switch (property.type) {
		case 'title':
		case 'text':
		case 'url': {
			const text = (row: RowLike): string => {
				const v = get(row);
				return typeof v === 'string' ? v : '';
			};
			if (op === 'empty') return (row) => text(row) === '';
			if (op === 'not_empty') return (row) => text(row) !== '';
			const q = foldText(f.value as string);
			switch (op) {
				case 'is':
					return (row) => foldText(text(row)) === q;
				case 'is_not':
					return (row) => foldText(text(row)) !== q;
				case 'contains':
					return (row) => foldText(text(row)).includes(q);
				case 'not_contains':
					return (row) => !foldText(text(row)).includes(q);
				case 'starts_with':
					return (row) => foldText(text(row)).startsWith(q);
				case 'ends_with':
					return (row) => foldText(text(row)).endsWith(q);
			}
			return null;
		}
		case 'number': {
			const num = (row: RowLike): number | null => {
				const v = get(row);
				return typeof v === 'number' && Number.isFinite(v) ? v : null;
			};
			if (op === 'empty') return (row) => num(row) === null;
			if (op === 'not_empty') return (row) => num(row) !== null;
			const x = filterNumber(f.value) as number;
			switch (op) {
				case 'eq':
					return (row) => num(row) === x;
				case 'neq':
					return (row) => num(row) !== x;
				case 'gt':
					return (row) => {
						const n = num(row);
						return n !== null && n > x;
					};
				case 'gte':
					return (row) => {
						const n = num(row);
						return n !== null && n >= x;
					};
				case 'lt':
					return (row) => {
						const n = num(row);
						return n !== null && n < x;
					};
				case 'lte':
					return (row) => {
						const n = num(row);
						return n !== null && n <= x;
					};
			}
			return null;
		}
		case 'select': {
			const cell = (row: RowLike): string | null => {
				const v = get(row);
				return typeof v === 'string' && live.has(v) ? v : null;
			};
			if (op === 'empty') return (row) => cell(row) === null;
			if (op === 'not_empty') return (row) => cell(row) !== null;
			const set = new Set(filterIds(f.value));
			if (op === 'is_any') return (row) => {
				const c = cell(row);
				return c !== null && set.has(c);
			};
			if (op === 'is_none') return (row) => {
				const c = cell(row);
				return c === null || !set.has(c);
			};
			return null;
		}
		case 'multi_select': {
			const cell = (row: RowLike): string[] => {
				const v = get(row);
				return Array.isArray(v) ? (v as unknown[]).filter((id): id is string => typeof id === 'string' && live.has(id)) : [];
			};
			if (op === 'empty') return (row) => cell(row).length === 0;
			if (op === 'not_empty') return (row) => cell(row).length > 0;
			const ids = filterIds(f.value);
			const set = new Set(ids);
			if (op === 'is_any') return (row) => cell(row).some((id) => set.has(id));
			if (op === 'is_none') return (row) => !cell(row).some((id) => set.has(id));
			if (op === 'has_all') return (row) => {
				const c = cell(row);
				return ids.every((id) => c.includes(id));
			};
			return null;
		}
		case 'checkbox':
			if (op === 'checked') return (row) => get(row) === true;
			if (op === 'unchecked') return (row) => get(row) !== true;
			return null;
		case 'checklist': {
			const items = (row: RowLike) => (cleanValue(property, get(row)) as { done: boolean }[] | null) ?? [];
			switch (op) {
				case 'empty':
					return (row) => items(row).length === 0;
				case 'not_empty':
					return (row) => items(row).length > 0;
				case 'complete':
					return (row) => {
						const list = items(row);
						return list.length > 0 && list.every((i) => i.done);
					};
				case 'incomplete':
					return (row) => {
						const list = items(row);
						return list.length > 0 && list.some((i) => !i.done);
					};
			}
			return null;
		}
		case 'date':
		case 'created_time':
		case 'last_edited_time': {
			if (op === 'empty') return (row) => dayBounds(property, row) === null;
			if (op === 'not_empty') return (row) => dayBounds(property, row) !== null;
			let d1 = resolveDateToken(f.value, today);
			if (d1 === null) return null;
			if (op === 'between') {
				let d2 = resolveDateToken(f.value2, today);
				if (d2 === null) return null;
				if (d2 < d1) [d1, d2] = [d2, d1];
				const lo = d1;
				const hi = d2;
				return (row) => {
					const b = dayBounds(property, row);
					return b !== null && b[0] <= hi && b[1] >= lo;
				};
			}
			const d = d1;
			switch (op) {
				case 'is':
					return (row) => {
						const b = dayBounds(property, row);
						return b !== null && b[0] <= d && d <= b[1];
					};
				case 'before':
					return (row) => {
						const b = dayBounds(property, row);
						return b !== null && b[1] < d;
					};
				case 'after':
					return (row) => {
						const b = dayBounds(property, row);
						return b !== null && b[0] > d;
					};
				case 'on_or_before':
					return (row) => {
						const b = dayBounds(property, row);
						return b !== null && b[0] <= d;
					};
				case 'on_or_after':
					return (row) => {
						const b = dayBounds(property, row);
						return b !== null && b[1] >= d;
					};
			}
			return null;
		}
		case 'relation': {
			const cell = (row: RowLike): string[] => {
				const v = get(row);
				return Array.isArray(v) ? (v as unknown[]).filter((id): id is string => typeof id === 'string' && id !== '') : [];
			};
			if (op === 'empty') return (row) => cell(row).length === 0;
			if (op === 'not_empty') return (row) => cell(row).length > 0;
			if (op === 'has_any') {
				const set = new Set(filterIds(f.value).map((id) => id.toLowerCase()));
				return (row) => cell(row).some((id) => set.has(id.toLowerCase()));
			}
			return null;
		}
		case 'media': {
			const count = (row: RowLike): number => {
				const v = get(row);
				return Array.isArray(v) ? v.length : 0;
			};
			if (op === 'empty') return (row) => count(row) === 0;
			if (op === 'not_empty') return (row) => count(row) > 0;
			return null;
		}
		default:
			return null;
	}
}

function compileNode(node: unknown, props: Map<string, Property>, today: string, depth: number): Pred | null {
	if (!node || typeof node !== 'object' || depth > MAX_DEPTH) return null;
	if (isFilterGroup(node)) {
		const preds: Pred[] = [];
		for (const item of node.items) {
			const p = compileNode(item, props, today, depth + 1);
			if (p) preds.push(p);
		}
		if (preds.length === 0) return null;
		if (preds.length === 1) return preds[0];
		if (node.op === 'or') {
			return (row) => {
				for (const p of preds) if (p(row)) return true;
				return false;
			};
		}
		return (row) => {
			for (const p of preds) if (!p(row)) return false;
			return true;
		};
	}
	const f = node as Filter;
	return compileLeaf(f, typeof f.prop === 'string' ? props.get(f.prop) : undefined, today);
}

/**
 * Compiles a filter once into a row predicate (use this when testing many rows: property lookups, option sets and date
 * tokens are resolved a single time). An absent / empty / fully unfinished filter gives a predicate that matches every row.
 */
export function compileFilter(group: FilterGroup | undefined | null, schema: Schema, ctx: FilterCtx): (row: RowLike) => boolean {
	if (!group) return always;
	const props = new Map<string, Property>();
	for (const p of schema?.properties ?? []) props.set(p.id, p);
	try {
		return compileNode(group, props, ctx?.today ?? '', 0) ?? always;
	} catch {
		return always;
	}
}

/** Does the row satisfy the filter? (See the header for the exact semantics.) */
export const evaluateFilter = (group: FilterGroup | undefined | null, row: RowLike, schema: Schema, ctx: FilterCtx): boolean =>
	compileFilter(group, schema, ctx)(row);

/** Does the filter (any condition at all, anywhere in the tree) constrain the rows? */
export function hasActiveFilter(group: FilterGroup | undefined | null, schema: Schema): boolean {
	if (!group) return false;
	const props = new Map<string, Property>();
	for (const p of schema?.properties ?? []) props.set(p.id, p);
	const walk = (node: unknown, depth: number): boolean => {
		if (!node || typeof node !== 'object' || depth > MAX_DEPTH) return false;
		if (isFilterGroup(node)) return node.items.some((i) => walk(i, depth + 1));
		const f = node as Filter;
		return isFilterActive(f, props.get(f.prop));
	};
	return walk(group, 0);
}

// -------------------------------------------------------------------------------------- tree editing (immutable)
export const newFilterGroup = (id: string, op: 'and' | 'or' = 'and'): FilterGroup => ({ id, op, items: [] });

/** Number of conditions (leaf filters) in the tree. */
export function countFilters(group: FilterGroup | undefined | null): number {
	if (!group) return 0;
	let n = 0;
	for (const item of group.items) n += isFilterGroup(item) ? countFilters(item) : 1;
	return n;
}

/** Nesting depth: a group without sub-groups is 1. */
export function filterDepth(group: FilterGroup | undefined | null): number {
	if (!group) return 0;
	let d = 0;
	for (const item of group.items) if (isFilterGroup(item)) d = Math.max(d, filterDepth(item));
	return d + 1;
}

export function findFilterNode(group: FilterGroup | undefined | null, id: string): FilterNode | undefined {
	if (!group) return undefined;
	if (group.id === id) return group;
	for (const item of group.items) {
		if (isFilterGroup(item)) {
			const hit = findFilterNode(item, id);
			if (hit) return hit;
		} else if (item.id === id) return item;
	}
	return undefined;
}

/** Replaces (fn returns a node) or removes (fn returns null) the node with that id; every other node is shared, not copied. */
export function updateFilterNode(group: FilterGroup, id: string, fn: (node: FilterNode) => FilterNode | null): FilterGroup {
	let changed = false;
	const items: FilterNode[] = [];
	for (const item of group.items) {
		let next: FilterNode | null = item;
		if (item.id === id) next = fn(item);
		else if (isFilterGroup(item)) next = updateFilterNode(item, id, fn);
		if (next !== item) changed = true;
		if (next) items.push(next);
	}
	return changed ? { ...group, items } : group;
}

/**
 * Adds a node at the end of the group `parentId` (the root when omitted). Returns the same group when the id is unknown or
 * the result would break the limits (<= 50 conditions, depth <= 3).
 */
export function addFilterNode(group: FilterGroup, node: FilterNode, parentId: string = group.id): FilterGroup {
	let found = false;
	const walk = (g: FilterGroup): FilterGroup => {
		if (g.id === parentId) {
			found = true;
			return { ...g, items: [...g.items, node] };
		}
		let changed = false;
		const items = g.items.map((item) => {
			if (!isFilterGroup(item)) return item;
			const next = walk(item);
			if (next !== item) changed = true;
			return next;
		});
		return changed ? { ...g, items } : g;
	};
	const next = walk(group);
	if (!found || countFilters(next) > LIMITS.filters || filterDepth(next) > LIMITS.filterDepth) return group;
	return next;
}

/**
 * Removes every condition whose property is gone or whose operator the property type does not have, and the sub-groups that
 * end up empty. The root group always stays. Returns the same object when nothing had to go.
 */
export function pruneFilterGroup(group: FilterGroup, schema: Schema): FilterGroup {
	const props = new Map<string, Property>();
	for (const p of schema?.properties ?? []) props.set(p.id, p);
	const walk = (g: FilterGroup, root: boolean): FilterGroup | null => {
		let changed = false;
		const items: FilterNode[] = [];
		for (const item of g.items) {
			if (isFilterGroup(item)) {
				const next = walk(item, false);
				if (next !== item) changed = true;
				if (next) items.push(next);
			} else {
				const p = props.get(item.prop);
				if (p && isOpAllowed(p.type, item.op)) items.push(item);
				else changed = true;
			}
		}
		if (!root && items.length === 0) return null;
		return changed ? { ...g, items } : g;
	};
	return walk(group, true) ?? { ...group, items: [] };
}
