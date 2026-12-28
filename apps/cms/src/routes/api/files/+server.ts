import { error, json } from '@sveltejs/kit';
import { MAX_IMAGE_BYTES, saveImage } from '#lib/server/files.js';
import { requireUser } from '#lib/server/http.js';
import { requireIntegration } from '#lib/server/integrations/registry.js';
import type { RequestHandler } from './$types';

// POST /api/files  (multipart/form-data, field "file")  -> stores an image in R2
export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	await requireIntegration(user.id, 'storage-r2', 'Media Library (R2)');
	const length = Number(event.request.headers.get('content-length') ?? 0);
	if (!length) error(411, 'content-length required');
	if (length > MAX_IMAGE_BYTES + 100_000) error(413, 'image too large (max 10 MB)');
	const form = await event.request.formData().catch(() => error(400, 'invalid form data'));
	const file = form.get('file');
	if (!(file instanceof File)) error(400, 'missing "file" field');
	return json(await saveImage(user.id, file), { status: 201 });
};
