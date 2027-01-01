import { building, dev } from "$app/env";
import { redirect } from "@sveltejs/kit";
import type { Handle, HandleServerError } from "@sveltejs/kit/hooks";
import { env } from "cloudflare:workers";
import { getCmsBaseUrl } from "#lib/server/cms-url";
import { fetchCmsSite, type CmsSiteData, type SiteRedirectRule } from "#lib/server/cms-api";
import {
	mergeCspOrigins,
	mergePermissionsPolicy,
	type PublicIntegrationPolicy,
} from "#ui/integrations.js";
import { resolveAliasRedirect } from "#ui/site-domains.js";
import { designTokensToStyle } from "#ui/theme.js";

const REDIRECT_CACHE_TTL_MS = 30_000;
const REDIRECT_FAILURE_BACKOFF_MS = 5_000;
let cachedSite: { site: CmsSiteData | null; rules: SiteRedirectRule[]; integrations: PublicIntegrationPolicy[]; expiresAt: number } | null = null;

function shouldSkipRedirectLookup(pathname: string): boolean {
	return (
		pathname.startsWith("/_app/") ||
		pathname.startsWith("/favicon") ||
		pathname === "/robots.txt" ||
		pathname === "/sitemap.xml" ||
		pathname === "/rss.xml" ||
		pathname === "/security.txt" ||
		pathname === "/site.webmanifest" ||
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

async function getCmsRedirects(locals: App.Locals): Promise<{ rules: SiteRedirectRule[]; integrations: PublicIntegrationPolicy[] }> {
	if (building) return { rules: [], integrations: [] };
	const now = Date.now();
	if (!dev && cachedSite && cachedSite.expiresAt > now) {
		if (cachedSite.site) locals.site = cachedSite.site;
		return { rules: cachedSite.rules, integrations: cachedSite.integrations };
	}
	try {
		const site = await fetchCmsSite();
		locals.site = site;
		const rules = site.redirects ?? [];
		const integrations = site.integrations ?? [];
		cachedSite = { site, rules, integrations, expiresAt: now + REDIRECT_CACHE_TTL_MS };
		return { rules, integrations };
	} catch {
		const fallbackSite = cachedSite?.site ?? null;
		const fallbackRules = cachedSite?.rules ?? [];
		const fallbackIntegrations = cachedSite?.integrations ?? [];
		if (fallbackSite) locals.site = fallbackSite;
		cachedSite = { site: fallbackSite, rules: fallbackRules, integrations: fallbackIntegrations, expiresAt: now + REDIRECT_FAILURE_BACKOFF_MS };
		return { rules: fallbackRules, integrations: fallbackIntegrations };
	}
}

function buildSecurityHeaders(integrations: PublicIntegrationPolicy[] = []): Record<string, string> {
	const cmsOrigin = new URL(getCmsBaseUrl()).origin;
	const scriptSrc = mergeCspOrigins(
		["'self'", "'unsafe-inline'"],
		integrations.flatMap((i) => i.csp.scriptSrc ?? []),
	);
	const imgSrc = mergeCspOrigins(
		["'self'", "data:", "https:", cmsOrigin],
		integrations.flatMap((i) => i.csp.imgSrc ?? []),
	);
	const connectSrc = mergeCspOrigins(
		["'self'", cmsOrigin],
		integrations.flatMap((i) => i.csp.connectSrc ?? []),
	);
	const frameSrc = mergeCspOrigins(
		[],
		integrations.flatMap((i) => i.csp.frameSrc ?? []),
	);
	const permissionsPolicy = mergePermissionsPolicy(
		{ camera: "()", microphone: "()", geolocation: "()", payment: "()" },
		integrations.flatMap((i) => i.permissionsPolicy ?? []),
	);
	const directives = [
		"default-src 'self'",
		`script-src ${scriptSrc.join(" ")}`,
		"style-src 'self' 'unsafe-inline'",
		`img-src ${imgSrc.join(" ")}`,
		"font-src 'self' data:",
		`connect-src ${connectSrc.join(" ")}`,
		`frame-src ${frameSrc.length ? frameSrc.join(" ") : "'none'"}`,
		"object-src 'none'",
		"base-uri 'self'",
		"frame-ancestors 'self'",
		"form-action 'self'",
	];
	return {
		"x-content-type-options": "nosniff",
		"referrer-policy": "strict-origin-when-cross-origin",
		"x-frame-options": "SAMEORIGIN",
		"permissions-policy": permissionsPolicy,
		"content-security-policy": directives.join("; "),
	};
}

export const handle: Handle = async ({ event, resolve }) => {
	if (!building && !dev) {
		const runtimeEnv = env as { PUBLIC_BASE_URL?: string; SITE_ALIAS_DOMAINS?: string };
		const aliasRedirect = resolveAliasRedirect({
			requestUrl: event.url,
			canonicalBaseUrl: runtimeEnv.PUBLIC_BASE_URL ?? process.env.PUBLIC_BASE_URL,
			aliasDomains: runtimeEnv.SITE_ALIAS_DOMAINS ?? process.env.SITE_ALIAS_DOMAINS,
			method: event.request.method,
			isDev: dev || building,
		});
		if (aliasRedirect) {
			redirect(aliasRedirect.status, aliasRedirect.location);
		}
	}

	let activeIntegrations: PublicIntegrationPolicy[] = cachedSite?.integrations ?? [];
	if (
		(event.request.method === "GET" || event.request.method === "HEAD") &&
		!shouldSkipRedirectLookup(event.url.pathname)
	) {
		const norm = normalizePath(event.url.pathname);
		const { rules, integrations } = await getCmsRedirects(event.locals);
		activeIntegrations = integrations;
		const match = rules.find((r) => r.fromPath === norm);
		if (match && isSafeRedirectTarget(match.toPath)) {
			const target = match.toPath.startsWith("/") ? `${match.toPath}${event.url.search}` : match.toPath;
			redirect(match.statusCode, target);
		}
	}

	const ssrTheme = event.locals.site?.theme;
	const escapeAttr = (v: string) => v.replace(/[^a-z0-9-]/gi, "");
	const response = await resolve(event, {
		transformPageChunk: ({ html }) => {
			if (!ssrTheme) return html;
			const attrs: string[] = [];
			if (ssrTheme.accent) attrs.push(`data-accent="${escapeAttr(ssrTheme.accent)}"`);
			if (ssrTheme.template) attrs.push(`data-template="${escapeAttr(ssrTheme.template)}"`);
			if (ssrTheme.defaultMode === "dark" || ssrTheme.defaultMode === "light") {
				attrs.push(`data-theme="${ssrTheme.defaultMode}"`);
				attrs.push(`data-theme-mode="${ssrTheme.defaultMode}"`);
			}
			const tokenStyle = designTokensToStyle(ssrTheme.designTokens);
			if (tokenStyle) attrs.push(`style="${tokenStyle}"`);
			if (attrs.length === 0) return html;
			return html.replace("<html lang=\"en\">", `<html lang="en" ${attrs.join(" ")}>`);
		},
	});
	const headers = buildSecurityHeaders(activeIntegrations);
	if (!building && event.url.searchParams.has("preview")) {
		response.headers.set("cache-control", "private, no-store");
		response.headers.set("x-robots-tag", "noindex, nofollow");
		response.headers.set("referrer-policy", "no-referrer");
	}
	if (response.status >= 500) response.headers.set("cache-control", "no-store");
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
	console.error("[website] Unhandled server error", {
		errorId,
		method: event.request.method,
		path: event.url.pathname,
		message: redactedMessage,
	});
	return { message: "Something went wrong" };
};
