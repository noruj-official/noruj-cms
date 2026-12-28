import { getFlowBaseUrl } from '#lib/server/cms-url';
import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params }) => {
	let res: Response;
	try {
		res = await fetch(`${getFlowBaseUrl()}/api/public/forms/${encodeURIComponent(params.slug)}`, {
			signal: AbortSignal.timeout(5_000)
		});
	} catch {
		error(502, 'Could not load form.');
	}
	if (!res.ok) {
		const errBody = (await res.json().catch(() => null)) as { message?: string } | null;
		return json(
			{ message: errBody?.message || 'Form not found.' },
			{ status: res.status >= 400 && res.status < 500 ? res.status : 502 }
		);
	}
	const data = await res.json();
	return json(data, {
		headers: { 'cache-control': 'public, max-age=30, stale-while-revalidate=120' }
	});
};

export const POST: RequestHandler = async ({ params, request }) => {
	const raw = await request.text();
	if (raw.length > 32_000) {
		error(413, 'Submission payload is too large.');
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		error(400, 'Invalid JSON body.');
	}

	const headers: Record<string, string> = { 'content-type': 'application/json' };
	const clientIp = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for');
	if (clientIp) headers['x-forwarded-for'] = clientIp;
	const origin = request.headers.get('origin');
	if (origin) headers['x-noruj-origin'] = origin;
	const referer = request.headers.get('referer');
	if (referer) headers['referer'] = referer;
	const ua = request.headers.get('user-agent');
	if (ua) headers['user-agent'] = ua;

	let res: Response;
	try {
		res = await fetch(`${getFlowBaseUrl()}/api/public/forms/${encodeURIComponent(params.slug)}`, {
			method: 'POST',
			headers,
			body: JSON.stringify(parsed),
			signal: AbortSignal.timeout(8_000)
		});
	} catch {
		error(502, 'Could not submit form right now. Please try again later.');
	}

	const data = await res.json().catch(() => null);
	if (!res.ok) {
		return json(
			data ?? { message: 'Could not submit form. Please check your entries.' },
			{ status: res.status >= 400 && res.status < 500 ? res.status : 502 }
		);
	}

	return json(data ?? { ok: true }, { status: 201 });
};
