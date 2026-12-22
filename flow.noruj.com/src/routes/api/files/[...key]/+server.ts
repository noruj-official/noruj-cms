import { serveImage } from '#lib/server/files.js';
import { requireUser } from '#lib/server/http.js';
import type { RequestHandler } from './$types';

// GET /api/files/<userId>/<uuid>  -> streams an image or downloads an attachment owned by the signed-in user
export const GET: RequestHandler = (event) =>
	serveImage(requireUser(event).id, event.params.key, event.url.searchParams.get('download') === '1');
