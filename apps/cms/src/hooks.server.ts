import { json, redirect } from '@sveltejs/kit';
import type { Handle, HandleServerError } from '@sveltejs/kit/hooks';
import { building } from '$app/env';
import { svelteKitHandler } from 'better-auth/svelte-kit';
import { env } from 'cloudflare:workers';
import { isAllowedEmail } from '#lib/server/allowlist.js';
import { isForbiddenForm } from '#lib/server/form-origin.js';
import { createAuth } from '#lib/server/auth.js';
import { isThemeAccent, THEME_COLOR_DARK, THEME_COLOR_LIGHT } from '#ui/theme.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const SIGNED_WEBHOOK_RE = /^\/api\/public\/integrations\/[a-z0-9][a-z0-9-]{1,47}\/webhook$/;

// SvelteKit 3 passes every error here. Errors raised with `error(status, message)` carry a message we wrote and
// framework errors (404 routes) carry a safe one, so both keep their defaults (returning nothing); an error returned
// here would overwrite that message. Only unexpected errors are logged server-side with detail, and the client only
// ever sees a generic message for those.
export const handleError: HandleServerError = ({ error, event, kind }) => {
	if (kind !== 'unknown') return;
	const e = error as { message?: string; stack?: string } | undefined;
	console.error(`[error] ${event.request.method} ${event.url.pathname} :: ${e?.message}\n${e?.stack ?? JSON.stringify(error)}`);
	return { message: 'Internal Error' };
};

function withSecurityHeaders(
	res: Response,
	options?: { defaultPrivateNoStore?: boolean }
): Response {
	const headers = new Headers(res.headers);
	headers.set('X-Content-Type-Options', 'nosniff');
	headers.set('Referrer-Policy', 'same-origin');
	headers.set('X-Frame-Options', 'DENY');
	headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
	headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
	if (options?.defaultPrivateNoStore && !headers.has('cache-control')) {
		headers.set('cache-control', 'private, no-store');
	}
	if (env.BETTER_AUTH_URL.startsWith('https://')) {
		headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
	}
	return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export const handle: Handle = async ({ event, resolve }) => {
	const { pathname } = event.url;
	const isSignedWebhook = event.request.method === 'POST' && SIGNED_WEBHOOK_RE.test(pathname);
	// Run before any session lookup, including for public endpoints.
	if (!isSignedWebhook && isForbiddenForm(event.request)) {
		return withSecurityHeaders(new Response('Forbidden', { status: 403 }), { defaultPrivateNoStore: true });
	}
	const auth = createAuth();
	const isAuthApi = pathname.startsWith('/api/auth/');
	const isMcpProtocol =
		pathname === '/mcp' ||
		pathname.startsWith('/api/mcp/oauth/') ||
		pathname === '/.well-known/oauth-protected-resource' ||
		pathname === '/.well-known/oauth-protected-resource/mcp' ||
		pathname === '/.well-known/oauth-authorization-server' ||
		pathname === '/.well-known/openid-configuration';
	const isStatelessPublic =
		isMcpProtocol ||
		pathname.startsWith('/api/public/') ||
		pathname === '/manifest.webmanifest' ||
		pathname === '/robots.txt' ||
		pathname === '/sw.js' ||
		pathname === '/favicon.svg';
	const isPublic = isAuthApi || isStatelessPublic || pathname.startsWith('/s/');
	const isPrivateApi =
		pathname.startsWith('/api/') &&
		!pathname.startsWith('/api/public/') &&
		!pathname.startsWith('/api/mcp/oauth/') &&
		!isAuthApi;

	// CSRF defence in depth for cookie-authenticated mutations: a browser always sends Origin on cross-origin
	// writes. (Cookies are also SameSite=Lax.) Exempt stateless OAuth/MCP Bearer-token and signed webhook endpoints.
	if (!SAFE_METHODS.has(event.request.method) && !isMcpProtocol && !isSignedWebhook) {
		const origin = event.request.headers.get('origin');
		const secFetchSite = event.request.headers.get('sec-fetch-site');
		if (
			(origin && origin !== new URL(env.BETTER_AUTH_URL).origin) ||
			secFetchSite === 'cross-site'
		) {
			return withSecurityHeaders(new Response('Forbidden', { status: 403 }), {
				defaultPrivateNoStore: isPrivateApi
			});
		}
	}

	// Resolve the user. Every request re-checks the allow-list so removing an email locks that account out at once.
	event.locals.user = null;
	if (!building && !isAuthApi && !isStatelessPublic) {
		const session = await auth.api.getSession({ headers: event.request.headers });
		if (session && isAllowedEmail(env.ALLOWED_EMAILS, session.user.email)) {
			const { id, email, name, image } = session.user;
			event.locals.user = { id, email, name, image: image ?? null };
		}
	}

	if (!building && !isPublic && !event.locals.user) {
		if (pathname.startsWith('/api/')) {
			return withSecurityHeaders(json({ error: 'unauthorized' }, { status: 401 }), {
				defaultPrivateNoStore: isPrivateApi
			});
		}
		if (pathname !== '/login') {
			const next = `${pathname}${event.url.search}`;
			const loginUrl =
				pathname === '/mcp/authorize'
					? `/login?next=${encodeURIComponent(next)}`
					: '/login';
			redirect(303, loginUrl);
		}
	}
	if (event.locals.user && pathname === '/login') redirect(303, '/');

	const themeModeRaw = event.cookies.get('cms_theme_mode');
	const themeMode = themeModeRaw === 'light' || themeModeRaw === 'dark' ? themeModeRaw : null;
	const themeAccentRaw = event.cookies.get('cms_theme_accent');
	const themeAccent = isThemeAccent(themeAccentRaw) ? themeAccentRaw : null;

	const res = await svelteKitHandler({
		auth,
		event,
		resolve: (e) =>
			resolve(e, {
				transformPageChunk: ({ html }) => {
					let out = html;
					if (themeMode || themeAccent) {
						const attrs = [
							themeMode ? ` data-theme-mode="${themeMode}"` : '',
							themeAccent ? ` data-accent="${themeAccent}"` : ''
						].join('');
						out = out.replace('<html lang="en">', `<html lang="en"${attrs}>`);
					}
					if (themeMode === 'dark') {
						out = out.replace(
							`<meta name="theme-color" content="${THEME_COLOR_LIGHT}" />`,
							`<meta name="theme-color" content="${THEME_COLOR_DARK}" />`
						);
					}
					return out;
				}
			}),
		building
	});
	return withSecurityHeaders(res, { defaultPrivateNoStore: isPrivateApi });
};
