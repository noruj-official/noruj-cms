import { backupResponse } from '#lib/server/export.js';
import { requireUser } from '#lib/server/http.js';
import type { RequestHandler } from './$types';

// GET /api/export/backup -> one JSON file with every page (also trashed ones), database row and image record of the
// signed-in user: { version, exported_at, pages, rows, files }. Image bytes are not included; `files` lists their keys.
export const GET: RequestHandler = (event) => backupResponse(requireUser(event).id);
