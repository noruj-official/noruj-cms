import { describe, expect, it } from 'vitest';
import {
	canonicalPermissionsString,
	mergeCspOrigins,
	mergePermissionsPolicy,
	validateIntegrationManifest
} from '#ui/integrations.js';
import { BUILTIN_INTEGRATIONS, STRIPE_PAYMENTS_REFERENCE_MANIFEST } from './builtins.js';
import { decryptSecret, encryptSecret } from './vault.js';
import { dispatchWebhookEvent } from './webhook-dispatcher.js';
import { computeHmacSha256Hex, verifyWebhookSignature } from './webhooks.js';

describe('integration manifest validation', () => {
	it('accepts a valid payments integration manifest', () => {
		const res = validateIntegrationManifest({
			id: 'payments-stripe',
			name: 'Stripe Payments',
			version: '1.0.0',
			description: 'Accept payments and subscriptions via Stripe Checkout.',
			author: 'Example Co',
			category: 'payments',
			kind: 'declarative',
			permissions: {
				scopes: ['secrets', 'network:outbound', 'webhooks:inbound', 'web:blocks'],
				outboundHosts: ['api.stripe.com'],
				csp: {
					scriptSrc: ['https://js.stripe.com'],
					connectSrc: ['https://api.stripe.com'],
					frameSrc: ['https://js.stripe.com']
				},
				permissionsPolicy: ['payment=(self)'],
				csrfExemptPaths: ['/api/public/integrations/payments-stripe/webhook']
			},
			secrets: [{ key: 'STRIPE_SECRET_KEY', label: 'Secret Key' }]
		});
		expect(res.ok).toBe(true);
		expect(res.manifest?.id).toBe('payments-stripe');
		expect(res.manifest?.permissions.csp?.scriptSrc).toEqual(['https://js.stripe.com']);
	});

	it('rejects unsafe CSP origins, localhost hosts, and arbitrary csrfExemptPaths', () => {
		const res = validateIntegrationManifest({
			id: 'bad-plugin',
			name: 'Bad',
			version: '1.0.0',
			description: 'Test',
			author: 'Test',
			permissions: {
				scopes: ['network:outbound'],
				outboundHosts: ['localhost'],
				csp: { scriptSrc: ['https://*.evil.com', 'http://insecure.example.com'] },
				csrfExemptPaths: ['/api/settings']
			}
		});
		expect(res.ok).toBe(false);
		expect(res.errors.length).toBeGreaterThanOrEqual(4);
	});

	it('produces deterministic canonical permissions strings', () => {
		const a = canonicalPermissionsString({
			scopes: ['secrets', 'db:scoped'],
			outboundHosts: ['b.example.com', 'a.example.com']
		});
		const b = canonicalPermissionsString({
			scopes: ['db:scoped', 'secrets'],
			outboundHosts: ['a.example.com', 'b.example.com']
		});
		expect(a).toBe(b);
	});

	it('merges CSP origins and Permissions-Policy safely', () => {
		const csp = mergeCspOrigins(["'self'"], ['https://js.stripe.com', 'https://js.stripe.com', 'http://bad.test']);
		expect(csp).toEqual(["'self'", 'https://js.stripe.com']);

		const pp = mergePermissionsPolicy(
			{ camera: '()', microphone: '()', geolocation: '()', payment: '()' },
			['payment=(self)', 'evil-feature=(self)']
		);
		expect(pp).toBe('camera=(), microphone=(), geolocation=(), payment=(self)');
	});
});

describe('integration secret vault', () => {
	const master = 'super-secret-master-key-for-unit-tests-1234';

	it('encrypts and decrypts secrets with matching tenant/integration scope', async () => {
		const scope = { userId: 'user-1', integrationId: 'payments-stripe', secretKey: 'STRIPE_SECRET_KEY' };
		const encrypted = await encryptSecret(master, scope, 'sk_test_12345');
		expect(encrypted.ciphertext.startsWith('v1:')).toBe(true);
		expect(encrypted.ciphertext).not.toContain('sk_test_12345');
		const decrypted = await decryptSecret(master, scope, encrypted);
		expect(decrypted).toBe('sk_test_12345');
	});

	it('rejects decryption when user_id or integration_id differs (AAD binding)', async () => {
		const scope = { userId: 'user-1', integrationId: 'payments-stripe', secretKey: 'STRIPE_SECRET_KEY' };
		const encrypted = await encryptSecret(master, scope, 'sk_test_12345');
		await expect(
			decryptSecret(master, { ...scope, userId: 'user-2' }, encrypted)
		).rejects.toThrow();
		await expect(
			decryptSecret(master, { ...scope, integrationId: 'other-plugin' }, encrypted)
		).rejects.toThrow();
	});
});

