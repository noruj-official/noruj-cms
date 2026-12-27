// Stable multi-level sorting of rows. PURE; never throws; never changes the input array.
//
// Order of one level: ascending by `compareValues` (values.ts) with EMPTY cells last; descending reverses only the cells
// that have a value, so empty cells stay last in both directions. Rows that tie on every level keep their input order
// (the store passes rows in position order, so that is the manual order). Sorts that name an unknown property, repeat a
// property or exceed LIMITS.sorts are ignored.

import { LIMITS } from './types.js';
import type { Property, Sort } from './types.js';
import { compareKeys, rowValue, sortKey } from './values.js';
import type { RowLike, SortKey } from './values.js';

type Schema = { properties: readonly Property[] };

/** The sorts that will actually be applied (known property, first use of each property, at most LIMITS.sorts). */
export function effectiveSorts(sorts: readonly Sort[] | undefined | null, schema: Schema): { property: Property; desc: boolean }[] {
	const out: { property: Property; desc: boolean }[] = [];
	if (!Array.isArray(sorts)) return out;
	const seen = new Set<string>();
	for (const s of sorts) {
		if (out.length >= LIMITS.sorts) break;
		if (!s || typeof s.prop !== 'string' || seen.has(s.prop)) continue;
		const property = schema?.properties?.find((p) => p.id === s.prop);
		if (!property) continue;
		seen.add(s.prop);
		out.push({ property, desc: s.dir === 'desc' });
	}
	return out;
}

/** A sorted COPY of `rows`. With no usable sorts it is a copy in the input order. */
export function sortRows<R extends RowLike>(rows: readonly R[], sorts: readonly Sort[] | undefined | null, schema: Schema): R[] {
	const levels = effectiveSorts(sorts, schema);
	if (levels.length === 0 || rows.length < 2) return rows.slice();
	const keys: SortKey[][] = levels.map(({ property }) => rows.map((row) => sortKey(property, rowValue(property, row))));
	const index = Array.from(rows, (_, i) => i);
	index.sort((a, b) => {
		for (let l = 0; l < levels.length; l++) {
			const ka = keys[l][a];
			const kb = keys[l][b];
			let c = compareKeys(ka, kb);
			if (c !== 0) {
				if (levels[l].desc && !ka.empty && !kb.empty) c = -c;
				return c;
			}
		}
		return a - b; // stable
	});
	return index.map((i) => rows[i]);
}
