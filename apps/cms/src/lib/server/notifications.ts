import { env } from 'cloudflare:workers';
import { sendResendAlertEmail } from './email.js';

export type NotificationItem = {
	id: string;
	page_id: string | null;
	row_id: string | null;
	kind: string;
	title: string;
	body: string;
	due_at: number | null;
	read_at: number | null;
	emailed_at: number | null;
	created_at: number;
};

type ReminderRow = {
	id: string;
	page_id: string | null;
	title: string;
	due_at: number;
};

export async function listNotifications(userId: string): Promise<NotificationItem[]> {
	try {
		const { results } = await env.DB.prepare(
			`SELECT id, page_id, row_id, kind, title, body, due_at, read_at, emailed_at, created_at
			 FROM notifications
			 WHERE user_id = ?1
			 ORDER BY read_at IS NOT NULL, created_at DESC
			 LIMIT 50`
		)
			.bind(userId)
			.all<NotificationItem>();
		return results ?? [];
	} catch {
		// Gracefully degrade if 0029_notifications.sql has not been applied locally yet.
		return [];
	}
}

export async function createNotification(
	userId: string,
	input: {
		pageId?: string | null;
		rowId?: string | null;
		sourceKey?: string | null;
		kind?: string;
		title: string;
		body?: string;
		dueAt?: number | null;
	}
): Promise<boolean> {
	try {
		const now = Date.now();
		const res = await env.DB.prepare(
			`INSERT OR IGNORE INTO notifications (
				id, user_id, page_id, row_id, source_key, kind, title, body, due_at, read_at, emailed_at, created_at
			) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, NULL, NULL, ?10)`
		)
			.bind(
				crypto.randomUUID(),
				userId,
				input.pageId ?? null,
				input.rowId ?? null,
				input.sourceKey ?? null,
				input.kind ?? 'reminder',
				input.title.slice(0, 200),
				(input.body ?? '').slice(0, 1000),
				input.dueAt ?? null,
				now
			)
			.run();
		return (res.meta?.changes ?? 0) > 0;
	} catch {
		return false;
	}
}

/**
 * Checks due reminders for the user, creates in-app notification records,
 * and sends a Resend email once per un-emailed notification if Resend is configured.
 */
export async function syncDueNotifications(userId: string): Promise<{ created: number; emailed: number }> {
	let created = 0;
	let emailed = 0;
	const now = Date.now();

	try {
		const { results: dueReminders } = await env.DB.prepare(
			`SELECT id, page_id, title, due_at
			 FROM reminders
			 WHERE user_id = ?1 AND done_at IS NULL AND due_at <= ?2
			 ORDER BY due_at ASC
			 LIMIT 20`
		)
			.bind(userId, now)
			.all<ReminderRow>();

		for (const rem of dueReminders ?? []) {
			const inserted = await createNotification(userId, {
				pageId: rem.page_id,
				sourceKey: `reminder:${rem.id}`,
				kind: 'reminder',
				title: `Due: ${rem.title}`,
				body: `Scheduled for ${new Date(rem.due_at).toLocaleString()}`,
				dueAt: rem.due_at
			});
			if (inserted) created++;
		}

		const { results: unemailed } = await env.DB.prepare(
			`SELECT id, page_id, row_id, kind, title, body, due_at, read_at, emailed_at, created_at
			 FROM notifications
			 WHERE user_id = ?1 AND read_at IS NULL AND emailed_at IS NULL
			 ORDER BY created_at ASC
			 LIMIT 5`
		)
			.bind(userId)
			.all<NotificationItem>();

		for (const n of unemailed ?? []) {
			const result = await sendResendAlertEmail(userId, {
				subject: n.title,
				text: `${n.title}\n\n${n.body || 'Open your workspace to review this item.'}`
			});
			if (!result.ok) break; // Stop early if Resend is disabled or not configured.
			await env.DB.prepare('UPDATE notifications SET emailed_at = ?1 WHERE id = ?2 AND user_id = ?3')
				.bind(Date.now(), n.id, userId)
				.run();
			emailed++;
		}
	} catch {
		// Gracefully degrade when notifications migration hasn't run yet.
	}

	return { created, emailed };
}

export async function markNotificationRead(userId: string, id: string): Promise<void> {
	await env.DB.prepare('UPDATE notifications SET read_at = ?1 WHERE id = ?2 AND user_id = ?3')
		.bind(Date.now(), id, userId)
		.run();
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
	await env.DB.prepare('UPDATE notifications SET read_at = ?1 WHERE user_id = ?2 AND read_at IS NULL')
		.bind(Date.now(), userId)
		.run();
}
