// Pure ordering logic for the page tree: where a page lands among its siblings and which positions must be rewritten.
// Positions are REAL numbers; a new page takes the midpoint between its neighbours, so a move rewrites one row. When
// the neighbours have run out of room (gap below MIN_GAP, equal positions, or floats that no longer separate) the
// whole sibling list is renumbered 1..n in one go.

export type Sibling = { id: string; position: number };

/** Where to put a page among its new siblings. `index` counts live siblings only; omitted = after the last one. */
export type Slot = { before: string } | { after: string } | { index: number } | { end: true };

export type Placement = {
	/** The position for the page being placed. */
	position: number;
	/** Siblings whose position must change as well (only set when the list had to be renumbered). */
	renumber: Sibling[];
};

/** Below this the midpoint of two neighbours stops being a safe separator. */
export const MIN_GAP = 1e-6;

/**
 * Index (into `siblings`) in front of which the page is inserted, or null when the anchor is not a live sibling.
 * `siblings` lists ALL siblings (live and trashed) in display order, WITHOUT the page being placed; `live` holds the
 * ids that are not in the trash. Trashed siblings keep their place so restoring one does not reshuffle the others.
 */
export function slotIndex(siblings: Sibling[], live: ReadonlySet<string>, slot: Slot): number | null {
	if ('end' in slot) return siblings.length;
	if ('index' in slot) {
		const liveSiblings = siblings.filter((s) => live.has(s.id));
		const at = liveSiblings[slot.index];
		return at ? siblings.indexOf(at) : siblings.length;
	}
	const anchor = 'before' in slot ? slot.before : slot.after;
	const i = siblings.findIndex((s) => s.id === anchor);
	if (i === -1 || !live.has(anchor)) return null;
	return 'before' in slot ? i : i + 1;
}

/** Position for a page inserted in front of `siblings[at]` (at === siblings.length: after the last). */
export function placeAt(siblings: Sibling[], at: number): Placement {
	const prev = siblings[at - 1];
	const next = siblings[at];

	let position: number;
	let ok: boolean;
	if (!prev && !next) {
		position = 1;
		ok = true;
	} else if (!prev) {
		position = next!.position - 1;
		ok = position < next!.position;
	} else if (!next) {
		position = prev.position + 1;
		ok = position > prev.position;
	} else {
		position = (prev.position + next.position) / 2;
		ok = next.position - prev.position >= MIN_GAP && position > prev.position && position < next.position;
	}
	if (ok && Number.isFinite(position)) return { position, renumber: [] };

	// Out of room: renumber everyone 1..n with the new page at slot `at`.
	const renumber: Sibling[] = [];
	siblings.forEach((s, i) => {
		const wanted = i < at ? i + 1 : i + 2;
		if (s.position !== wanted) renumber.push({ id: s.id, position: wanted });
	});
	return { position: at + 1, renumber };
}

/** The usual entry point: resolve the slot, then place. Null when the anchor is not a live sibling. */
export function place(siblings: Sibling[], live: ReadonlySet<string>, slot: Slot): Placement | null {
	const at = slotIndex(siblings, live, slot);
	return at === null ? null : placeAt(siblings, at);
}
