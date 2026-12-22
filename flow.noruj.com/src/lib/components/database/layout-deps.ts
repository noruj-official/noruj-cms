// What a layout needs from the database, and the pure step that makes sure it is there when a view changes layout.
//
//   board     groups its cards by a property: a select one (an existing one is kept; none -> "Status" with To do / In progress / Done)
//   calendar  places rows on a date property (an existing date one is kept; none -> "Date")
//   table, gallery, list   need nothing
//
// Nothing is deleted: a view keeps the settings of the layouts it used before, so switching back and forth is lossless.
// The function never mutates its arguments and, given the same ids, always returns the same result (the store replays
// edits on top of a newer saved schema, so a layout change must not invent different ids every time).

import type { Color, DatabaseSchema, Property, SelectOption, View, ViewType } from '#lib/db/types.js';
import { clone, newId, uniqueName } from './schema-ops.js';

/** Property types a board can group by (types.ts: "select, multi_select, checkbox or date"). */
const BOARD_GROUPABLE = new Set(['select', 'multi_select', 'checkbox', 'date']);

export type LayoutResult = {
	schema: DatabaseSchema;
	view: View;
	/** Properties that had to be created for the layout (empty when the database already had what it needs). */
	created: Property[];
};

/** What the layout needs, in words (shown next to the layout picker). */
export const LAYOUT_NEEDS: Record<ViewType, string | null> = {
	table: null,
	list: null,
	gallery: null,
	board: 'a Select property to group the cards by',
	calendar: 'a Date property to place the rows on'
};

const STATUS_OPTIONS: [string, Color][] = [
	['To do', 'gray'],
	['In progress', 'blue'],
	['Done', 'green']
];

/**
 * `view` as a `type` view, with the properties that layout depends on. `makeId` supplies ids for a created property and
 * its options (pass `idSequence([...])` to make the result reproducible).
 */
export function applyLayout(schema: DatabaseSchema, view: View, type: ViewType, makeId: () => string = newId): LayoutResult {
	const s = clone(schema);
	const v = clone(view);
	const created: Property[] = [];
	v.type = type;

	const create = (name: string, type: Property['type'], options?: [string, Color][]) => {
		let id = makeId();
		while (s.properties.some((p) => p.id === id)) id = makeId();
		const p: Property = { id, name: uniqueName(name, s.properties.map((x) => x.name), 100), type };
		if (options) p.options = options.map(([optName, color]): SelectOption => ({ id: makeId(), name: optName, color }));
		s.properties.push(p);
		created.push(p);
		return p;
	};

	if (type === 'board') {
		const current = v.groupBy ? s.properties.find((p) => p.id === v.groupBy) : undefined;
		if (!current || !BOARD_GROUPABLE.has(current.type)) {
			const select = s.properties.find((p) => p.type === 'select');
			v.groupBy = (select ?? create('Status', 'select', STATUS_OPTIONS)).id;
			delete v.groupOrder; // a group order belongs to the property it was made for
			delete v.groupHidden;
			delete v.dateGroup;
		}
	} else if (type === 'calendar') {
		const current = v.dateProp ? s.properties.find((p) => p.id === v.dateProp) : undefined;
		if (current?.type !== 'date') {
			const date = s.properties.find((p) => p.type === 'date') ?? create('Date', 'date');
			v.dateProp = date.id;
		}
	}
	return { schema: s, view: v, created };
}

/** The view that would exist after `applyLayout`, for a view that does not exist yet (a fresh one with defaults). */
export function newViewFor(schema: DatabaseSchema, id: string, name: string, type: ViewType, makeId: () => string = newId): LayoutResult {
	return applyLayout(schema, { id, name, type: 'table' }, type, makeId);
}
