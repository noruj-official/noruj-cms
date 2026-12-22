import { json } from '@sveltejs/kit';
import { parseBody, requireUser } from '#lib/server/http.js';
import { deleteReminder, updateReminder, updateReminderSchema } from '#lib/server/reminders.js';
import type { RequestHandler } from './$types';

export const PATCH: RequestHandler = async (event) => {
	const user = requireUser(event);
	const body = await parseBody(event, updateReminderSchema, 4096);
	return json(await updateReminder(user.id, event.params.id, body));
};

export const DELETE: RequestHandler = async (event) => {
	const user = requireUser(event);
	await deleteReminder(user.id, event.params.id);
	return new Response(null, { status: 204 });
};
