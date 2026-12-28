import { describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
	env: { ALLOWED_EMAILS: 'owner@example.test' }
}));
import { isMcpOwnerEmail } from '#lib/server/allowlist.js';
import {
	isValidRedirectUri,
	normalizeResourceUri,
	sanitizeRequestedScope,
	scopeAllowsWrite,
	sha256Base64Url,
	timingSafeEqual,
	verifyPkceS256
} from './oauth.js';

describe('MCP owner authorization (ADMIN_EMAIL + ALLOWED_EMAILS)', () => {
	it('allows email when both ADMIN_EMAIL and ALLOWED_EMAILS match (case-insensitive)', () => {
		expect(isMcpOwnerEmail('Owner@Example.com', 'owner@example.com,other@example.com', 'owner@example.com')).toBe(true);
		expect(isMcpOwnerEmail('owner@example.com', 'OWNER@EXAMPLE.COM', 'Owner@Example.com')).toBe(true);
	});

	it('rejects non-admin email even if present in ALLOWED_EMAILS', () => {
		expect(isMcpOwnerEmail('owner@example.com', 'owner@example.com,other@example.com', 'other@example.com')).toBe(false);
	});

	it('rejects ADMIN_EMAIL if missing from ALLOWED_EMAILS', () => {
		expect(isMcpOwnerEmail('owner@example.com', 'someone@example.com', 'owner@example.com')).toBe(false);
	});

	it('falls back to ALLOWED_EMAILS when ADMIN_EMAIL is unset and fails closed when empty', () => {
		expect(isMcpOwnerEmail(undefined, 'owner@example.com', 'owner@example.com')).toBe(true);
		expect(isMcpOwnerEmail('', 'owner@example.com', 'other@example.com')).toBe(false);
		expect(isMcpOwnerEmail(undefined, '', 'owner@example.com')).toBe(false);
	});
});

describe('MCP OAuth 2.1 helpers', () => {
	it('verifies PKCE S256 challenge correctly', async () => {
		const verifier = 'a'.repeat(43) + '-._~12345';
		const challenge = await sha256Base64Url(verifier);
		expect(await verifyPkceS256(verifier, challenge)).toBe(true);
		expect(await verifyPkceS256(verifier + 'x', challenge)).toBe(false);
		expect(await verifyPkceS256('short', challenge)).toBe(false);
	});

	it('validates redirect URIs safely', () => {
		expect(isValidRedirectUri('https://chatgpt.com/connector_platform_oauth_redirect')).toBe(true);
		expect(isValidRedirectUri('http://127.0.0.1:54321/callback')).toBe(true);
		expect(isValidRedirectUri('http://localhost:8080/cb')).toBe(true);
		expect(isValidRedirectUri('antigravity://oauth/callback')).toBe(true);
		expect(isValidRedirectUri('http://evil.example.com/cb')).toBe(false);
		expect(isValidRedirectUri('https://user:pass@example.test/callback')).toBe(false);
		expect(isValidRedirectUri('about:blank')).toBe(false);
		expect(isValidRedirectUri('data:text/html,x')).toBe(false);
		expect(isValidRedirectUri('javascript:alert(1)')).toBe(false);
		expect(isValidRedirectUri('https://ok.example.com/cb#frag')).toBe(false);
	});

	it('normalizes resource URIs consistently', () => {
		expect(normalizeResourceUri('https://CMS.Example.com/mcp/', 'http://localhost:5173/mcp')).toBe(
			'https://cms.example.com/mcp'
		);
		expect(normalizeResourceUri('', 'https://cms.example.com/mcp')).toBe('https://cms.example.com/mcp');
	});

	it('sanitizes scopes and checks write permission', () => {
		expect(sanitizeRequestedScope('cms:read')).toBe('cms:read');
		expect(sanitizeRequestedScope('cms:read cms:write unknown')).toBe('cms:read cms:write');
		expect(sanitizeRequestedScope('')).toBe('cms:all');
		expect(scopeAllowsWrite('cms:all')).toBe(true);
		expect(scopeAllowsWrite('cms:write')).toBe(true);
		expect(scopeAllowsWrite('cms:read')).toBe(false);
	});

	it('performs constant-time comparison', () => {
		expect(timingSafeEqual('abc', 'abc')).toBe(true);
		expect(timingSafeEqual('abc', 'abd')).toBe(false);
		expect(timingSafeEqual('abc', 'abcd')).toBe(false);
	});
});
