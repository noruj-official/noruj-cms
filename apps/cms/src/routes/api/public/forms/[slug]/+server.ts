import { error, json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import {
	checkAndIncrementRateLimit,
	createFormSubmission,
	getPublicFormBySlug,
	hashValue,
	validateSubmissionData,
	verifyFormTurnstile
} from '#lib/server/forms.js';
import { parseBody } from '#lib/server/http.js';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import type { RequestHandler } from './$types';

const submitSchema = z.object({
	data: z.record(z.string(), z.unknown()),
	_honeypot: z.string().max(200).optional().default(''),
	_startedAt: z.number().optional(),
	turnstileToken: z.string().trim().max(4096).optional().default(''),
	sourcePath: z.string().max(256).optional().default('')
});

async function resolveOwnerId(): Promise<string | null> {
	const owner = await env.DB.prepare('SELECT id FROM "user" WHERE email = ?1 COLLATE NOCASE LIMIT 1')
		.bind(publicSiteOwnerEmail())
		.first<{ id: string }>();
	return owner?.id ?? null;
}

export const GET: RequestHandler = async (event) => {
	const ownerId = await resolveOwnerId();
	if (!ownerId) error(404, 'Form not found');

	const entry = await getPublicFormBySlug(ownerId, event.params.slug);
	if (!entry) error(404, 'Form not found');

	return json(
		{ form: entry.publicDef },
		{ headers: { 'cache-control': 'public, max-age=30, stale-while-revalidate=120' } }
	);
};

export const POST: RequestHandler = async (event) => {
	const ownerId = await resolveOwnerId();
	if (!ownerId) error(503, 'Forms unavailable.');

	const entry = await getPublicFormBySlug(ownerId, event.params.slug);
	if (!entry) error(404, 'Form not found.');

	const { form, publicDef } = entry;
	if (!publicDef.accepting) {
		error(403, form.settings.closedMessage);
	}

	const origin =
		event.request.headers.get('x-noruj-origin') ||
		event.request.headers.get('origin') ||
		'';
	if (form.settings.allowedOrigins.length > 0 && origin) {
		try {
			const normalizedOrigin = new URL(origin).origin;
			if (!form.settings.allowedOrigins.includes(normalizedOrigin)) {
				error(403, 'Submission origin is not allowed.');
			}
		} catch {
			error(403, 'Invalid request origin.');
		}
	}

	const body = await parseBody(event, submitSchema, 32_000);

	// 1. Honeypot check: silent success without saving spam.
	if (form.settings.honeypotEnabled && body._honeypot.trim().length > 0) {
		return json({ ok: true, message: form.settings.successMessage }, { status: 201 });
	}

	// 2. Minimum elapsed fill-time check (silent drop for instant bots).
	const now = Date.now();
	if (
		form.settings.minSubmitSeconds > 0 &&
		typeof body._startedAt === 'number' &&
		Number.isFinite(body._startedAt)
	) {
		const elapsedSec = (now - body._startedAt) / 1000;
		if (elapsedSec >= 0 && elapsedSec < form.settings.minSubmitSeconds) {
			return json({ ok: true, message: form.settings.successMessage }, { status: 201 });
		}
	}

	// 3. Turnstile verification.
	const clientIp =
		event.request.headers.get('cf-connecting-ip') ||
		event.request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
		'';
	const turnstileOk = await verifyFormTurnstile(
		ownerId,
		form.settings.turnstileMode,
		body.turnstileToken,
		clientIp
	);
	if (!turnstileOk) {
		error(403, 'Verification failed. Please refresh and try again.');
	}

	// 4. Validate submission strictly against form schema (conditional-aware).
	const validated = validateSubmissionData(form.fields, body.data);
	if (!validated.ok) {
		return json(
			{ message: validated.message ?? 'Please check your entries.', fieldErrors: validated.fieldErrors },
			{ status: 400 }
		);
	}

	// 5. Dual rate limiting: IP hash + email (when present).
	const ipHash = clientIp ? await hashValue(`ip:${clientIp}`) : null;
	if (ipHash) {
		const ipAllowed = await checkAndIncrementRateLimit(
			form.id,
			`ip:${ipHash}`,
			form.settings.rateLimitPerHour,
			now
		);
		if (!ipAllowed) {
			error(429, 'Too many submissions recently. Please try again later.');
		}
	}

	const emailField = form.fields.find((f) => f.type === 'email');
	if (emailField && typeof validated.data[emailField.name] === 'string') {
		const emailHash = await hashValue(`email:${validated.data[emailField.name]}`);
		const emailAllowed = await checkAndIncrementRateLimit(
			form.id,
			`email:${emailHash}`,
			Math.min(form.settings.rateLimitPerHour, 5),
			now
		);
		if (!emailAllowed) {
			error(429, 'Too many submissions from this email recently. Please try again later.');
		}
	}

	const submission = await createFormSubmission(form, validated.data, {
		status: 'new',
		ipHash,
		meta: {
			sourcePath: body.sourcePath.startsWith('/') ? body.sourcePath.slice(0, 200) : '',
			referrer: (event.request.headers.get('referer') ?? '').slice(0, 300),
			userAgent: (event.request.headers.get('user-agent') ?? '').slice(0, 200),
			origin: origin.slice(0, 120),
			submittedAt: now
		},
		runActions: true
	});

	return json(
		{
			ok: true,
			id: submission.id,
			message: form.settings.successMessage,
			...(form.settings.redirectUrl ? { redirectUrl: form.settings.redirectUrl } : {})
		},
		{ status: 201 }
	);
};
