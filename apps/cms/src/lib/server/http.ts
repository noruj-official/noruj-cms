import { error, type RequestEvent } from '@sveltejs/kit';
import type { ZodType } from 'zod';

export function requireUser(event: RequestEvent) {
	if (!event.locals.user) error(401, 'unauthorized');
	return event.locals.user;
}

/** Parses + validates a JSON body. Rejects oversized bodies before parsing. */
export async function parseBody<T>(event: RequestEvent, schema: ZodType<T>, maxBytes = 2_000_000): Promise<T> {
	const declared = Number(event.request.headers.get('content-length') ?? 0);
	if (declared > maxBytes) error(413, 'payload too large');
	const text = await event.request.text();
	if (new TextEncoder().encode(text).length > maxBytes) error(413, 'payload too large');
	let raw: unknown;
	try {
		raw = JSON.parse(text);
	} catch {
		error(400, 'invalid JSON');
	}
	const parsed = schema.safeParse(raw);
	if (!parsed.success) {
		error(400, parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '));
	}
	return parsed.data;
}

export const byteLength = (s: string): number => new TextEncoder().encode(s).length;
