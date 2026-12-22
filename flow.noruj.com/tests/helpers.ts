import { request, type APIRequestContext } from '@playwright/test';

export const BASE = 'http://localhost:5173';
// Same value the local login page shows (DEV_PASSWORD in src/lib/server/auth.ts).
export const PASSWORD = 'correct-horse-battery-staple';
// Allow-listed by cloudflare.config.ts (local mode only).
export const ME = 'me@example.test';
export const OTHER = 'other@example.test';
export const INTRUDER = 'intruder@example.test'; // NOT allow-listed

// Origin header mimics a same-origin browser request; Better Auth checks it for cookie-bearing writes.
const headers = { Origin: BASE };

/** A fresh cookie jar signed in as `email` (signs up on first use, signs in afterwards). */
export async function signedIn(email: string): Promise<APIRequestContext> {
	const ctx = await request.newContext({ baseURL: BASE, extraHTTPHeaders: headers });
	let res = await ctx.post('/api/auth/sign-in/email', { data: { email, password: PASSWORD } });
	if (!res.ok()) {
		res = await ctx.post('/api/auth/sign-up/email', { data: { email, password: PASSWORD, name: email.split('@')[0] } });
	}
	if (!res.ok()) throw new Error(`could not sign in as ${email}: ${res.status()} ${await res.text()}`);
	return ctx;
}

export async function anonymous(): Promise<APIRequestContext> {
	return request.newContext({ baseURL: BASE, extraHTTPHeaders: headers });
}

// 1x1 transparent PNG
export const PNG_1PX = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
	'base64'
);

export const uniq = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
