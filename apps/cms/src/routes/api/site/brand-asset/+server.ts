import { error, json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { requireUser } from '#lib/server/http.js';
import { sniffImage } from '#lib/server/sniff.js';
import {
	BRAND_ASSET_KINDS,
	MAX_BRAND_ASSET_BYTES,
	extForBrandAssetType,
	isIcoBytes,
	isSafeSvgBytes,
	type BrandAssetKind
} from '#lib/server/site-content.js';
import type { RequestHandler } from './$types';

const RASTER_ALLOWED = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

const safeFilename = (raw: string, fallback: string) =>
	(raw || fallback)
		.replace(/[\r\n"\\\/]/g, '_')
		.replace(/[^\x20-\x7e]/g, '_')
		.trim()
		.slice(0, 180) || fallback;

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);

	if (!env.FILES) {
		return json(
			{ error: 'R2 storage (FILES) is not bound in this environment.' },
			{ status: 503 }
		);
	}

	let form: FormData;
	try {
		form = await event.request.formData();
	} catch {
		error(400, 'Expected multipart/form-data upload');
	}

	const file = form.get('file');
	const rawKind = String(form.get('kind') ?? '').trim();

	if (!(file instanceof File)) {
		error(400, 'Missing file field');
	}
	if (!BRAND_ASSET_KINDS.has(rawKind as BrandAssetKind)) {
		error(400, 'Invalid kind (expected logo, logo-dark, favicon, or og)');
	}
	const kind = rawKind as BrandAssetKind;

	if (file.size === 0) error(400, 'File is empty');
	if (file.size > MAX_BRAND_ASSET_BYTES) {
		error(413, 'File too large (max 2 MB)');
	}

	const bytes = new Uint8Array(await file.arrayBuffer());
	if (bytes.length > MAX_BRAND_ASSET_BYTES) {
		error(413, 'File too large (max 2 MB)');
	}

	let contentType: string | null = sniffImage(bytes);
	if (contentType && !RASTER_ALLOWED.has(contentType)) {
		contentType = null;
	}
	if (!contentType && isIcoBytes(bytes) && kind === 'favicon') {
		contentType = 'image/x-icon';
	}
	if (!contentType && kind !== 'og' && isSafeSvgBytes(bytes)) {
		contentType = 'image/svg+xml';
	}

	if (!contentType) {
		error(
			415,
			kind === 'og'
				? 'Unsupported OG image type (png, jpeg, webp, gif)'
				: 'Unsupported image type (png, jpeg, webp, gif, ico for favicon, or safe svg)'
		);
	}

	const id = crypto.randomUUID();
	const ext = extForBrandAssetType(contentType);
	const r2Key = `public-brand/${user.id}/${id}.${ext}`;
	const filename = safeFilename(file.name, `${kind}.${ext}`);
	const now = Date.now();

	await env.FILES.put(r2Key, bytes, { httpMetadata: { contentType } });
	try {
		await env.DB.prepare(
			`INSERT INTO site_brand_assets (id, user_id, kind, r2_key, content_type, filename, size, created_at)
			 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`
		)
			.bind(id, user.id, kind, r2Key, contentType, filename, bytes.length, now)
			.run();
	} catch (e) {
		await env.FILES.delete(r2Key).catch(() => {});
		throw e;
	}

	return json({
		url: `/api/public/brand-assets/${id}`,
		id,
		contentType,
		size: bytes.length
	});
};
