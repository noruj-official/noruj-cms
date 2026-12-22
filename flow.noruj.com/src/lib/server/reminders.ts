import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { z } from 'zod';

export type Reminder = {
	id: string;
	page_id: string | null;
	title: string;
	due_at: number;
	done_at: number | null;
	created_at: number;
};

export const createReminderSchema = z
	.object({
		title: z.string().trim().min(1, 'Title is required').max(200),
		due_at: z.number().int().finite().positive(),
		page_id: z.string().uuid().nullable().optional()
	})
	.strict();

export const updateReminderSchema = z
	.object({
		title: z.string().trim().min(1).max(200).optional(),
		due_at: z.number().int().finite().positive().optional(),
		done: z.boolean().optional()
	})
	.strict();

export async function listReminders(userId: string): Promise<Reminder[]> {
	const { results } = await env.DB.prepare(
		'SELECT id, page_id, title, due_at, done_at, created_at FROM reminders WHERE user_id = ?1 ORDER BY done_at IS NOT NULL, due_at ASC LIMIT 200'
	)
		.bind(userId)
		.all<Reminder>();
	return results;
}

export async function createReminder(userId: string, input: z.infer<typeof createReminderSchema>): Promise<Reminder> {
	const pageId = input.page_id ?? null;
	if (pageId) {
		const page = await env.DB.prepare('SELECT id FROM pages WHERE id = ?1 AND user_id = ?2').bind(pageId, userId).first();
		if (!page) error(404, 'page not found');
	}
	const id = crypto.randomUUID();
	const now = Date.now();
	await env.DB.prepare(
		'INSERT INTO reminders (id, user_id, page_id, title, due_at, done_at, created_at) VALUES (?1, ?2, ?3, ?4, ?5, NULL, ?6)'
	)
		.bind(id, userId, pageId, input.title, input.due_at, now)
		.run();
	return { id, page_id: pageId, title: input.title, due_at: input.due_at, done_at: null, created_at: now };
}

export async function updateReminder(
	userId: string,
	id: string,
	input: z.infer<typeof updateReminderSchema>
): Promise<Reminder> {
	const existing = await env.DB.prepare(
		'SELECT id, page_id, title, due_at, done_at, created_at FROM reminders WHERE id = ?1 AND user_id = ?2'
	)
		.bind(id, userId)
		.first<Reminder>();
	if (!existing) error(404, 'reminder not found');

	const title = input.title ?? existing.title;
	const dueAt = input.due_at ?? existing.due_at;
	const doneAt = input.done === undefined ? existing.done_at : input.done ? Date.now() : null;

	await env.DB.prepare('UPDATE reminders SET title = ?1, due_at = ?2, done_at = ?3 WHERE id = ?4 AND user_id = ?5')
		.bind(title, dueAt, doneAt, id, userId)
		.run();
	return { ...existing, title, due_at: dueAt, done_at: doneAt };
}

export async function deleteReminder(userId: string, id: string): Promise<void> {
	const res = await env.DB.prepare('DELETE FROM reminders WHERE id = ?1 AND user_id = ?2').bind(id, userId).run();
	if ((res.meta?.changes ?? 0) === 0) error(404, 'reminder not found');
}
