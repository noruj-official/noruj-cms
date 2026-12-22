// Pure helpers of the board layout: column order, where a dragged card or column lands, keyboard navigation and card sizes.
// No DOM and no store in here, so every rule can be unit-tested (helpers.test.ts).

import type { Slot } from '../row-ops.js';

/** The key of the "No value" column (same as NONE_KEY in #lib/db/group.js). */
export const NONE = 'none';

/**
 * The form a column order is saved in. "none" is last by default (the grouping puts it there unless the order names it), so a
 * trailing "none" is left out: options added later then still come before it.
 */
export function normalizeGroupOrder(keys: readonly string[]): string[] {
	const out = [...new Set(keys)];
	if (out[out.length - 1] === NONE) out.pop();
	return out;
}

/** `order` with `key` moved in front of `before` (null / unknown = to the end). Returns a new list; unknown `key` = unchanged copy. */
export function moveKeyBefore(order: readonly string[], key: string, before: string | null): string[] {
	if (!order.includes(key)) return [...order];
	const rest = order.filter((k) => k !== key);
	const at = before === null ? -1 : rest.indexOf(before);
	if (at < 0) rest.push(key);
	else rest.splice(at, 0, key);
	return rest;
}

/**
 * The full column order after `key` moves one visible column to the left (-1) or right (1). `all` holds every column (hidden
 * ones too), `visible` the ones on screen: the key jumps over its visible neighbour, hidden columns keep their places.
 * null when it is already at that end (or unknown).
 */
export function shiftKey(all: readonly string[], visible: readonly string[], key: string, dir: -1 | 1): string[] | null {
	const i = visible.indexOf(key);
	const neighbour = visible[i + dir];
	if (i < 0 || neighbour === undefined || !all.includes(key) || !all.includes(neighbour)) return null;
	const rest = all.filter((k) => k !== key);
	const at = rest.indexOf(neighbour);
	rest.splice(dir < 0 ? at : at + 1, 0, key);
	return rest;
}

/**
 * The full column order after `key` is dropped at insertion slot `index` of the visible columns (0 = before the first, n = after
 * the last; the slot counts the dragged column itself). null when nothing changes.
 */
export function reorderToIndex(all: readonly string[], visible: readonly string[], key: string, index: number): string[] | null {
	const from = visible.indexOf(key);
	if (from < 0 || !all.includes(key)) return null;
	const slot = Math.max(0, Math.min(visible.length, index));
	const to = slot > from ? slot - 1 : slot; // the place among the others once the dragged column is lifted out
	if (to === from) return null;
	const others = visible.filter((k) => k !== key);
	const beforeKey = others[to];
	if (beforeKey !== undefined) return moveKeyBefore(all, key, beforeKey);
	const last = others[others.length - 1];
	if (last === undefined) return null;
	const rest = all.filter((k) => k !== key);
	rest.splice(rest.indexOf(last) + 1, 0, key);
	return rest;
}

/** How many of the (sorted) midpoints lie before `pos`: the insertion slot of a pointer at `pos` among cards / columns. */
export function insertionIndex(mids: readonly number[], pos: number): number {
	let n = 0;
	for (const m of mids) if (m < pos) n++;
	return n;
}

/** Dropping `movingId` at slot `index` of a column whose cards are `ids` would leave it where it is. */
export function isNoopDrop(ids: readonly string[], index: number, movingId: string): boolean {
	const at = ids.indexOf(movingId);
	return at >= 0 && (index === at || index === at + 1);
}

/** The row-order slot that matches insertion slot `index` of a column holding `ids`; null for an empty column (the order is left alone). */
export function cardSlot(ids: readonly string[], index: number, movingId: string): Slot | null {
	const at = Math.max(0, Math.min(ids.length, index));
	const before = ids.slice(at).find((id) => id !== movingId);
	if (before !== undefined) return { before };
	const after = ids
		.slice(0, at)
		.reverse()
		.find((id) => id !== movingId);
	return after !== undefined ? { after } : null;
}

// ------------------------------------------------------------------------------------------------ keyboard navigation
export type NavColumn = { key: string; ids: readonly string[] };
/** `id` null = the column itself has the focus. */
export type NavPos = { key: string; id: string | null };
export type NavDir = 'up' | 'down' | 'left' | 'right';

/** Where an arrow key moves focus: up / down along the cards (the column itself above the first card), left / right between columns (same height, clamped). null = stay. */
export function navigate(columns: readonly NavColumn[], from: NavPos, dir: NavDir): NavPos | null {
	const ci = columns.findIndex((c) => c.key === from.key);
	if (ci < 0) return null;
	const col = columns[ci]!;
	const at = from.id === null ? -1 : col.ids.indexOf(from.id);
	if (dir === 'up') {
		if (from.id === null) return null;
		return at > 0 ? { key: col.key, id: col.ids[at - 1]! } : { key: col.key, id: null };
	}
	if (dir === 'down') {
		const next = col.ids[at + 1];
		return next === undefined ? null : { key: col.key, id: next };
	}
	const target = columns[ci + (dir === 'left' ? -1 : 1)];
	if (!target) return null;
	if (from.id === null || target.ids.length === 0) return { key: target.key, id: null };
	return { key: target.key, id: target.ids[Math.min(Math.max(at, 0), target.ids.length - 1)]! };
}

/** The card to focus after `id` leaves a column: the next one, else the previous one, else the column (null id). */
export function focusAfterRemoval(ids: readonly string[], id: string): string | null {
	const at = ids.indexOf(id);
	if (at < 0) return null;
	return ids[at + 1] ?? ids[at - 1] ?? null;
}

/** The key of the column `delta` places away from `key` among the visible ones, or null at the ends. */
export function columnAt(keys: readonly string[], key: string, delta: -1 | 1): string | null {
	const i = keys.indexOf(key);
	return i < 0 ? null : (keys[i + delta] ?? null);
}

// ------------------------------------------------------------------------------------------------ card sizes
export type CardSize = 'sm' | 'md' | 'lg';
/** Whole class names (written out so Tailwind keeps them). */
export const COLUMN_WIDTH: Record<CardSize, string> = { sm: 'w-56', md: 'w-64', lg: 'w-80' };
export const COVER_HEIGHT: Record<CardSize, string> = { sm: 'h-12', md: 'h-20', lg: 'h-32' };
export const sizeOf = (size: unknown): CardSize => (size === 'sm' || size === 'lg' ? size : 'md');
