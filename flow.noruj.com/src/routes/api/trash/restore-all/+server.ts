import { json } from '@sveltejs/kit';
import { requireUser } from '#lib/server/http.js';
import { restoreAll } from '#lib/server/trash.js';
import type { RequestHandler } from './$types';

// POST /api/trash/restore-all -> { restored, items }
//   Restores every page in the trash in one atomic statement: `restored` pages (all of them, subtrees included) in `items`
//   trash entries. An empty trash answers { restored: 0, items: 0 }. 413 when the trash holds more than 500 pages (nothing
//   is restored then); 409 if the trash changed while it ran.
export const POST: RequestHandler = async (event) => json(await restoreAll(requireUser(event).id));
