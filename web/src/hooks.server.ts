import { building } from "$app/env";
import { redirect } from "@sveltejs/kit";
import type { Handle, HandleServerError } from "@sveltejs/kit/hooks";
import { env } from "cloudflare:workers";
import { fetchFlowSiteWithStatus, type SiteRedirectRule } from "#lib/server/flow-api";

const REDIRECT_CACHE_TTL_MS = 60_000;
const REDIRECT_FAILURE_BACKOFF_MS = 5_000;
let cachedRedirects: { rules: SiteRedirectRule[]; expiresAt: number } | null = null;

function shouldSkipRedirectLookup(pathname: string): boolean {
	return (
		pathname.startsWith("/_app/") ||
		pathname.startsWith("/favicon") ||
		pathname === "/robots.txt" ||
		pathname === "/sitemap.xml" ||
		pathname === "/rss.xml" ||
		pathname === "/security.txt" ||
		pathname.startsWith("/.well-known/") ||
		pathname.startsWith("/api/")
	);
}

function isSafeRedirectTarget(raw: string): boolean {
	const trimmed = raw.trim();
	if (!trimmed || /[\r\n\t\0]/.test(trimmed)) return false;
	if (trimmed.startsWith("/")) return !trimmed.startsWith("//");
	try {
		const url = new URL(trimmed);
		return url.protocol === "https:" || url.protocol === "http:";
	} catch {
		return false;
	}
}

function normalizePath(pathname: string): string {
	const collapsed = pathname.replace(/\/{2,}/g, "/");
	return collapsed.length > 1 && collapsed.endsWith("/") ? collapsed.slice(0, -1) : collapsed;
}

async function getCmsRedirects(locals: App.Locals): Promise<SiteRedirectRule[]> {
	if (building) return [];
	const now = Date.now();
	if (cachedRedirects && cachedRedirects.expiresAt > now) {
		return cachedRedirects.rules;
	}
	try {
		const { site, ok } = await fetchFlowSiteWithStatus();
		locals.site = site;
		if (ok) {
			const rules = site.redirects ?? [];
			cachedRedirects = { rules, expiresAt: now + REDIRECT_CACHE_TTL_MS };
			return rules;
		}
		const fallbackRules = cachedRedirects?.rules ?? [];
		cachedRedirects = { rules: fallbackRules, expiresAt: now + REDIRECT_FAILURE_BACKOFF_MS };
		return fallbackRules;
	} catch {
		const fallbackRules = cachedRedirects?.rules ?? [];
		cachedRedirects = { rules: fallbackRules, expiresAt: now + REDIRECT_FAILURE_BACKOFF_MS };
		return fallbackRules;
	}
}

function getFlowOrigin(): string {
	let raw: string | undefined;
	if (!building) {
		try {
			raw = (env as { FLOW_API_URL?: string } | undefined)?.FLOW_API_URL;
		} catch {
			// Prerendered routes cannot read cloudflare:workers env
		}
	}
	raw = raw || process.env.FLOW_API_URL || "http://localhost:5173";
	try {
		return new URL(raw).origin;
	} catch {
		return "http://localhost:5173";
	}
}

function buildSecurityHeaders(): Record<string, string> {
	const flowOrigin = getFlowOrigin();
	return {
		"x-content-type-options": "nosniff",
		"referrer-policy": "strict-origin-when-cross-origin",
		"x-frame-options": "SAMEORIGIN",
		"permissions-policy": "camera=(), microphone=(), geolocation=()",
		"content-security-policy": [
			"default-src 'self'",
			"script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
			"style-src 'self' 'unsafe-inline'",
			"img-src 'self' data: https: " + flowOrigin,
			"font-src 'self' data:",
			`connect-src 'self' ${flowOrigin} https://challenges.cloudflare.com`,
			"frame-src https://www.youtube-nocookie.com https://challenges.cloudflare.com",
			"object-src 'none'",
			"base-uri 'self'",
			"frame-ancestors 'self'",
			"form-action 'self'",
		].join("; "),
	};
}

export const handle: Handle = async ({ event, resolve }) => {
	if (
		(event.request.method === "GET" || event.request.method === "HEAD") &&
		!shouldSkipRedirectLookup(event.url.pathname)
	) {
		const norm = normalizePath(event.url.pathname);
		const rules = await getCmsRedirects(event.locals);
		const match = rules.find((r) => r.fromPath === norm);
		if (match && isSafeRedirectTarget(match.toPath)) {
			const target = match.toPath.startsWith("/") ? `${match.toPath}${event.url.search}` : match.toPath;
			redirect(match.statusCode, target);
		}
		const old = /^\/(?:projects|experiments|journal)(\/[^/]+)?\/?$/.exec(event.url.pathname);
		if (old) redirect(308, "/lab" + (old[1] ?? "") + event.url.search);
	}

	const response = await resolve(event);
	const headers = buildSecurityHeaders();
	if (event.url.protocol === "https:") {
		headers["strict-transport-security"] = "max-age=31536000; includeSubDomains";
	}
	for (const [key, value] of Object.entries(headers)) {
		if (!response.headers.has(key)) {
			response.headers.set(key, value);
		}
	}
	return response;
};

export const handleError: HandleServerError = ({ error, event }) => {
	const errorId = crypto.randomUUID();
	const message = error instanceof Error ? error.message : String(error);
	const redactedMessage = message
		.replace(/\b(?:Bearer|token|secret|password|api[_-]?key)\S*/gi, "[redacted]")
		.slice(0, 200);
	console.error("[web] Unhandled server error", {
		errorId,
		method: event.request.method,
		path: event.url.pathname,
		message: redactedMessage,
	});
	return { message: "Something went wrong" };
};
