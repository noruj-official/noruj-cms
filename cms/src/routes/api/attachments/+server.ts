import { error, json } from '@sveltejs/kit';
import { saveAttachment } from '#lib/server/files.js';
import { requireUser } from '#lib/server/http.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const form = await event.request.formData().catch(() => error(400, 'expected multipart form data'));
	const file = form.get('file');
	if (!(file instanceof File)) error(400, 'missing file');
	return json(await saveAttachment(user.id, file), { status: 201 });
};
