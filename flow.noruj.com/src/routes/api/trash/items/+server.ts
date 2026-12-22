import { json } from '@sveltejs/kit';
import { requireUser } from '#lib/server/http.js';
import { listTrashDetailed } from '#lib/server/trash.js';
import type { RequestHandler } from './$types';

// GET /api/trash/items -> { items: [{ id, parent_id, kind, title, icon, trashed_at, descendants, rows }], total_pages }
//   The entries of the trash, newest first (up to 1,000): a page trashed on its own, with how many pages went with it
//   (`descendants`) and, for a database, how many rows it holds. `total_pages` counts every trashed page.
//   (A separate path from DELETE /api/trash on purpose: "empty the trash" and "list the trash" are different things.)
export const GET: RequestHandler = async (event) => json(await listTrashDetailed(requireUser(event).id), { headers: { 'Cache-Control': 'no-store' } });
