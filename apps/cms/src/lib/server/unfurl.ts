import { error } from '@sveltejs/kit';
import { z } from 'zod';

export const unfurlSchema = z.object({ url: z.string().trim().min(1).max(2_000) }).strict();

export type LinkPreview = {
	url: string;
	title: string;
	description: string;
	siteName: string;
};

const MAX_REDIRECTS = 3;
const MAX_HTML_BYTES = 64_000;
const FETCH_TIMEOUT_MS = 5_000;

const BLOCKED_HOST_SUFFIXES = ['.localhost', '.local', '.internal', '.home.arpa'];

function isPrivateIpv4(octets: number[]): boolean {
	const [a, b] = octets;
	if (a === 0 || a === 10 || a === 127) return true;
	if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
	if (a === 169 && b === 254) return true; // link-local / cloud metadata
	if (a === 172 && b >= 16 && b <= 31) return true; // RFC 1918
	if (a === 192 && b === 168) return true; // RFC 1918
	if (a === 192 && b === 0) return true;
	if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
	if (a >= 224) return true; // multicast / reserved
	return false;
}

function parseIpv4Literal(host: string): number[] | null {
	const parts = host.split('.');
	if (parts.length !== 4) return null;
	const out: number[] = [];
	for (const p of parts) {
		if (!/^\d{1,3}$/.test(p)) return null;
		const n = Number(p);
		if (n < 0 || n > 255) return null;
		out.push(n);
	}
	return out;
}

function isBlockedIpv6(raw: string): boolean {
	const host = raw.toLowerCase();
	if (host === '::' || host === '::1' || host === '0:0:0:0:0:0:0:1') return true;
	// IPv4-mapped IPv6 addresses: e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1
	if (host.startsWith('::ffff:')) {
		const tail = host.slice('::ffff:'.length);
		const v4 = parseIpv4Literal(tail);
		if (v4) return isPrivateIpv4(v4);
		return true; // hex form or ambiguous: deny by default
	}
	const first = host.split(':')[0] ?? '';
	if (first.startsWith('fc') || first.startsWith('fd')) return true; // unique local
	if (first.startsWith('fe8') || first.startsWith('fe9') || first.startsWith('fea') || first.startsWith('feb')) return true; // link-local
	if (first.startsWith('ff')) return true; // multicast
	return false;
}

/**
 * Validates that a URL is safe to fetch from a Cloudflare Worker (SSRF defence).
 * Allows only public http(s) URLs with standard ports and no embedded credentials.
 */
export function validatePublicUrl(raw: string): URL {
	let parsed: URL;
	try {
		parsed = new URL(raw);
	} catch {
		throw new Error('Invalid URL');
	}
	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
		throw new Error('Only http and https URLs are allowed');
	}
	if (parsed.username || parsed.password) {
		throw new Error('URLs with credentials are not allowed');
	}
	if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
		throw new Error('Only standard HTTP(S) ports are allowed');
	}

	const host = parsed.hostname.toLowerCase();
	if (!host || host === 'localhost' || BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s))) {
		throw new Error('Host is not allowed');
	}

	// Block bracketed IPv6 literals if private/loopback/mapped.
	if (host.startsWith('[') && host.endsWith(']')) {
		if (isBlockedIpv6(host.slice(1, -1))) throw new Error('Private IPv6 address is not allowed');
		return parsed;
	}
	if (host.includes(':')) {
		if (isBlockedIpv6(host)) throw new Error('Private IPv6 address is not allowed');
		return parsed;
	}

	// Block bare numeric/hex/octal IPv4 obfuscations (e.g. http://2130706433 or http://0x7f000001).
	if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) {
		throw new Error('Numeric IP literals are not allowed');
	}

	const v4 = parseIpv4Literal(host);
	if (v4 && isPrivateIpv4(v4)) {
		throw new Error('Private IP address is not allowed');
	}

	return parsed;
}

const ENTITIES: Record<string, string> = {
	'&amp;': '&',
	'&lt;': '<',
	'&gt;': '>',
	'&quot;': '"',
	'&#39;': "'",
	'&apos;': "'"
};

export function decodeEntities(s: string): string {
	return s
		.replace(/&#(\d{1,7});/g, (_, n) => {
			const code = Number(n);
			return code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
		})
		.replace(/&#x([0-9a-f]{1,6});/gi, (_, h) => {
			const code = parseInt(h, 16);
			return code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
		})
		.replace(/&(?:amp|lt|gt|quot|#39|apos);/g, (m) => ENTITIES[m] ?? m)
		.replace(/\s+/g, ' ')
		.trim();
}

function readMeta(html: string, key: string): string {
	const re = new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*>`, 'i');
	const tag = html.match(re)?.[0];
	if (!tag) return '';
	const content = tag.match(/content=["']([^"']*)["']/i)?.[1] ?? '';
	return decodeEntities(content);
}

export function extractPreviewMeta(html: string, finalUrl: string): LinkPreview {
	const ogTitle = readMeta(html, 'og:title');
	const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '';
	const title = (ogTitle || decodeEntities(titleTag) || finalUrl).slice(0, 200);
	const description = (readMeta(html, 'og:description') || readMeta(html, 'description')).slice(0, 320);
	const siteName = (readMeta(html, 'og:site_name') || new URL(finalUrl).hostname).slice(0, 120);
	return { url: finalUrl, title, description, siteName };
}

export async function readHeadBytes(res: Response, maxBytes: number): Promise<string> {
	if (!res.body) return '';
	const reader = res.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	try {
		while (total < maxBytes) {
			const { done, value } = await reader.read();
			if (done) break;
			if (!value) continue;
			const take = Math.min(value.byteLength, maxBytes - total);
			chunks.push(take === value.byteLength ? value : value.subarray(0, take));
			total += take;
		}
	} finally {
		void reader.cancel().catch(() => {});
	}
	const merged = new Uint8Array(total);
	let offset = 0;
	for (const c of chunks) {
		merged.set(c, offset);
		offset += c.byteLength;
	}
	return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

export async function unfurlUrl(rawUrl: string, fetchImpl: typeof fetch = fetch): Promise<LinkPreview> {
	let current: URL;
	try {
		current = validatePublicUrl(rawUrl);
	} catch (e) {
		error(400, e instanceof Error ? e.message : 'URL is not allowed');
	}

	for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
		let res: Response;
		try {
			res = await fetchImpl(current.href, {
				method: 'GET',
				redirect: 'manual',
				headers: {
					Accept: 'text/html,application/xhtml+xml;q=0.9',
					'User-Agent': 'FlowLinkPreview/1.0'
				},
				signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
			});
		} catch (e) {
			if (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
				error(504, 'Fetching link preview timed out.');
			}
			error(502, 'Could not fetch link preview.');
		}

		if (res.status >= 300 && res.status < 400) {
			const location = res.headers.get('location');
			if (!location || hop === MAX_REDIRECTS) error(502, 'Too many redirects.');
			try {
				current = validatePublicUrl(new URL(location, current).href);
			} catch (e) {
				error(400, e instanceof Error ? e.message : 'Redirect target is not allowed');
			}
			continue;
		}

		if (!res.ok) error(502, `Remote site returned HTTP ${res.status}.`);
		const ct = (res.headers.get('content-type') ?? '').toLowerCase();
		if (!ct.includes('text/html') && !ct.includes('application/xhtml+xml')) {
			return { url: current.href, title: current.hostname, description: '', siteName: current.hostname };
		}
		const html = await readHeadBytes(res, MAX_HTML_BYTES);
		return extractPreviewMeta(html, current.href);
	}

	error(502, 'Could not fetch link preview.');
}
