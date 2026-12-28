import { z } from 'zod';

export const DEFAULT_PREVIEW_TTL_MS = 900_000; // 15 minutes
export const MAX_PREVIEW_TTL_MS = 86_400_000; // 24 hours

export const previewTokenPayloadSchema = z.object({
	slug: z.string().trim().min(1).max(160),
	entryId: z.string().trim().min(1).max(120).optional(),
	pageId: z.string().trim().min(1).max(120).optional(),
	exp: z.number().int().positive(),
	kind: z.enum(['entry', 'page', 'chrome']).default('entry')
});

export type PreviewTokenPayload = z.infer<typeof previewTokenPayloadSchema>;

export interface SignPreviewTokenInput {
	slug: string;
	kind?: 'entry' | 'page' | 'chrome';
	entryId?: string;
	pageId?: string;
	ttlMs?: number;
	now?: number;
}

export interface SignedPreviewToken {
	token: string;
	expiresAt: number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const BASE64URL_SEGMENT_RE = /^[A-Za-z0-9_-]+$/;

function bytesToBase64Url(bytes: Uint8Array): string {
	let binary = '';
	const chunkSize = 0x8000;
	for (let i = 0; i < bytes.length; i += chunkSize) {
		binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
	}
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input: string): Uint8Array | null {
	if (!input || !BASE64URL_SEGMENT_RE.test(input)) return null;
	const padded = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=');
	try {
		const binary = atob(padded);
		const bytes = new Uint8Array(binary.length);
		for (let i = 0; i < binary.length; i++) {
			bytes[i] = binary.charCodeAt(i);
		}
		return bytes;
	} catch {
		return null;
	}
}

function importHmacKey(secret: string, usages: KeyUsage[]): Promise<CryptoKey> {
	return crypto.subtle.importKey(
		'raw',
		encoder.encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		usages
	);
}

/**
 * Signs a draft preview token using HMAC-SHA256 (Web Crypto API, safe for Cloudflare Workers).
 */
export async function signPreviewToken(
	input: SignPreviewTokenInput,
	secret: string
): Promise<SignedPreviewToken> {
	if (!secret) {
		throw new Error('Preview token signing secret is required');
	}

	const now = input.now ?? Date.now();
	const rawTtl = input.ttlMs ?? DEFAULT_PREVIEW_TTL_MS;
	const ttlMs = Number.isFinite(rawTtl) && rawTtl > 0
		? Math.min(Math.trunc(rawTtl), MAX_PREVIEW_TTL_MS)
		: DEFAULT_PREVIEW_TTL_MS;
	const expiresAt = now + ttlMs;

	const payload = previewTokenPayloadSchema.parse({
		slug: input.slug,
		...(input.entryId ? { entryId: input.entryId } : {}),
		...(input.pageId ? { pageId: input.pageId } : {}),
		exp: expiresAt,
		kind: input.kind ?? 'entry'
	});

	const payloadPart = bytesToBase64Url(encoder.encode(JSON.stringify(payload)));
	const key = await importHmacKey(secret, ['sign']);
	const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(payloadPart));
	const signaturePart = bytesToBase64Url(new Uint8Array(signature));

	return {
		token: `${payloadPart}.${signaturePart}`,
		expiresAt
	};
}

/**
 * Verifies an HMAC-SHA256 signed preview token using constant-time `crypto.subtle.verify`.
 * Returns `null` for malformed, tampered, wrong-secret, or expired tokens.
 */
export async function verifyPreviewToken(
	token: string,
	secret: string,
	now: number = Date.now()
): Promise<PreviewTokenPayload | null> {
	if (!token || !secret) return null;

	const parts = token.split('.');
	if (parts.length !== 2) return null;
	const [payloadPart, signaturePart] = parts;
	if (!payloadPart || !signaturePart) return null;

	const sigBytes = base64UrlToBytes(signaturePart);
	const payloadBytes = base64UrlToBytes(payloadPart);
	if (!sigBytes || !payloadBytes) return null;

	const key = await importHmacKey(secret, ['verify']);
	const valid = await crypto.subtle.verify(
		'HMAC',
		key,
		sigBytes.buffer as ArrayBuffer,
		encoder.encode(payloadPart)
	);
	if (!valid) return null;

	let raw: unknown;
	try {
		raw = JSON.parse(decoder.decode(payloadBytes));
	} catch {
		return null;
	}

	const parsed = previewTokenPayloadSchema.safeParse(raw);
	if (!parsed.success) return null;
	if (parsed.data.exp <= now) return null;

	return parsed.data;
}
