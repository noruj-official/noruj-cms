import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import type { RecentPage } from '#lib/components/shell/types.js';
import type { PageSummary } from '#lib/schemas.js';

// Navigation state: the order of the Favorites section and the pages a person has OPENED (Recent).
// EVERY query here filters on user_id; a page of someone else is indistinguishable from one that does not exist (404).

const db = () => env.DB;

/** Pages kept in the visit history per user (the oldest are pruned on every visit). */
export const MAX_VISITS = 200;
export const MAX_FAVORITES = 500;
export const DEFAULT_RECENTS = 10;
export const MAX_RECENTS = 50;

/** PUT /api/favorites/order body: the favorites in the order they should appear (ids must be unique). */
export const favoritesOrderSchema = z
	.object({ ids: z.array(z.string().uuid()).max(MAX_FAVORITES) })
	.strict()
	.refine((o) => new Set(o.ids).size === o.ids.length, 'ids must be unique');

export const recentsLimitSchema = z.coerce.number().int().min(1).max(MAX_RECENTS);

type SummaryRow = Omit<PageSummary, 'favorite'> & { favorite: number };
const toSummary = (r: SummaryRow): PageSummary => ({ ...r, favorite: r.favorite === 1 });

const SUMMARY = 'p.id, p.parent_id, p.kind, p.title, p.icon, p.position, p.favorite, p.updated_at';

// ---------------------------------------------------------------------------------------------------- favorites

/**
 * The user's live favorites in their manual order. Housekeeping happens in the same batch, so the list is always
 * consistent with the `favorite` flag (which PATCH /api/pages/:id sets without knowing about the order):
 *  - rows of pages that are no longer favorites are dropped (favoriting one again appends it),
 *  - favorites without a row yet are appended after the others, oldest page first.
 * Trashed favorites keep their row (restoring brings them back to the same place) but are not listed.
 */
export async function listFavorites(userId: string): Promise<PageSummary[]> {
	const [, , list] = await db().batch<SummaryRow>([
		db()
			.prepare(`DELETE FROM favorites_order WHERE user_id = ?1 AND page_id IN (SELECT id FROM pages WHERE user_id = ?1 AND favorite = 0)`)
			.bind(userId),
		db()
			.prepare(
				`INSERT INTO favorites_order (page_id, user_id, position)
				 SELECT p.id, p.user_id,
				        (SELECT COALESCE(MAX(position), 0) FROM favorites_order WHERE user_id = ?1) + ROW_NUMBER() OVER (ORDER BY p.created_at, p.id)
				   FROM pages p
				  WHERE p.user_id = ?1 AND p.favorite = 1 AND p.trashed_at IS NULL
				    AND NOT EXISTS (SELECT 1 FROM favorites_order f WHERE f.page_id = p.id)
				 ON CONFLICT (page_id) DO NOTHING`
			)
			.bind(userId),
		db()
			.prepare(
				`SELECT ${SUMMARY}
				   FROM pages p JOIN favorites_order f ON f.page_id = p.id AND f.user_id = p.user_id
				  WHERE p.user_id = ?1 AND p.favorite = 1 AND p.trashed_at IS NULL
				  ORDER BY f.position, p.created_at, p.id`
			)
			.bind(userId)
	]);
	return (list?.results ?? []).map(toSummary);
}

/**
 * Stores a new order. `ids` must all be live favorites of the caller (anything else is a 404, whether it belongs to
 * someone else or is simply not a favorite); favorites left out keep their relative order after the listed ones.
 * Returns the resulting list.
 */
export async function setFavoritesOrder(userId: string, ids: string[]): Promise<PageSummary[]> {
	const current = await listFavorites(userId);
	const known = new Map(current.map((p) => [p.id, p]));
	if (ids.some((id) => !known.has(id))) error(404, 'favorite not found');
	const listed = new Set(ids);
	const finalOrder = [...ids, ...current.filter((p) => !listed.has(p.id)).map((p) => p.id)];
	if (finalOrder.length === 0) return [];
	const pairs = finalOrder.map((id, i) => [id, i + 1]);
	await db()
		.prepare(
			`INSERT INTO favorites_order (page_id, user_id, position)
			 SELECT json_extract(j.value, '$[0]'), ?2, json_extract(j.value, '$[1]')
			   FROM json_each(?1) j
			   JOIN pages p ON p.id = json_extract(j.value, '$[0]') AND p.user_id = ?2 AND p.favorite = 1 AND p.trashed_at IS NULL
			  WHERE true
			 ON CONFLICT (page_id) DO UPDATE SET position = excluded.position WHERE favorites_order.user_id = excluded.user_id`
		)
		.bind(JSON.stringify(pairs), userId)
		.run();
	return finalOrder.map((id) => known.get(id)!);
}

// ---------------------------------------------------------------------------------------------------- recents

/**
 * Notes that the user opened a page. Returns the new `opened_at`, or null when the page is in the trash (nothing is
 * recorded for it). `opened_at` is strictly increasing per user, so the order of "recent" is never ambiguous.
 */
export async function recordVisit(userId: string, pageId: string): Promise<number | null> {
	const page = await db().prepare('SELECT trashed_at FROM pages WHERE id = ? AND user_id = ?').bind(pageId, userId).first<{ trashed_at: number | null }>();
	if (!page) error(404, 'page not found');
	if (page.trashed_at !== null) return null;
	const [, , row] = await db().batch<{ opened_at: number }>([
		db()
			.prepare(
				`INSERT INTO page_visits (page_id, user_id, opened_at)
				 SELECT p.id, p.user_id, MAX(?3, COALESCE((SELECT MAX(opened_at) FROM page_visits WHERE user_id = ?2), 0) + 1)
				   FROM pages p WHERE p.id = ?1 AND p.user_id = ?2 AND p.trashed_at IS NULL
				 ON CONFLICT (page_id, user_id) DO UPDATE SET opened_at = excluded.opened_at`
			)
			.bind(pageId, userId, Date.now()),
		db()
			.prepare(
				`DELETE FROM page_visits
				  WHERE user_id = ?1 AND opened_at <= COALESCE((SELECT opened_at FROM page_visits WHERE user_id = ?1 ORDER BY opened_at DESC LIMIT 1 OFFSET ?2), -1)`
			)
			.bind(userId, MAX_VISITS),
		db().prepare('SELECT opened_at FROM page_visits WHERE page_id = ?1 AND user_id = ?2').bind(pageId, userId)
	]);
	return row?.results[0]?.opened_at ?? null;
}

/** The pages the user opened most recently (live pages only), newest first. */
export async function listRecents(userId: string, limit: number): Promise<RecentPage[]> {
	const { results } = await db()
		.prepare(
			`SELECT ${SUMMARY}, v.opened_at
			   FROM page_visits v JOIN pages p ON p.id = v.page_id AND p.user_id = v.user_id
			  WHERE v.user_id = ?1 AND p.user_id = ?1 AND p.trashed_at IS NULL
			  ORDER BY v.opened_at DESC, p.id
			  LIMIT ?2`
		)
		.bind(userId, limit)
		.all<SummaryRow & { opened_at: number }>();
	return results.map((r) => ({ ...toSummary(r), opened_at: r.opened_at }));
}
