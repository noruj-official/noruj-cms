import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { getPublicSitePageBySlug } from '#lib/server/site-pages.js';
import type { RequestHandler } from './$types';

function matchesIfNoneMatch(header: string | null, etag: string): boolean {
	if (!header) return false;
	const target = etag.trim().replace(/^W\//i, '');
	return header
		.split(',')
		.map((part) => part.trim())
		.some((candidate) => candidate === '*' || candidate.replace(/^W\//i, '') === target);
}

export const GET: RequestHandler = async ({ params, request, setHeaders }) => {
	const page = await getPublicSitePageBySlug(env.DB, params.slug);
	if (!page) error(404, 'Page not found.');

	const body = JSON.stringify({ page });
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
	const hash = Array.from(new Uint8Array(digest).slice(0, 8))
		.map((b) => b.toString(16).padStart(2, '0'))
		.join('');
	const etag = `W/"${hash}"`;

	const headers: Record<string, string> = {
		'cache-control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600',
		'cache-tag': 'site-pages',
		etag,
		'access-control-allow-origin': '*'
	};
	setHeaders(headers);

	if (matchesIfNoneMatch(request.headers.get('if-none-match'), etag)) {
		return new Response(null, { status: 304, headers });
	}

	return new Response(body, {
		status: 200,
		headers: {
			...headers,
			'content-type': 'application/json; charset=utf-8'
		}
	});
};
