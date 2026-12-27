// The view query: filter -> in-view search -> sort -> (optional) groups, plus the pre-fill of a new row. PURE; never throws.
// `queryRows` is what the client store calls for every layout; the pieces live in filter.ts / sort.ts / group.ts.

import type { CellValue, DatabaseSchema, Filter, FilterGroup, Property, View } from './types.js';
import { addDays } from './dates.js';
import { resolveDateToken } from './dates.js';
import { compileFilter, isFilterGroup } from './filter.js';
import { groupProperty, groupRows, groupValueFor } from './group.js';
import type { Group, GroupCtx } from './group.js';
import { filterIds, filterNumber, isFilterActive } from './ops.js';
import { sortRows } from './sort.js';
import { foldText, isComputedType, liveIds, valueToText } from './values.js';
import type { RowLike, ValueCtx } from './values.js';

export type QueryCtx = {
	/** the user's current day, "YYYY-MM-DD" (resolves "@today" in filters and relative groups) */
	today: string;
	/** in-view search text: every word must appear somewhere in the row (title and ALL properties, hidden ones included) */
	search?: string;
	locale?: string;
	firstDay?: number;
	/** titles of linked rows, so a relation cell is searchable by the linked row's title */
	relationTitle?: ValueCtx['relationTitle'];
};
export type QueryResult<R> = {
	/** filtered, searched and sorted rows, in display order */
	rows: R[];
	/** the same rows split into groups (a multi_select row appears in each of its groups); null when the view does not group */
	groups: Group<R>[] | null;
	/** rows in the database */
	total: number;
	/** rows that passed the filter and the search (= rows.length) */
	matched: number;
};
type Schema = Pick<DatabaseSchema, 'properties'>;

const MAX_WORDS = 10;
const MAX_WORD_CHARS = 64;
const MAX_HAYSTACK = 20_000;

/** The words of a search text: folded, de-duplicated, bounded. A row must contain every one. */
export function searchWords(input: string | undefined | null): string[] {
	if (typeof input !== 'string') return [];
	const words = foldText(input).split(/\s+/).filter(Boolean);
	return [...new Set(words.map((w) => w.slice(0, MAX_WORD_CHARS)))].slice(0, MAX_WORDS);
}

/** Folded text of a row for searching: every property's plain text (title included, hidden properties included, computed times left out). */
export function rowSearchText(schema: Schema, row: RowLike, ctx?: ValueCtx): string {
	const parts: string[] = [];
	for (const p of schema?.properties ?? []) {
		if (isComputedType(p.type)) continue;
		const text = valueToText(p, row.props?.[p.id], ctx);
		if (text) parts.push(text);
	}
	return foldText(parts.join('\n')).slice(0, MAX_HAYSTACK);
}

export function queryRows<R extends RowLike>(schema: Schema, view: View | undefined | null, rows: readonly R[], ctx: QueryCtx): QueryResult<R> {
	const total = rows?.length ?? 0;
	const v = (view ?? {}) as View;
	const keep = compileFilter(v.filter, schema, { today: ctx?.today ?? '' });
	let list = (rows ?? []).filter((row) => keep(row));
	const words = searchWords(ctx?.search);
	if (words.length > 0) {
		const vctx: ValueCtx = { relationTitle: ctx.relationTitle, locale: ctx.locale };
		list = list.filter((row) => {
			const hay = rowSearchText(schema, row, vctx);
			return words.every((w) => hay.includes(w));
		});
	}
	const sorted = sortRows(list, v.sorts, schema);
	const groupCtx: GroupCtx = { today: ctx?.today ?? '', locale: ctx?.locale, firstDay: ctx?.firstDay };
	const groups = groupProperty(v, schema) ? groupRows(sorted, v, schema, groupCtx) : null;
	return { rows: sorted, groups, total, matched: sorted.length };
}

// ------------------------------------------------------------------------------------------------ pre-fill
type Props = Record<string, CellValue>;

