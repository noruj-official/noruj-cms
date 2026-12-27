import { error, json } from '@sveltejs/kit';
import { pageSettingsSchema } from '#lib/page-settings.js';
import { parseBody, requireUser } from '#lib/server/http.js';
import { getPageSettings, putPageSettings } from '#lib/server/page-settings.js';
import type { RequestHandler } from './$types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const id = (raw: string) => (UUID.test(raw) ? raw : error(404, 'page not found'));

// GET -> the page's complete settings (defaults filled in).
export const GET: RequestHandler = async (event) => json(await getPageSettings(requireUser(event).id, id(event.params.id)));

// PUT -> merge the given keys ({fullWidth?, smallText?, font?, coverPreset?, locked?}); unknown keys or values are rejected (400).
// A trashed page answers 409. On a LOCKED page only `locked` may be sent (locked:false unlocks); any other key answers
// 423 "This page is locked. Unlock it to make changes." and nothing is written.
export const PUT: RequestHandler = async (event) => {
	const user = requireUser(event);
	const input = await parseBody(event, pageSettingsSchema, 2_000);
	return json(await putPageSettings(user.id, id(event.params.id), input));
};
