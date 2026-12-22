import { redirect } from "@sveltejs/kit";
import type { Handle } from "@sveltejs/kit/hooks";

const SECURITY_HEADERS: Record<string, string> = {
	"x-content-type-options": "nosniff",
	"referrer-policy": "strict-origin-when-cross-origin",
	"x-frame-options": "SAMEORIGIN",
	"permissions-policy": "camera=(), microphone=(), geolocation=()",
	"content-security-policy": [
		"default-src 'self'",
		"script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
		"style-src 'self' 'unsafe-inline'",
		"img-src 'self' data: https:",
		"font-src 'self' data:",
		"connect-src 'self' https://flow.noruj.com https://challenges.cloudflare.com",
		"frame-src https://www.youtube-nocookie.com https://challenges.cloudflare.com",
		"object-src 'none'",
		"base-uri 'self'",
		"frame-ancestors 'self'",
		"form-action 'self'",
	].join("; "),
};

export const handle: Handle = async ({ event, resolve }) => {
	if (event.request.method === "GET" || event.request.method === "HEAD") {
		const old = /^\/(?:projects|experiments|journal)(\/[^/]+)?\/?$/.exec(event.url.pathname);
		if (old) redirect(308, "/lab" + (old[1] ?? "") + event.url.search);
	}

	const response = await resolve(event);
	for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
		if (!response.headers.has(key)) {
			response.headers.set(key, value);
		}
	}
	return response;
};
