// Pure helpers for rows on the client: normalising cell values, deciding where a row goes, shaping server rows.

import type { CellValue, RowSummary } from '#lib/db/types.js';

/**
 * The form a value takes in a row and on the wire: "nothing" is always null ('', false, [], NaN and undefined all mean
 * empty), so editing a cell to its empty state clears it instead of storing a placeholder.
 */
export function normalizeCell(v: unknown): CellValue {
	if (v === undefined || v === null || v === '' || v === false) return null;
	if (typeof v === 'number') return Number.isFinite(v) ? v : null;
	if (Array.isArray(v)) return v.length === 0 ? null : (v as CellValue);
	if (typeof v === 'string' || v === true) return v;
	return null;
}

export const sameCell = (a: unknown, b: unknown): boolean => JSON.stringify(normalizeCell(a)) === JSON.stringify(normalizeCell(b));

/** Where a new or moved row goes, relative to another row (ids of the FULL, position-ordered list). */
export type Slot = { before: string } | { after: string } | { end: true };

/** The position between two neighbours; either may be missing (start / end of the list). Positions are real numbers. */
export function positionBetween(prev: number | undefined, next: number | undefined): number {
	if (prev === undefined && next === undefined) return 1;
	if (prev === undefined) return next! - 1;
	if (next === undefined) return prev + 1;
	return (prev + next) / 2;
}

/**
 * The position that puts a row at `slot` in `rows` (sorted by position). `movingId` is ignored when it is in the list (a
 * row being moved is not its own neighbour). Null when the anchor row does not exist.
 */
export function slotPosition(rows: readonly Pick<RowSummary, 'id' | 'position'>[], slot: Slot, movingId?: string): number | null {
	const list = movingId ? rows.filter((r) => r.id !== movingId) : rows;
	if ('end' in slot) return positionBetween(list[list.length - 1]?.position, undefined);
	const anchor = 'before' in slot ? slot.before : slot.after;
	const i = list.findIndex((r) => r.id === anchor);
	if (i === -1) return null;
	return 'before' in slot ? positionBetween(list[i - 1]?.position, list[i]!.position) : positionBetween(list[i]!.position, list[i + 1]?.position);
}

/** `rows` with `row` added in position order (ties keep creation order). Returns a new array. */
export function insertSorted(rows: readonly RowSummary[], row: RowSummary): RowSummary[] {
	let at = rows.length;
	while (at > 0 && rows[at - 1]!.position > row.position) at--;
	return [...rows.slice(0, at), row, ...rows.slice(at)];
}

/** Any row the server sends: a light row, a full row, or the older shape (props typed loosely, a body, no `has_content`). */
export type RowLike = {
	id: string;
	page_id: string;
	position: number;
	created_at: number;
	updated_at: number;
	props?: Record<string, unknown>;
	content?: unknown;
	icon?: string | null;
	cover?: string | null;
	has_content?: boolean;
	issue_key?: string | null;
	sprint_id?: string | null;
};

/** A row as the store keeps it: no body, `has_content` always set. Accepts light rows, full rows and the old row shape. */
export function toSummary(r: RowLike): RowSummary {
	return {
		id: r.id,
		page_id: r.page_id,
		props: (r.props ?? {}) as RowSummary['props'],
		position: r.position,
		created_at: r.created_at,
		updated_at: r.updated_at,
		icon: r.icon ?? null,
		cover: r.cover ?? null,
		has_content: r.has_content ?? (r.content !== undefined && r.content !== null),
		issue_key: r.issue_key ?? null,
		sprint_id: r.sprint_id ?? null
	};
}

/** Whether a fetched row can replace the local object without anyone noticing (same data), so the screen is not redrawn for nothing. */
export function sameRow(a: RowSummary, b: RowSummary): boolean {
	return (
		a.updated_at === b.updated_at &&
		a.position === b.position &&
		a.icon === b.icon &&
		a.cover === b.cover &&
		a.has_content === b.has_content &&
		(a.issue_key ?? null) === (b.issue_key ?? null) &&
		(a.sprint_id ?? null) === (b.sprint_id ?? null) &&
		JSON.stringify(a.props) === JSON.stringify(b.props)
	);
}
