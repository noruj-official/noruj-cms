// Pure rules for the sidebar tree: where a drag may land, what the move request looks like, which items are visible.
// No DOM and no Svelte here, so they are unit-tested (drop.test.ts).

import type { PageSummary } from '#lib/schemas.js';

/** Where on a row the pointer is: top edge = before, bottom edge = after, middle = inside (as a child). */
export type DropZone = 'before' | 'inside' | 'after';

/** The body of POST /api/pages/:id/move. */
export type MoveDest = { parent_id: string | null; before_id?: string; after_id?: string };

export type TreeLookup = {
	byId: (id: string) => PageSummary | undefined;
	childrenOf: (parent: string | null) => PageSummary[];
};

/** Which zone `offsetY` (pixels from the row's top) falls in. Rows that cannot hold children only split in two. */
export function zoneFor(offsetY: number, height: number, canNest: boolean): DropZone {
	const f = height > 0 ? offsetY / height : 0.5;
	if (!canNest) return f < 0.5 ? 'before' : 'after';
	return f < 0.25 ? 'before' : f > 0.75 ? 'after' : 'inside';
}

/** True when `id` is `rootId` itself or lies anywhere below it. */
export function isInSubtree(byId: TreeLookup['byId'], rootId: string, id: string): boolean {
	let n = byId(id);
	for (let guard = 0; n && guard < 100_000; guard++) {
		if (n.id === rootId) return true;
		n = n.parent_id ? byId(n.parent_id) : undefined;
	}
	return false;
}

/**
 * The move request for dropping `dragId` on `targetId` in `zone`, or null when that drop is not allowed: onto itself
 * or into its own subtree, or inside something that cannot hold pages (a database).
 * The bottom edge of an expanded parent means "first child", because that is where the drop line is drawn.
 */
export function resolveDrop(tree: TreeLookup, dragId: string, targetId: string, zone: DropZone, targetOpen: boolean): MoveDest | null {
	const target = tree.byId(targetId);
	if (!target || !tree.byId(dragId) || isInSubtree(tree.byId, dragId, targetId)) return null;
	if (zone === 'inside') return target.kind === 'doc' ? { parent_id: target.id } : null;
	if (zone === 'before') return { parent_id: target.parent_id, before_id: target.id };
	if (target.kind === 'doc' && targetOpen) {
		const kids = tree.childrenOf(target.id);
		if (kids.length > 0) {
			const first = kids.find((k) => k.id !== dragId);
			return first ? { parent_id: target.id, before_id: first.id } : { parent_id: target.id }; // only child is the dragged page
		}
	}
	return { parent_id: target.parent_id, after_id: target.id };
}

/** Ids of the rows currently on screen, top to bottom (children only of expanded pages). */
export function visibleIds(childrenOf: TreeLookup['childrenOf'], isOpen: (id: string) => boolean): string[] {
	const out: string[] = [];
	const stack: PageSummary[] = childrenOf(null).slice().reverse();
	for (let guard = 0; stack.length && guard < 200_000; guard++) {
		const p = stack.pop()!;
		out.push(p.id);
		if (p.kind === 'doc' && isOpen(p.id)) stack.push(...childrenOf(p.id).slice().reverse());
	}
	return out;
}

/** Ids of a page and everything below it. */
export function subtreeIds(childrenOf: TreeLookup['childrenOf'], id: string): Set<string> {
	const out = new Set<string>();
	const stack = [id];
	for (let guard = 0; stack.length && guard < 200_000; guard++) {
		const cur = stack.pop()!;
		if (out.has(cur)) continue;
		out.add(cur);
		for (const c of childrenOf(cur)) stack.push(c.id);
	}
	return out;
}
