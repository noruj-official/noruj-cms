import { json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { getIntegrationSecret } from '#lib/server/integrations/registry.js';
import { sha256Hex, verifyWebhookSignature } from '#lib/server/integrations/webhooks.js';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import type { RequestHandler } from './$types';

const MAX_WEBHOOK_BYTES = 262_144; // 256 KiB

export const POST: RequestHandler = async ({ params, request }) => {
	const integrationId = params.id.trim().toLowerCase();
	if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(integrationId)) {
		return json({ error: 'Invalid integration id' }, { status: 400 });
	}

	const rawBody = await request.text();
	const payloadBytes = new TextEncoder().encode(rawBody).byteLength;
	if (payloadBytes > MAX_WEBHOOK_BYTES) {
		return json({ error: 'Webhook payload too large' }, { status: 413 });
	}

	const owner = await env.DB.prepare('SELECT id FROM "user" WHERE email = ?1 COLLATE NOCASE LIMIT 1')
		.bind(publicSiteOwnerEmail())
		.first<{ id: string }>();
	if (!owner) {
		return json({ error: 'Integration not found' }, { status: 404 });
	}

	const installed = await env.DB.prepare(
		`SELECT integration_id, enabled
		   FROM installed_integrations
		  WHERE user_id = ?1 AND integration_id = ?2
		  LIMIT 1`
	)
		.bind(owner.id, integrationId)
		.first<{ integration_id: string; enabled: number }>();

	if (!installed || !installed.enabled) {
		return json({ error: 'Integration not active' }, { status: 404 });
	}

	const secretRow =
		(await getIntegrationSecret(owner.id, integrationId, 'WEBHOOK_SECRET').catch(() => null)) ??
		(await getIntegrationSecret(owner.id, integrationId, 'STRIPE_WEBHOOK_SECRET').catch(() => null)) ??
		'';

	const verification = await verifyWebhookSignature({
		secret: secretRow,
		payload: rawBody,
		norujSignatureHeader: request.headers.get('x-noruj-signature'),
		norujTimestampHeader: request.headers.get('x-noruj-timestamp'),
		stripeSignatureHeader: request.headers.get('stripe-signature')
	});

	let eventType =
		request.headers.get('x-noruj-event')?.trim().slice(0, 120) ||
		request.headers.get('x-event-type')?.trim().slice(0, 120) ||
		'';
	if (!eventType) {
		try {
			const parsed = JSON.parse(rawBody) as { type?: unknown; event?: unknown };
			if (typeof parsed.type === 'string') eventType = parsed.type.slice(0, 120);
			else if (typeof parsed.event === 'string') eventType = parsed.event.slice(0, 120);
		} catch {}
	}
	if (!eventType) eventType = 'unknown';

	const payloadSha256 = await sha256Hex(rawBody);
	const receivedAt = Date.now();

	await env.DB.prepare(
		`INSERT INTO integration_webhook_events
		   (id, user_id, integration_id, event_type, payload_sha256, payload_bytes, signature_valid, received_at)
		 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`
	)
		.bind(
			crypto.randomUUID(),
			owner.id,
			integrationId,
			eventType,
			payloadSha256,
			payloadBytes,
			verification.valid ? 1 : 0,
			receivedAt
		)
		.run();

	if (!verification.valid) {
		return json(
			{ ok: false, error: verification.reason ?? 'Invalid webhook signature' },
			{ status: 401 }
		);
	}

	return json({ ok: true, receivedAt, eventType }, { status: 202 });
};