describe('built-in & reference manifests', () => {
	it('validates all built-in manifests and the Stripe Payments reference manifest', () => {
		for (const manifest of [...BUILTIN_INTEGRATIONS, STRIPE_PAYMENTS_REFERENCE_MANIFEST]) {
			const res = validateIntegrationManifest(manifest);
			expect(res.ok, `${manifest.id}: ${res.errors.join(', ')}`).toBe(true);
		}
	});
});

describe('inbound webhook HMAC verification', () => {
	const secret = 'whsec_test_secret_12345';
	const payload = JSON.stringify({ type: 'checkout.session.completed', id: 'evt_1' });

	it('verifies valid generic x-noruj-signature headers and rejects tampered payloads', async () => {
		const sig = await computeHmacSha256Hex(secret, payload);
		const ok = await verifyWebhookSignature({
			secret,
			payload,
			norujSignatureHeader: `sha256=${sig}`
		});
		expect(ok).toEqual({ valid: true, scheme: 'noruj' });

		const tampered = await verifyWebhookSignature({
			secret,
			payload: payload + ' ',
			norujSignatureHeader: `sha256=${sig}`
		});
		expect(tampered.valid).toBe(false);
		expect(tampered.reason).toBe('signature_mismatch');
	});

	it('verifies valid Stripe signatures and rejects expired timestamps', async () => {
		const now = 1_700_000_000;
		const sig = await computeHmacSha256Hex(secret, `${now}.${payload}`);
		const ok = await verifyWebhookSignature({
			secret,
			payload,
			stripeSignatureHeader: `t=${now},v1=${sig}`,
			nowUnixSeconds: now + 30
		});
		expect(ok).toEqual({ valid: true, scheme: 'stripe' });

		const expired = await verifyWebhookSignature({
			secret,
			payload,
			stripeSignatureHeader: `t=${now},v1=${sig}`,
			nowUnixSeconds: now + 999
		});
		expect(expired.valid).toBe(false);
		expect(expired.reason).toBe('timestamp_expired');
	});
});

describe('vault key rotation & webhook dispatcher', () => {
	it('encrypts with v2 dedicated key and still decrypts legacy v1 ciphertexts', async () => {
		const legacyKey = 'legacy-better-auth-secret-000000000000';
		const dedicatedKey = 'dedicated-vault-key-111111111111111111';
		const scope = { userId: 'user-1', integrationId: 'payments-stripe', secretKey: 'STRIPE_SECRET_KEY' };

		const legacyCt = await encryptSecret(legacyKey, scope, 'sk_legacy');
		expect(legacyCt.ciphertext.startsWith('v1:')).toBe(true);

		const rotatedKeys = { primary: dedicatedKey, primaryVersion: 'v2' as const, legacy: legacyKey };
		const newCt = await encryptSecret(rotatedKeys, scope, 'sk_rotated');
		expect(newCt.ciphertext.startsWith('v2:')).toBe(true);

		expect(await decryptSecret(rotatedKeys, scope, legacyCt)).toBe('sk_legacy');
		expect(await decryptSecret(rotatedKeys, scope, newCt)).toBe('sk_rotated');
	});

	it('dispatches verified Stripe webhook events cleanly', async () => {
		const handled = await dispatchWebhookEvent({
			userId: 'user-1',
			integrationId: 'payments-stripe',
			eventType: 'checkout.session.completed',
			payload: { type: 'checkout.session.completed' },
			rawBody: '{}',
			payloadSha256: 'abc',
			scheme: 'stripe',
			receivedAt: Date.now()
		});
		expect(handled).toEqual({ handled: true, action: 'stripe:checkout.session.completed' });

		const unknown = await dispatchWebhookEvent({
			userId: 'user-1',
			integrationId: 'custom-webhook',
			eventType: 'ping',
			payload: {},
			rawBody: '{}',
			payloadSha256: 'def',
			scheme: 'noruj',
			receivedAt: Date.now()
		});
		expect(unknown).toEqual({ handled: false, action: 'logged_only' });
	});
});
