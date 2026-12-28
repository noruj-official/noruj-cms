import { json } from '@sveltejs/kit';
import { parseBody, requireUser } from '#lib/server/http.js';
import { requireIntegration } from '#lib/server/integrations/registry.js';
import { createReminder, createReminderSchema, listReminders } from '#lib/server/reminders.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	await requireIntegration(user.id, 'reminders', 'Personal Reminders');
	return json({ reminders: await listReminders(user.id) });
};

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	await requireIntegration(user.id, 'reminders', 'Personal Reminders');
	const body = await parseBody(event, createReminderSchema, 4096);
	return json(await createReminder(user.id, body), { status: 201 });
};
