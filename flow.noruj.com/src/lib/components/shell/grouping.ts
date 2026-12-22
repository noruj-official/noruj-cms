// Pure helpers for lists in the sidebar: grouping by last edit (the Favorites "More" popover), re-ordering and filtering.

export type RecencyId = 'today' | 'week' | 'earlier';
export type RecencyGroup<T> = { id: RecencyId; label: string; items: T[] };

const LABELS: Record<RecencyId, string> = { today: 'Today', week: 'This week', earlier: 'Earlier' };

/**
 * Splits items into Today / This week (the previous six days) / Earlier by `updated_at` (local time), newest first inside
 * each group. Empty groups are left out.
 */
export function groupByRecency<T extends { updated_at: number }>(items: T[], now: number = Date.now()): RecencyGroup<T>[] {
	const startOfToday = new Date(now);
	startOfToday.setHours(0, 0, 0, 0);
	const today = startOfToday.getTime();
	const weekStart = new Date(today);
	weekStart.setDate(weekStart.getDate() - 6);
	const week = weekStart.getTime();

	const buckets: Record<RecencyId, T[]> = { today: [], week: [], earlier: [] };
	for (const it of items) buckets[it.updated_at >= today ? 'today' : it.updated_at >= week ? 'week' : 'earlier'].push(it);
	return (['today', 'week', 'earlier'] as const)
		.filter((id) => buckets[id].length > 0)
		.map((id) => ({ id, label: LABELS[id], items: buckets[id].sort((a, b) => b.updated_at - a.updated_at) }));
}

/** Case-insensitive "every word appears in the title" filter; an empty query keeps everything. */
export function filterByTitle<T extends { title: string }>(items: T[], query: string): T[] {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	if (words.length === 0) return items;
	return items.filter((it) => {
		const title = (it.title || 'Untitled').toLowerCase();
		return words.every((w) => title.includes(w));
	});
}

/** `ids` with `id` taken out and put before (or after) `targetId`. Unknown ids or a self-drop return the list unchanged. */
export function moveRelative(ids: string[], id: string, targetId: string, after: boolean): string[] {
	if (id === targetId || !ids.includes(id) || !ids.includes(targetId)) return ids;
	const rest = ids.filter((x) => x !== id);
	const at = rest.indexOf(targetId) + (after ? 1 : 0);
	return [...rest.slice(0, at), id, ...rest.slice(at)];
}

/** `ids` with `id` swapped with its neighbour (`-1` up, `+1` down). At the ends the list is returned unchanged. */
export function shift(ids: string[], id: string, delta: -1 | 1): string[] {
	const i = ids.indexOf(id);
	const j = i + delta;
	if (i < 0 || j < 0 || j >= ids.length) return ids;
	const out = ids.slice();
	[out[i], out[j]] = [out[j]!, out[i]!];
	return out;
}
