import { describe, expect, it, vi } from 'vitest';
import { extractPreviewMeta, unfurlUrl, validatePublicUrl } from './unfurl.js';

async function expectHttpStatus(fn: () => Promise<unknown>, status: number) {
	try {
		await fn();
		throw new Error(`Expected HTTP ${status}, but succeeded`);
	} catch (e: unknown) {
		expect((e as { status?: number }).status).toBe(status);
	}
}

describe('validatePublicUrl (SSRF allow/deny rules)', () => {
	it('allows public http and https URLs on standard ports', () => {
		expect(validatePublicUrl('https://example.com/path').hostname).toBe('example.com');
		expect(validatePublicUrl('http://example.org:80/a').hostname).toBe('example.org');
		expect(validatePublicUrl('https://example.org:443/b').hostname).toBe('example.org');
	});

	it.each([
		'file:///etc/passwd',
		'javascript:alert(1)',
		'data:text/html,<script>alert(1)</script>',
		'ftp://example.com/a',
		'https://user:pass@example.com/',
		'https://example.com:8080/',
		'http://localhost/',
		'http://localhost:80/',
		'http://sub.localhost/',
		'http://service.internal/',
		'http://printer.local/',
		'http://127.0.0.1/',
		'http://10.0.0.1/',
		'http://172.16.0.1/',
		'http://192.168.1.1/',
		'http://169.254.169.254/latest/meta-data/',
		'http://100.64.0.1/',
		'http://0.0.0.0/',
		'http://[::1]/',
		'http://[::ffff:127.0.0.1]/',
		'http://[fc00::1]/',
		'http://[fe80::1]/',
		'http://2130706433/',
		'http://0x7f000001/'
	])('blocks %s', (bad) => {
		expect(() => validatePublicUrl(bad)).toThrow();
	});
});

describe('extractPreviewMeta', () => {
	it('prefers og:title and decodes entities as plain text', () => {
		const html = `
			<html><head>
				<title>Fallback &amp; Title</title>
				<meta property="og:title" content="Flow &mdash; Docs &amp; Notes" />
				<meta name="description" content="Private &quot;workspace&quot; &#39;test&#39;" />
				<meta property="og:site_name" content="Example" />
			</head><body></body></html>
		`;
		expect(extractPreviewMeta(html, 'https://example.com/docs')).toEqual({
			url: 'https://example.com/docs',
			title: 'Flow &mdash; Docs & Notes',
			description: 'Private "workspace" \'test\'',
			siteName: 'Example'
		});
	});
});

describe('unfurlUrl', () => {
	it('rejects redirects to private/internal hosts', async () => {
		const fetchMock = vi.fn<typeof fetch>(async () =>
			new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data/' } })
		);
		await expectHttpStatus(() => unfurlUrl('https://example.com/go', fetchMock), 400);
	});

	it('returns parsed metadata for a safe HTML response', async () => {
		const fetchMock = vi.fn<typeof fetch>(async () =>
			new Response('<title>Hello World</title><meta property="og:description" content="A page">', {
				status: 200,
				headers: { 'content-type': 'text/html; charset=utf-8' }
			})
		);
		const out = await unfurlUrl('https://example.com/hello', fetchMock);
		expect(out).toEqual({
			url: 'https://example.com/hello',
			title: 'Hello World',
			description: 'A page',
			siteName: 'example.com'
		});
	});

	it('maps timeouts to HTTP 504', async () => {
		const fetchMock = vi.fn<typeof fetch>(async () => {
			const e = new Error('timeout');
			e.name = 'TimeoutError';
			throw e;
		});
		await expectHttpStatus(() => unfurlUrl('https://example.com/slow', fetchMock), 504);
	});
});
