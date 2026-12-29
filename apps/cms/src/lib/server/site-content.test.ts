import { describe, expect, it } from 'vitest';
import {
	DEFAULT_SITE_CONTENT,
	cloneDefaultSiteContent,
	sanitizeSiteContent,
	sanitizeSiteUrl
} from '../site-content.js';

describe('sanitizeSiteUrl', () => {
	it('accepts https, http, and single-slash relative URLs', () => {
		expect(sanitizeSiteUrl('https://example.com/logo.png')).toBe('https://example.com/logo.png');
		expect(sanitizeSiteUrl('http://localhost:5173/api/public/brand-assets/123')).toBe(
			'http://localhost:5173/api/public/brand-assets/123'
		);
		expect(sanitizeSiteUrl('/favicon.svg')).toBe('/favicon.svg');
		expect(sanitizeSiteUrl('/api/public/brand-assets/abc-123')).toBe('/api/public/brand-assets/abc-123');
		expect(sanitizeSiteUrl('  https://example.org/about  ')).toBe('https://example.org/about');
	});

	it('rejects javascript:, data:, vbscript:, protocol-relative, and malformed URLs', () => {
		expect(sanitizeSiteUrl('javascript:alert(1)')).toBe('');
		expect(sanitizeSiteUrl('JAVASCRIPT:alert(1)')).toBe('');
		expect(sanitizeSiteUrl('data:text/html,<script>alert(1)</script>')).toBe('');
		expect(sanitizeSiteUrl('data:image/svg+xml,<svg onload=alert(1)>')).toBe('');
		expect(sanitizeSiteUrl('vbscript:msgbox(1)')).toBe('');
		expect(sanitizeSiteUrl('//evil.example/logo.png')).toBe('');
		expect(sanitizeSiteUrl('\\\\evil.example\\logo.png')).toBe('');
		expect(sanitizeSiteUrl('not a url')).toBe('');
		expect(sanitizeSiteUrl('   ')).toBe('');
	});

	it('falls back only when value is not a string', () => {
		expect(sanitizeSiteUrl(undefined, '/fallback')).toBe('/fallback');
		expect(sanitizeSiteUrl(null, '/fallback')).toBe('/fallback');
		expect(sanitizeSiteUrl('', '/fallback')).toBe('');
		expect(sanitizeSiteUrl('javascript:alert(1)', '/fallback')).toBe('');
	});
});

