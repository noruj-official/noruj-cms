import { json } from '@sveltejs/kit';
import { z } from 'zod';
import { sendResendAlertEmail } from '#lib/server/email.js';
import { parseBody, requireUser } from '#lib/server/http.js';
import {
	listNotifications,
	markAllNotificationsRead,
	markNotificationRead,
	syncDueNotifications
} from '#lib/server/notifications.js';
import type { RequestHandler } from './$types';

const patchSchema = z.object({
	id: z.string().trim().min(1).optional(),
	all: z.boolean().optional()
});

const postSchema = z.object({
	action: z.enum(['sync', 'test-email']).optional().default('sync')
});

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	event.setHeaders({ 'cache-control': 'private, no-store' });
	await syncDueNotifications(user.id);
	const notifications = await listNotifications(user.id);
	return json({ notifications });
};

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const body = await parseBody(event, postSchema, 1024);
	if (body.action === 'test-email') {
		const res = await sendResendAlertEmail(user.id, {
			subject: 'Noruj CMS — Test Email Alert',
			text: 'Your Resend email alert integration is working properly!'
		});
		return json(res, { status: res.ok ? 200 : 400 });
	}
	const result = await syncDueNotifications(user.id);
	const notifications = await listNotifications(user.id);
	return json({ ...result, notifications });
};

export const PATCH: RequestHandler = async (event) => {
	const user = requireUser(event);
	const body = await parseBody(event, patchSchema, 1024);
	if (body.all) {
		await markAllNotificationsRead(user.id);
	} else if (body.id) {
		await markNotificationRead(user.id, body.id);
	}
	const notifications = await listNotifications(user.id);
	return json({ notifications });
};
