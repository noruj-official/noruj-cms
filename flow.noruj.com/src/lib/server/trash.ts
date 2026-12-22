import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';

// The Trash screen's extras: a listing with the size of each trashed subtree, and "Restore all". The rules of what is
// trashed together and how a single page is restored live in workspace.ts (trashPage / restorePage); this file only reads
// and restores in bulk. Every query filters on user_id.

/** "Restore all" refuses to run when the trash holds more pages than this (restore or delete some of them first). */
export const MAX_RESTORE_ALL_PAGES = 500;
const MAX_LISTED = 1000;

export type TrashItem = {
	id: string;
	parent_id: string | null;
	kind: 'doc' | 'database';
	title: string;
	icon: string | null;
	/** unix ms: when it was moved to the trash */
	trashed_at: number;
	/** pages that were trashed together with it, below it (0 for a single page) */
	descendants: number;
	/** rows, for a database (0 otherwise) */
	rows: number;
};

// A trash entry is a page trashed on its own: it is not merely there because an ancestor was trashed at the same moment.
const TOP_LEVEL = `p.user_id = ?1 AND p.trashed_at IS NOT NULL
	AND NOT EXISTS (SELECT 1 FROM pages q WHERE q.id = p.parent_id AND q.user_id = ?1 AND q.trashed_at = p.trashed_at)`;

/** The trash, newest first, each entry with the number of pages inside it. `total_pages` counts every trashed page. */
export async function listTrashDetailed(userId: string): Promise<{ items: TrashItem[]; total_pages: number }> {
	const [list, total] = await env.DB.batch<TrashItem & { total?: number }>([
		env.DB.prepare(
			`WITH RECURSIVE
			   top AS (SELECT p.id, p.parent_id, p.kind, p.title, p.icon, p.trashed_at FROM pages p WHERE ${TOP_LEVEL} ORDER BY p.trashed_at DESC, p.id LIMIT ?2),
			   sub(root, id, t) AS (
			     SELECT id, id, trashed_at FROM top
			     UNION ALL
			     SELECT s.root, c.id, s.t FROM pages c JOIN sub s ON c.parent_id = s.id WHERE c.user_id = ?1 AND c.trashed_at = s.t
			   ),
			   sizes AS (SELECT root, COUNT(*) - 1 AS n FROM sub GROUP BY root)
			 SELECT top.id, top.parent_id, top.kind, top.title, top.icon, top.trashed_at,
			        COALESCE(sizes.n, 0) AS descendants,
			        CASE WHEN top.kind = 'database' THEN (SELECT COUNT(*) FROM db_rows r WHERE r.page_id = top.id AND r.user_id = ?1) ELSE 0 END AS rows
			   FROM top LEFT JOIN sizes ON sizes.root = top.id
			  ORDER BY top.trashed_at DESC, top.id`
		).bind(userId, MAX_LISTED),
		env.DB.prepare('SELECT COUNT(*) AS total FROM pages WHERE user_id = ? AND trashed_at IS NOT NULL').bind(userId)
	]);
	return { items: (list?.results ?? []) as TrashItem[], total_pages: Number(total?.results[0]?.total ?? 0) };
}

/**
 * Brings back everything in the trash in one statement (all or nothing). Every trashed subtree returns with its parent
 * links intact: a page that was trashed on its own before its parent was trashed later comes back under that parent too,
 * so nothing is left pointing at a page that is still in the trash. (Restoring one page by hand, with its parent still in
 * the trash, detaches it to the top level instead; see restorePage.) Refuses when the trash holds more than
 * MAX_RESTORE_ALL_PAGES pages, and the limit is checked inside the same statement, so a concurrent change cannot slip past it.
 */
export async function restoreAll(userId: string): Promise<{ restored: number; items: number }> {
	const stat = await env.DB.prepare(
		`SELECT COUNT(*) AS pages, (SELECT COUNT(*) FROM pages p WHERE ${TOP_LEVEL}) AS items FROM pages WHERE user_id = ?1 AND trashed_at IS NOT NULL`
	)
		.bind(userId)
		.first<{ pages: number; items: number }>();
	const pages = stat?.pages ?? 0;
	if (pages === 0) return { restored: 0, items: 0 };
	if (pages > MAX_RESTORE_ALL_PAGES) error(413, `The trash holds ${pages} pages; "Restore all" handles up to ${MAX_RESTORE_ALL_PAGES} at a time. Restore or delete some of them first.`);

	const r = await env.DB.prepare(
		`UPDATE pages SET trashed_at = NULL, updated_at = ?2
		  WHERE user_id = ?1 AND trashed_at IS NOT NULL
		    AND (SELECT COUNT(*) FROM pages WHERE user_id = ?1 AND trashed_at IS NOT NULL) <= ?3`
	)
		.bind(userId, Date.now(), MAX_RESTORE_ALL_PAGES)
		.run();
	const restored = r.meta.changes ?? 0;
	if (restored === 0) error(409, 'The trash changed while it was being restored; try again.');
	return { restored, items: stat?.items ?? 0 };
}