describe('sanitizeSiteContent', () => {
	it('returns neutral defaults for empty or invalid input', () => {
		expect(sanitizeSiteContent({})).toEqual(DEFAULT_SITE_CONTENT);
		expect(sanitizeSiteContent(null)).toEqual(DEFAULT_SITE_CONTENT);
		expect(sanitizeSiteContent('invalid')).toEqual(DEFAULT_SITE_CONTENT);
		expect(sanitizeSiteContent([])).toEqual(DEFAULT_SITE_CONTENT);
	});

	it('deep-merges partial overrides while preserving sibling defaults', () => {
		const merged = sanitizeSiteContent({
			brand: {
				name: 'Acme Lab',
				logoMode: 'image',
				logoUrl: '/api/public/brand-assets/11111111-1111-1111-1111-111111111111'
			},
			home: {
				headline: 'Hello world'
			},
			seo: {
				robotsAllow: false
			}
		});

		expect(merged.brand.name).toBe('Acme Lab');
		expect(merged.brand.logoMode).toBe('image');
		expect(merged.brand.logoUrl).toBe('/api/public/brand-assets/11111111-1111-1111-1111-111111111111');
		expect(merged.brand.tagline).toBe(DEFAULT_SITE_CONTENT.brand.tagline);
		expect(merged.brand.faviconUrl).toBe('/favicon.svg');
		expect(merged.home.headline).toBe('Hello world');
		expect(merged.home.eyebrow).toBe(DEFAULT_SITE_CONTENT.home.eyebrow);
		expect(merged.seo.robotsAllow).toBe(false);
		expect(merged.seo.title).toBe(DEFAULT_SITE_CONTENT.seo.title);
	});

	it('sanitizes malicious URLs, invalid enums, and bad emails', () => {
		const result = sanitizeSiteContent({
			brand: {
				name: '   ',
				logoUrl: 'javascript:alert(1)',
				logoDarkUrl: 'data:text/html,<script>alert(1)</script>',
				faviconUrl: '//evil.example/icon.ico',
				ogImageUrl: 'vbscript:1',
				logoVariant: 'z',
				logoTone: 'neon',
				logoMode: 'svg-inline'
			},
			seo: {
				siteUrl: 'javascript:void(0)',
				securityEmail: 'not-an-email'
			},
			social: {
				github: 'javascript:alert(1)',
				linkedin: 'https://linkedin.com/in/example',
				email: 'security@example.com'
			},
			header: {
				variant: 'glass-pill',
				ctaHref: 'data:text/html,hi',
				announcementHref: 'https://example.com/news'
			},
			footer: {
				links: [
					{ label: 'Docs', href: '/docs' },
					{ label: 'Bad', href: 'javascript:alert(1)' },
					{ label: '', href: '/missing-label' }
				]
			},
			about: {
				paragraphs: ['First paragraph', '   ', 'Second paragraph'],
				highlights: [
					{ title: 'Hardware', detail: 'Repair and prototyping' },
					{ title: '', detail: '' }
				]
			},
			videos: {
				eras: [
					{ from: '2026-01', title: 'Launch', note: 'Initial videos' },
					{ from: '2026-02', title: '', note: 'Should be dropped' }
				]
			}
		});

		expect(result.brand.name).toBe(DEFAULT_SITE_CONTENT.brand.name);
		expect(result.brand.logoUrl).toBe('');
		expect(result.brand.logoDarkUrl).toBe('');
		expect(result.brand.faviconUrl).toBe('');
		expect(result.brand.ogImageUrl).toBe('');
		expect(result.brand.logoVariant).toBe(DEFAULT_SITE_CONTENT.brand.logoVariant);
		expect(result.brand.logoTone).toBe(DEFAULT_SITE_CONTENT.brand.logoTone);
		expect(result.brand.logoMode).toBe(DEFAULT_SITE_CONTENT.brand.logoMode);

		expect(result.seo.siteUrl).toBe('');
		expect(result.seo.securityEmail).toBe('');
		expect(result.social.github).toBe('');
		expect(result.social.linkedin).toBe('https://linkedin.com/in/example');
		expect(result.social.email).toBe('security@example.com');
		expect(result.header.ctaHref).toBe('');
		expect(result.header.announcementHref).toBe('https://example.com/news');

		expect(result.footer.links).toEqual([{ label: 'Docs', href: '/docs' }]);
		expect(result.about.paragraphs).toEqual(['First paragraph', 'Second paragraph']);
		expect(result.about.highlights).toEqual([{ title: 'Hardware', detail: 'Repair and prototyping' }]);
		expect(result.videos.eras).toEqual([{ from: '2026-01', title: 'Launch', note: 'Initial videos' }]);
	});

	it('sanitizes and defaults regional and security seo fields with max lengths', () => {
		const defaults = sanitizeSiteContent({ seo: {} });
		expect(defaults.seo.locale).toBe('en-IN');
		expect(defaults.seo.language).toBe('en-in');
		expect(defaults.seo.currency).toBe('INR');
		expect(defaults.seo.currencySymbol).toBe('₹');
		expect(defaults.seo.securityExpires).toBe('');
		expect(defaults.seo.preferredLanguages).toBe('en');

		const custom = sanitizeSiteContent({
			seo: {
				locale: 'en-US\u0000',
				language: 'en-us',
				currency: 'USD-EXTRA-LONG',
				currencySymbol: '$123456789',
				securityExpires: '2027-12-31T00:00:00Z',
				preferredLanguages: 'en, hi, ' + 'x'.repeat(100)
			}
		});
		expect(custom.seo.locale).toBe('en-US');
		expect(custom.seo.language).toBe('en-us');
		expect(custom.seo.currency).toBe('USD-EXTR');
		expect(custom.seo.currencySymbol).toBe('$1234567');
		expect(custom.seo.securityExpires).toBe('2027-12-31T00:00:00Z');
		expect(custom.seo.preferredLanguages.length).toBe(64);
	});

	it('clones defaults without shared mutable array references', () => {
		const a = cloneDefaultSiteContent();
		const b = cloneDefaultSiteContent();
		a.footer.links.push({ label: 'Test', href: '/test' });
		expect(b.footer.links).toEqual([]);
	});

	it('contains no personal emails or domains in DEFAULT_SITE_CONTENT', () => {
		const serialized = JSON.stringify(DEFAULT_SITE_CONTENT);
		expect(serialized).not.toContain('@');
		expect(serialized).not.toContain('example.com');
		expect(serialized).not.toContain('noor');
		expect(serialized).not.toContain('Shaik');
	});
});
