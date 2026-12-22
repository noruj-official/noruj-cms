import { json } from '@sveltejs/kit';
import { requireUser } from '#lib/server/http.js';
import { emptyTrash } from '#lib/server/workspace.js';
import type { RequestHandler } from './$types';

// DELETE /api/trash -> { deleted }  permanently deletes everything in the trash
// (listing it is GET /api/trash/items; bringing it all back is POST /api/trash/restore-all)
export const DELETE: RequestHandler = async (event) => json({ deleted: await emptyTrash(requireUser(event).id) });
