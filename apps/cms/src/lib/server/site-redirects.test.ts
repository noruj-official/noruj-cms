import { describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
	env: { ALLOWED_EMAILS: 'owner@example.test' }
}));
import {
	isSafeRedirectTarget,
	normalizeRedirectPath,
	redirectCreateSchema
} from './site-redirects.js';

describe('site-redirects validation', () => {
	it('normalizes paths consistently', () => {
		expect(normalizeRedirectPath('old-post/')).toBe('/old-post');
		expect(normalizeRedirectPath('///blog//post/?utm=1#top')).toBe('/blog/post');
		expect(normalizeRedirectPath('/')).toBe('/');
	});

	it('allows safe relative and http(s) targets only', () => {
		expect(isSafeRedirectTarget('/new-page')).toBe(true);
		expect(isSafeRedirectTarget('https://example.com/docs')).toBe(true);
		expect(isSafeRedirectTarget('//evil.com')).toBe(false);
		expect(isSafeRedirectTarget('javascript:alert(1)')).toBe(false);
		expect(isSafeRedirectTarget('data:text/html,<script>alert(1)</script>')).toBe(false);
		expect(isSafeRedirectTarget('/bad\r\nHeader: x')).toBe(false);
	});

	it('validates redirectCreateSchema and blocks self-redirects', () => {
		const ok = redirectCreateSchema.safeParse({
			fromPath: 'old-slug/',
			toPath: '/new-slug',
			statusCode: 301
		});
		expect(ok.success).toBe(true);
		if (ok.success) {
			expect(ok.data.fromPath).toBe('/old-slug');
			expect(ok.data.statusCode).toBe(301);
		}

		expect(
			redirectCreateSchema.safeParse({ fromPath: '/same', toPath: '/same/' }).success
		).toBe(false);
		expect(
			redirectCreateSchema.safeParse({ fromPath: '/', toPath: '/home' }).success
		).toBe(false);
	});
});
