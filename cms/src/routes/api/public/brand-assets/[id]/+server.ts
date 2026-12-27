import { error, json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { ALLOWED_BRAND_ASSET_TYPES } from '#lib/server/site-content.js';
import type { RequestHandler } from './$types';

const ASSET_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type BrandAssetRow = {
	r2_key: string;
	content_type: string;
	size: number;
};

function matchesIfNoneMatch(header: string | null, etag: string): boolean {
	if (!header) return false;
	const target = etag.trim().replace(/^W\//i, '');
	return header
		.split(',')
		.map((part) => part.trim())
		.some((candidate) => candidate === '*' || candidate.replace(/^W\//i, '') === target);
}

export const GET: RequestHandler = async ({ params, request }) => {
	const id = params.id ?? '';
	if (!ASSET_ID_RE.test(id)) error(404, 'Not found');

	if (!env.FILES) {
		return json(
			{ error: 'R2 storage (FILES) is not bound in this environment.' },
			{ status: 503 }
		);
	}

	const row = await env.DB.prepare(
		'SELECT r2_key, content_type, size FROM site_brand_assets WHERE id = ?1'
	)
		.bind(id)
		.first<BrandAssetRow>();

	if (!row || !ALLOWED_BRAND_ASSET_TYPES.has(row.content_type)) {
		error(404, 'Not found');
	}

	const obj = await env.FILES.get(row.r2_key);
	if (!obj) error(404, 'Not found');

	const headers: Record<string, string> = {
		'Content-Type': row.content_type,
		'Cache-Control': 'public, max-age=31536000, immutable',
		'Access-Control-Allow-Origin': '*',
		'Cross-Origin-Resource-Policy': 'cross-origin',
		'X-Content-Type-Options': 'nosniff',
		'Content-Security-Policy': "sandbox; default-src 'none'"
	};
	if (obj.httpEtag) {
		headers['ETag'] = obj.httpEtag;
		if (matchesIfNoneMatch(request.headers.get('if-none-match'), obj.httpEtag)) {
			await obj.body?.cancel?.();
			return new Response(null, { status: 304, headers });
		}
	}

	return new Response(obj.body, {
		headers: {
			...headers,
			'Content-Length': String(obj.size)
		}
	});
};
