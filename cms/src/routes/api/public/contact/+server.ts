import { error, json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { parseBody } from '#lib/server/http.js';
import type { RequestHandler } from './$types';

const RATE_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const RATE_MAX_PER_EMAIL = 3;

const contactSchema = z
	.object({
		name: z.string().trim().min(1, 'Name is required').max(120),
		email: z.string().trim().email('Please enter a valid email').max(200),
		topic: z.enum(['general', 'collaboration', 'project', 'youtube']).optional().default('general'),
		message: z.string().trim().min(10, 'Message must be at least 10 characters').max(3000),
		website: z.string().max(200).optional().default('') // honeypot
	})
	.strict();

const corsHeaders = {
	'access-control-allow-origin': '*',
	'access-control-allow-methods': 'POST, OPTIONS',
	'access-control-allow-headers': 'content-type'
};

export const OPTIONS: RequestHandler = async () => {
	return new Response(null, { status: 204, headers: corsHeaders });
};

export const POST: RequestHandler = async (event) => {
	const data = await parseBody(event, contactSchema, 8_000);

	// Honeypot triggered: pretend success without storing spam.
	if (data.website.trim().length > 0) {
		return json({ ok: true }, { status: 201, headers: corsHeaders });
	}

	const email = data.email.toLowerCase();
	const now = Date.now();
	const since = now - RATE_WINDOW_MS;

	const recent = await env.DB.prepare(
		'SELECT COUNT(*) AS count FROM contact_messages WHERE email = ?1 AND created_at >= ?2'
	)
		.bind(email, since)
		.first<{ count: number }>();

	if ((recent?.count ?? 0) >= RATE_MAX_PER_EMAIL) {
		error(429, 'Too many messages sent recently. Please try again later.');
	}

	const id = crypto.randomUUID();
	await env.DB.prepare(
		`INSERT INTO contact_messages (id, name, email, topic, message, created_at)
		 VALUES (?1, ?2, ?3, ?4, ?5, ?6)`
	)
		.bind(id, data.name, email, data.topic, data.message, now)
		.run();

	return json({ ok: true, id }, { status: 201, headers: corsHeaders });
};