/** The value a filter condition asks for, when one value satisfies it by itself; undefined otherwise. */
function derive(f: Filter, property: Property, today: string | undefined): CellValue | undefined {
	if (isComputedType(property.type) || !isFilterActive(f, property)) return undefined;
	switch (property.type) {
		case 'title':
		case 'text':
		case 'url':
			return f.op === 'is' || f.op === 'contains' || f.op === 'starts_with' || f.op === 'ends_with' ? (f.value as string) : undefined;
		case 'number':
			return f.op === 'eq' ? (filterNumber(f.value) as number) : undefined;
		case 'select': {
			const ids = filterIds(f.value);
			return f.op === 'is_any' && ids.length === 1 && liveIds(property, ids[0]).length === 1 ? ids[0] : undefined;
		}
		case 'multi_select': {
			const ids = filterIds(f.value);
			if (f.op === 'is_any' && ids.length === 1 && liveIds(property, ids).length === 1) return [ids[0]];
			if (f.op === 'has_all' && ids.length > 0 && liveIds(property, ids).length === ids.length) return ids;
			return undefined;
		}
		case 'checkbox':
			return f.op === 'checked' ? true : undefined;
		case 'date': {
			const d1 = resolveDateToken(f.value, today ?? '');
			if (d1 === null) return undefined;
			switch (f.op) {
				case 'is':
				case 'on_or_before':
				case 'on_or_after':
					return d1;
				case 'before':
					return addDays(d1, -1) || undefined;
				case 'after':
					return addDays(d1, 1) || undefined;
				case 'between': {
					const d2 = resolveDateToken(f.value2, today ?? '');
					return d2 === null ? undefined : d1 < d2 ? d1 : d2;
				}
			}
			return undefined;
		}
		case 'relation': {
			const ids = filterIds(f.value);
			return f.op === 'has_any' && ids.length === 1 ? [ids[0].toLowerCase()] : undefined;
		}
		default:
			return undefined;
	}
}

/**
 * Cell values for a NEW row so that it satisfies the view's filters where one value can: is_any with ONE option (select,
 * multi_select), has_all (multi_select), checked, eq (number), is / contains / starts_with / ends_with (text: the typed text),
 * date is / on_or_* / before / after (the day, "@today" tokens need `ctx.today`) / between (its start), has_any with one row.
 * Only conditions that are ANDed from the top (also inside nested AND groups) count: nothing is taken from an OR group, and a
 * property constrained twice with different values gets no value. Never sets computed properties.
 */
export function prefillFromFilters(view: View | undefined | null, schema: Schema, ctx?: { today?: string }): Props {
	const root = view?.filter;
	if (!root || root.op !== 'and') return {};
	const props = new Map<string, Property>();
	for (const p of schema?.properties ?? []) props.set(p.id, p);
	const out: Props = {};
	const clash = new Set<string>();
	const visit = (g: FilterGroup, depth: number) => {
		if (depth > 8) return;
		for (const item of g.items) {
			if (isFilterGroup(item)) {
				if (item.op === 'and') visit(item, depth + 1);
				continue;
			}
			const property = props.get(item?.prop);
			if (!property) continue;
			const value = derive(item, property, ctx?.today);
			if (value === undefined) continue;
			if (property.id in out && JSON.stringify(out[property.id]) !== JSON.stringify(value)) clash.add(property.id);
			else out[property.id] = value;
		}
	};
	visit(root, 0);
	for (const id of clash) delete out[id];
	return out;
}

/**
 * Cell values that put a new row into the group `groupKey` of the view (select -> the option, multi_select -> [option],
 * checkbox "true" -> true, a date bucket -> a date in it; relative buckets need `ctx.today`). `{}` for "none", an unknown key
 * or a view that does not group.
 */
export function prefillFromGroup(view: View | undefined | null, schema: Schema, groupKey: string, ctx?: { today?: string }): Props {
	if (!view) return {};
	const property = groupProperty(view, schema);
	if (!property) return {};
	const value = groupValueFor(view, property, groupKey, ctx);
	return value === null || value === undefined ? {} : { [property.id]: value };
}

/** prefillFromFilters + prefillFromGroup (the group wins when both set the same property): the props of a "new row" action. */
export function prefillForNewRow(view: View | undefined | null, schema: Schema, groupKey?: string, ctx?: { today?: string }): Props {
	return { ...prefillFromFilters(view, schema, ctx), ...(groupKey === undefined ? {} : prefillFromGroup(view, schema, groupKey, ctx)) };
}
