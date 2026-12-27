import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { sniffImage } from './sniff.js';

export { sniffImage };

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;
const KEY_RE = /^[A-Za-z0-9_-]{8,64}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const INLINE_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif']);

const safeFilename = (raw: string, fallback: string) =>
	(raw || fallback)
		.replace(/[\r\n"\\\/]/g, '_')
		.replace(/[^\x20-\x7e]/g, '_')
		.trim()
		.slice(0, 180) || fallback;

export type StoredFile = { key: string; url: string; content_type: string; size: number; filename: string };

export async function saveImage(userId: string, file: File): Promise<StoredFile> {
	if (file.size === 0) error(400, 'empty file');
	if (file.size > MAX_IMAGE_BYTES) error(413, 'image too large (max 10 MB)');
	const bytes = new Uint8Array(await file.arrayBuffer());
	const contentType = sniffImage(bytes);
	if (!contentType) error(415, 'unsupported image type (png, jpeg, gif, webp, avif)');

	const key = `${userId}/${crypto.randomUUID()}`;
	const filename = (file.name || 'image').slice(0, 200);
	await env.FILES.put(key, bytes, { httpMetadata: { contentType } });
	try {
		await env.DB.prepare('INSERT INTO files (key, user_id, filename, content_type, size, created_at) VALUES (?, ?, ?, ?, ?, ?)')
			.bind(key, userId, filename, contentType, bytes.length, Date.now())
			.run();
	} catch (e) {
		await env.FILES.delete(key).catch(() => {}); // don't leave an unindexed object behind
		throw e;
	}
	return { key, url: `/api/files/${key}`, content_type: contentType, size: bytes.length, filename };
}

/**
 * Stores a non-image file attachment in R2. Always stored as `application/octet-stream` unless it is a safe
 * raster image, and always served with `Content-Disposition: attachment`, `nosniff`, and a sandboxed CSP.
 */
export async function saveAttachment(userId: string, file: File): Promise<StoredFile> {
	if (file.size === 0) error(400, 'empty file');
	if (file.size > MAX_ATTACHMENT_BYTES) error(413, 'file too large (max 15 MB)');
	const bytes = new Uint8Array(await file.arrayBuffer());
	const sniffed = sniffImage(bytes);
	const contentType = sniffed ?? 'application/octet-stream';

	const key = `${userId}/${crypto.randomUUID()}`;
	const filename = safeFilename(file.name, 'attachment');
	await env.FILES.put(key, bytes, { httpMetadata: { contentType } });
	try {
		await env.DB.prepare('INSERT INTO files (key, user_id, filename, content_type, size, created_at) VALUES (?, ?, ?, ?, ?, ?)')
			.bind(key, userId, filename, contentType, bytes.length, Date.now())
			.run();
	} catch (e) {
		await env.FILES.delete(key).catch(() => {});
		throw e;
	}
	return { key, url: `/api/files/${key}?download=1`, content_type: contentType, size: bytes.length, filename };
}

/** Streams a file the user owns. Keys are `<userId>/<uuid>`; ownership is verified against D1, not just the prefix. */
export async function serveImage(userId: string, key: string, forceDownload = false): Promise<Response> {
	if (!KEY_RE.test(key) || !key.startsWith(`${userId}/`)) error(404, 'not found');
	const meta = await env.DB.prepare('SELECT content_type, filename FROM files WHERE key = ? AND user_id = ?')
		.bind(key, userId)
		.first<{ content_type: string; filename: string }>();
	if (!meta) error(404, 'not found');
	const obj = await env.FILES.get(key);
	if (!obj) error(404, 'not found');
	const asDownload = forceDownload || !INLINE_IMAGE_TYPES.has(meta.content_type);
	const disposition = asDownload ? `attachment; filename="${safeFilename(meta.filename, 'file')}"` : 'inline';
	return new Response(obj.body, {
		headers: {
			'Content-Type': asDownload ? 'application/octet-stream' : meta.content_type,
			'Content-Length': String(obj.size),
			// Private (per-user) but immutable: keys are random and never reused.
			'Cache-Control': 'private, max-age=31536000, immutable',
			'Content-Disposition': disposition,
			'X-Content-Type-Options': 'nosniff',
			'Content-Security-Policy': "default-src 'none'; sandbox"
		}
	});
}
