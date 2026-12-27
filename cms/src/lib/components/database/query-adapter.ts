// The ONE place where the store meets the query engine (src/lib/db/query.ts, agent D1): which rows a view shows and in
// which order (filters, in-view search, sorts) and which values a new row gets so that it appears in the view.

import { toIsoDate } from '#lib/db/dates.js';
import { prefillForNewRow, queryRows } from '#lib/db/query.js';
import type { CellValue, DatabaseSchema, RowSummary, View } from '#lib/db/types.js';

/** "Today" in the user's own calendar (the date filters' "@today" resolve against it). */
export const localToday = (): string => toIsoDate(new Date());

/** The rows a view shows, in the order it shows them: filtered, searched (`search`) and sorted. */
export function visibleRowsOf(rows: RowSummary[], schema: DatabaseSchema, view: View, search: string): RowSummary[] {
	return queryRows(schema, view, rows, { today: localToday(), search }).rows;
}

/** Cell values a new row gets so that it appears in the view: from its filters, and from `groupKey` (the group the "new" button belongs to). */
export function newRowDefaultsOf(schema: DatabaseSchema, view: View, groupKey?: string): Record<string, CellValue> {
	return prefillForNewRow(view, schema, groupKey, { today: localToday() });
}
