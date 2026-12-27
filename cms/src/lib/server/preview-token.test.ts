import { describe, expect, it } from 'vitest';
import {
	DEFAULT_PREVIEW_TTL_MS,
	MAX_PREVIEW_TTL_MS,
	signPreviewToken,
	verifyPreviewToken
} from './preview-token.js';

const SECRET = 'test-preview-secret-key-at-least-32-chars';

describe('preview-token', () => {
	it('round-trips a valid token with and without entryId', async () => {
		const now = 1_700_000_000_000;
		const signed = await signPreviewToken(
			{ slug: 'my-draft-post', entryId: 'entry-123', now },
			SECRET
		);
		expect(signed.expiresAt).toBe(now + DEFAULT_PREVIEW_TTL_MS);

		const verified = await verifyPreviewToken(signed.token, SECRET, now + 1_000);
		expect(verified).toEqual({
			slug: 'my-draft-post',
			entryId: 'entry-123',
			exp: now + DEFAULT_PREVIEW_TTL_MS,
			kind: 'entry'
		});

		const withoutEntryId = await signPreviewToken({ slug: 'slug-only', now }, SECRET);
		const verifiedSlugOnly = await verifyPreviewToken(withoutEntryId.token, SECRET, now);
		expect(verifiedSlugOnly).toEqual({
			slug: 'slug-only',
			exp: now + DEFAULT_PREVIEW_TTL_MS,
			kind: 'entry'
		});
	});

	it('clamps ttlMs to MAX_PREVIEW_TTL_MS (24h)', async () => {
		const now = 1_700_000_000_000;
		const signed = await signPreviewToken(
			{ slug: 'long-lived', ttlMs: MAX_PREVIEW_TTL_MS * 10, now },
			SECRET
		);
		expect(signed.expiresAt).toBe(now + MAX_PREVIEW_TTL_MS);
	});

	it('rejects expired tokens', async () => {
		const now = 1_700_000_000_000;
		const signed = await signPreviewToken({ slug: 'expired-post', ttlMs: 5_000, now }, SECRET);

		expect(await verifyPreviewToken(signed.token, SECRET, now + 4_999)).not.toBeNull();
		expect(await verifyPreviewToken(signed.token, SECRET, now + 5_000)).toBeNull();
		expect(await verifyPreviewToken(signed.token, SECRET, now + 60_000)).toBeNull();
	});

	it('rejects tampered payloads and signatures', async () => {
		const now = 1_700_000_000_000;
		const signed = await signPreviewToken({ slug: 'draft-a', now }, SECRET);
		const [payloadPart, sigPart] = signed.token.split('.');

		// Replace payload with another slug while keeping the original signature
		const forgedPayload = btoa(
			JSON.stringify({ slug: 'draft-b', exp: now + DEFAULT_PREVIEW_TTL_MS, kind: 'entry' })
		)
			.replace(/\+/g, '-')
			.replace(/\//g, '_')
			.replace(/=+$/, '');
		expect(await verifyPreviewToken(`${forgedPayload}.${sigPart}`, SECRET, now)).toBeNull();

		// Flip a character in the signature
		const flippedChar = sigPart[0] === 'A' ? 'B' : 'A';
		const tamperedSig = `${flippedChar}${sigPart.slice(1)}`;
		expect(await verifyPreviewToken(`${payloadPart}.${tamperedSig}`, SECRET, now)).toBeNull();
	});

	it('rejects tokens verified with the wrong secret', async () => {
		const now = 1_700_000_000_000;
		const signed = await signPreviewToken({ slug: 'secret-test', now }, SECRET);
		expect(await verifyPreviewToken(signed.token, 'wrong-secret', now)).toBeNull();
	});

	it('rejects malformed tokens', async () => {
		expect(await verifyPreviewToken('', SECRET)).toBeNull();
		expect(await verifyPreviewToken('not-a-token', SECRET)).toBeNull();
		expect(await verifyPreviewToken('a.b.c', SECRET)).toBeNull();
		expect(await verifyPreviewToken('.sig', SECRET)).toBeNull();
		expect(await verifyPreviewToken('payload.', SECRET)).toBeNull();
		expect(await verifyPreviewToken('invalid!chars.sig', SECRET)).toBeNull();
		expect(await verifyPreviewToken('valid', '')).toBeNull();
	});
});
