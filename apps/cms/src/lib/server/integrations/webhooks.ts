/**
 * Constant-time HMAC-SHA256 webhook signature verification for declarative integrations.
 * Supports:
 *  - Generic: `x-noruj-signature: sha256=<hex>`
 *  - Stripe:  `stripe-signature: t=<unix>,v1=<hex>` (with 5-minute replay tolerance)
 */

const textEncoder = new TextEncoder();
const DEFAULT_TOLERANCE_SECONDS = 300;

function hexFromBuffer(buffer: ArrayBuffer): string {
	return Array.from(new Uint8Array(buffer))
		.map((b) => b.toString(16).padStart(2, '0'))
		.join('');
}

function timingSafeEqualHex(a: string, b: string): boolean {
	if (a.length !== b.length || a.length === 0) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) {
		diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	}
	return diff === 0;
}

export async function sha256Hex(raw: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(raw));
	return hexFromBuffer(digest);
}

export async function computeHmacSha256Hex(secret: string, message: string): Promise<string> {
	const key = await crypto.subtle.importKey(
		'raw',
		textEncoder.encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const sig = await crypto.subtle.sign('HMAC', key, textEncoder.encode(message));
	return hexFromBuffer(sig);
}

export async function verifyWebhookSignature(options: {
	secret: string;
	payload: string;
	norujSignatureHeader?: string | null;
	norujTimestampHeader?: string | null;
	stripeSignatureHeader?: string | null;
	nowUnixSeconds?: number;
	toleranceSeconds?: number;
}): Promise<{ valid: boolean; scheme: 'noruj' | 'stripe' | 'none'; reason?: string }> {
	const {
		secret,
		payload,
		norujSignatureHeader,
		norujTimestampHeader,
		stripeSignatureHeader,
		nowUnixSeconds = Math.floor(Date.now() / 1000),
		toleranceSeconds = DEFAULT_TOLERANCE_SECONDS
	} = options;

	if (!secret) return { valid: false, scheme: 'none', reason: 'missing_secret' };

	if (stripeSignatureHeader) {
		const parts = stripeSignatureHeader.split(',').map((p) => p.trim());
		const tParts = parts.filter((p) => p.startsWith('t='));
		const v1Parts = parts
			.filter((p) => p.startsWith('v1='))
			.map((p) => p.slice(3).toLowerCase())
			.filter((h) => /^[a-f0-9]{64}$/.test(h));
		if (tParts.length !== 1 || v1Parts.length === 0) {
			return { valid: false, scheme: 'stripe', reason: 'malformed_header' };
		}
		const tsRaw = tParts[0].slice(2);
		if (!/^\d+$/.test(tsRaw)) {
			return { valid: false, scheme: 'stripe', reason: 'malformed_header' };
		}
		const timestamp = Number(tsRaw);
		if (!Number.isSafeInteger(timestamp) || Math.abs(nowUnixSeconds - timestamp) > toleranceSeconds) {
			return { valid: false, scheme: 'stripe', reason: 'timestamp_expired' };
		}
		const expected = await computeHmacSha256Hex(secret, `${timestamp}.${payload}`);
		const matched = v1Parts.some((candidate) => timingSafeEqualHex(candidate, expected));
		return matched
			? { valid: true, scheme: 'stripe' }
			: { valid: false, scheme: 'stripe', reason: 'signature_mismatch' };
	}

	if (norujSignatureHeader) {
		const trimmed = norujSignatureHeader.trim().toLowerCase();
		if (!trimmed.startsWith('sha256=')) {
			return { valid: false, scheme: 'noruj', reason: 'malformed_header' };
		}
		const candidate = trimmed.slice(7);
		if (!/^[a-f0-9]{64}$/.test(candidate)) {
			return { valid: false, scheme: 'noruj', reason: 'malformed_header' };
		}
		if (norujTimestampHeader) {
			const tsRaw = norujTimestampHeader.trim();
			if (!/^\d+$/.test(tsRaw)) {
				return { valid: false, scheme: 'noruj', reason: 'malformed_header' };
			}
			const timestamp = Number(tsRaw);
			if (!Number.isSafeInteger(timestamp) || Math.abs(nowUnixSeconds - timestamp) > toleranceSeconds) {
				return { valid: false, scheme: 'noruj', reason: 'timestamp_expired' };
			}
			const expected = await computeHmacSha256Hex(secret, `${timestamp}.${payload}`);
			return timingSafeEqualHex(candidate, expected)
				? { valid: true, scheme: 'noruj' }
				: { valid: false, scheme: 'noruj', reason: 'signature_mismatch' };
		}
		const expected = await computeHmacSha256Hex(secret, payload);
		return timingSafeEqualHex(candidate, expected)
			? { valid: true, scheme: 'noruj' }
			: { valid: false, scheme: 'noruj', reason: 'signature_mismatch' };
	}

	return { valid: false, scheme: 'none', reason: 'missing_signature' };
}
