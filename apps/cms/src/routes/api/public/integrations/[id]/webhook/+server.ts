import { error, json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import {
	getIntegration,
	getIntegrationSecret,
	isMissingIntegrationTableError
} from '#lib/server/integrations/registry.js';
import { dispatchWebhookEvent } from '#lib/server/integrations/webhook-dispatcher.js';
import { sha256Hex, verifyWebhookSignature } from '#lib/server/integrations/webhooks.js';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import type { RequestHandler } from './$types';

const MAX_WEBHOOK_BYTES = 1_000_000;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_PER_WINDOW = 120;
const DEDUPE_WINDOW_MS = 24 * 60 * 60 * 1_000;
const RETENTION_MS = 30 * 24 * 60 * 60 * 1_000;

async function readBodyWithLimit(request: Request, maxBytes: number): Promise<{ text: string; bytes: number }> {
	const contentLengthRaw = request.headers.get('content-length');
	if (contentLengthRaw !== null) {
		if (!/^\d+$/.test(contentLengthRaw.trim())) error(400, 'invalid content-length');
		if (Number(contentLengthRaw) > maxBytes) error(413, 'payload too large');
	}
	if (!request.body) return { text: '', bytes: 0 };

	const reader = request.body.getReader();
	const decoder = new TextDecoder();
	let totalBytes = 0;
	let text = '';
	while (true) {
		const { done, value } = await reader.read();
		if (done) break;
		totalBytes += value.byteLength;
		if (totalBytes > maxBytes) {
			await reader.cancel().catch(() => {});
			error(413, 'payload too large');
		}
		text += decoder.decode(value, { stream: true });
	}
	text += decoder.decode();
	return { text, bytes: totalBytes };
}

export const POST: RequestHandler = async ({ params, request }) => {
	const integrationId = params.id;
	if (!integrationId || !/^[a-z0-9][a-z0-9-]{1,47}$/.test(integrationId)) {
		error(400, 'invalid integration id');
	}

	const owner = await env.DB.prepare(
		'SELECT id FROM "user" WHERE email = ?1 COLLATE NOCASE'
	)
		.bind(publicSiteOwnerEmail())
		.first<{ id: string }>();
	if (!owner) error(404, 'not found');

	const target = await getIntegration(owner.id, integrationId);
	if (!target || !target.enabled || !target.manifest.permissions.scopes.includes('webhooks:inbound')) {
		error(404, 'not found');
	}

	const secretKeyCandidates = (target.manifest.secrets ?? [])
		.map((s) => s.key)
		.filter((k) => /webhook/i.test(k));
	const keysToCheck = secretKeyCandidates.length ? secretKeyCandidates : ['WEBHOOK_SECRET'];

	let secret: string | null = null;
	for (const key of keysToCheck) {
		secret = await getIntegrationSecret(owner.id, integrationId, key);
		if (secret) break;
	}
	if (!secret) {
		error(503, 'webhook not configured');
	}

	const { text: rawBody, bytes: payloadBytes } = await readBodyWithLimit(request, MAX_WEBHOOK_BYTES);

	// Verify HMAC signature BEFORE parsing JSON or touching the DB log.
	const verification = await verifyWebhookSignature({
		secret,
		payload: rawBody,
		norujSignatureHeader: request.headers.get('x-noruj-signature'),
		norujTimestampHeader: request.headers.get('x-noruj-timestamp'),
		stripeSignatureHeader: request.headers.get('stripe-signature')
	});

	if (!verification.valid) {
		console.warn(`[webhook] rejected ${integrationId}: ${verification.reason ?? 'unknown'}`);
		error(401, 'invalid webhook signature');
	}

	const now = Date.now();
	const payloadHash = await sha256Hex(rawBody);

	// Per-integration rate limiting + 24h replay deduplication + 30-day retention pruning.
	try {
		const [rateRow, dupRow] = await Promise.all([
			env.DB.prepare(
				`SELECT COUNT(*) AS cnt FROM integration_webhook_events
				 WHERE user_id = ?1 AND integration_id = ?2 AND received_at >= ?3`
			)
				.bind(owner.id, integrationId, now - RATE_WINDOW_MS)
				.first<{ cnt: number }>(),
			env.DB.prepare(
				`SELECT id FROM integration_webhook_events
				 WHERE user_id = ?1 AND integration_id = ?2 AND payload_sha256 = ?3 AND received_at >= ?4
				 LIMIT 1`
			)
				.bind(owner.id, integrationId, payloadHash, now - DEDUPE_WINDOW_MS)
				.first<{ id: string }>()
		]);

		if ((rateRow?.cnt ?? 0) >= RATE_MAX_PER_WINDOW) {
			error(429, 'webhook rate limit exceeded');
		}
		if (dupRow) {
			return json({ ok: true, duplicate: true, integrationId });
		}
	} catch (err) {
		if (!isMissingIntegrationTableError(err)) throw err;
	}

	let parsedPayload: unknown = null;
	let eventType = 'unknown';
	try {
		parsedPayload = JSON.parse(rawBody);
		const obj = parsedPayload as { type?: unknown; event?: unknown };
		if (typeof obj?.type === 'string') eventType = obj.type.slice(0, 120);
		else if (typeof obj?.event === 'string') eventType = obj.event.slice(0, 120);
	} catch {
		// keep eventType = 'unknown'
	}

	try {
		await env.DB.batch([
			env.DB.prepare(
				`INSERT INTO integration_webhook_events
				 (id, user_id, integration_id, event_type, payload_sha256, payload_bytes, signature_valid, received_at)
				 VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1, ?7)`
			).bind(crypto.randomUUID(), owner.id, integrationId, eventType, payloadHash, payloadBytes, now),
			env.DB.prepare(
				`DELETE FROM integration_webhook_events
				 WHERE user_id = ?1 AND integration_id = ?2 AND received_at < ?3`
			).bind(owner.id, integrationId, now - RETENTION_MS)
		]);
	} catch (err) {
		if (!isMissingIntegrationTableError(err)) throw err;
	}

	const dispatch = await dispatchWebhookEvent({
		userId: owner.id,
		integrationId,
		eventType,
		payload: parsedPayload,
		rawBody,
		payloadSha256: payloadHash,
		scheme: verification.scheme,
		receivedAt: now
	});

	return json({
		ok: true,
		integrationId,
		eventType,
		scheme: verification.scheme,
		dispatched: dispatch.handled,
		action: dispatch.action
	});
};
