import { expect, test } from '@playwright/test';
import { anonymous, BASE, INTRUDER, ME, PASSWORD, signedIn } from './helpers';

test.describe('authentication & access control', () => {
	test('anonymous API calls are rejected, pages redirect to /login', async () => {
		const anon = await anonymous();
		for (const path of ['/api/pages', '/api/me', '/api/pages?trash=1']) {
			const r = await anon.get(path);
			expect(r.status(), path).toBe(401);
		}
		const home = await anon.get('/', { maxRedirects: 0 });
		expect(home.status()).toBe(303);
		expect(home.headers()['location']).toContain('/login');
		expect((await anon.get('/login')).status()).toBe(200);
	});

	test('allow-listed user can sign in and sees their identity', async () => {
		const me = await signedIn(ME);
		const r = await me.get('/api/me');
		expect(r.status()).toBe(200);
		expect((await r.json()).email).toBe(ME);
	});

	test('an email that is NOT allow-listed cannot create an account or get a session', async () => {
		const anon = await anonymous();
		const up = await anon.post('/api/auth/sign-up/email', { data: { email: INTRUDER, password: PASSWORD, name: 'x' } });
		expect(up.ok()).toBeFalsy();
		const inn = await anon.post('/api/auth/sign-in/email', { data: { email: INTRUDER, password: PASSWORD } });
		expect(inn.ok()).toBeFalsy();
		expect((await anon.get('/api/me')).status()).toBe(401);
	});

	test('Google sign-in starts a PKCE authorization-code flow with the production callback shape', async () => {
		const anon = await anonymous();
		const r = await anon.post('/api/auth/sign-in/social', { data: { provider: 'google', callbackURL: '/' } });
		expect(r.status()).toBe(200);
		const { url } = await r.json();
		const u = new URL(url);
		expect(u.origin + u.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
		expect(u.searchParams.get('response_type')).toBe('code');
		expect(u.searchParams.get('code_challenge_method')).toBe('S256');
		expect(u.searchParams.get('code_challenge')).toBeTruthy();
		expect(u.searchParams.get('state')).toBeTruthy();
		expect(u.searchParams.get('redirect_uri')).toBe(`${BASE}/api/auth/callback/google`);
		expect(u.searchParams.get('scope')).toContain('email');
	});

	test('cross-origin writes are rejected (CSRF defence)', async () => {
		const me = await signedIn(ME);
		const r = await me.post('/api/pages', {
			data: { kind: 'doc', title: 'csrf' },
			headers: { Origin: 'https://evil.example' }
		});
		expect(r.status()).toBe(403);
	});

	test('responses carry security headers', async () => {
		const me = await signedIn(ME);
		const h = (await me.get('/api/pages')).headers();
		expect(h['x-content-type-options']).toBe('nosniff');
		expect(h['x-frame-options']).toBe('DENY');
		expect(h['referrer-policy']).toBe('same-origin');
	});

	test('signing out invalidates the session', async () => {
		const me = await signedIn(ME);
		expect((await me.get('/api/me')).status()).toBe(200);
		const out = await me.post('/api/auth/sign-out', { data: {} });
		expect(out.ok()).toBeTruthy();
		expect((await me.get('/api/me')).status()).toBe(401);
	});
});
