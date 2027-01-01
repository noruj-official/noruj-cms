const DOMAIN_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export interface SiteDomainsResult {
	canonical: string;
	aliases: string[];
	domains: string[];
}

export interface ResolveSiteDomainsOptions {
	siteDomain?: string;
	/**
	 * Explicit alias hostnames (array or comma-separated string).
	 * Leave `undefined` to automatically add the bare zone alias when `siteDomain` is `www.<zone>`.
	 * Pass an empty array `[]` or empty string `""` to disable automatic aliasing.
	 */
	siteAliasDomains?: string | string[] | undefined;
	/** Optional CMS hostname guarded against accidental alias collision. */
	cmsDomain?: string;
}

export interface AliasRedirectOptions {
	requestUrl: URL;
	canonicalBaseUrl: string | undefined;
	aliasDomains: string | string[] | undefined;
	method?: string;
	isDev?: boolean;
}

export function isLocalHostname(hostname: string): boolean {
	const host = hostname.trim().toLowerCase().replace(/\.+$/, "");
	return /^(localhost|127\..*|0\.0\.0\.0|\[::1\]|::1)$/.test(host);
}

export function isValidDomainHostname(raw: string): boolean {
	if (!raw || raw.length > 253) return false;
	const labels = raw.split(".");
	if (labels.length < 2) return false;
	return labels.every((label) => DOMAIN_LABEL_RE.test(label));
}

export function normalizeDomainHostname(raw: unknown): string {
	const value = String(raw ?? "").trim().toLowerCase();
	if (!value) return "";
	if (
		value.includes("://") ||
		value.includes("/") ||
		value.includes("?") ||
		value.includes("#") ||
		value.includes("@") ||
		value.includes(":") ||
		value.includes("*") ||
		/\s/.test(value)
	) {
		throw new Error(
			`Invalid domain hostname "${raw}". Use a bare hostname without scheme, port, path, or wildcard.`,
		);
	}
	if (isLocalHostname(value)) {
		throw new Error(
			`Invalid domain hostname "${raw}". Localhost and loopback addresses cannot be configured as public domains.`,
		);
	}
	if (!isValidDomainHostname(value)) {
		throw new Error(
			`Invalid domain hostname "${raw}". Expected a valid DNS hostname (e.g. example.com).`,
		);
	}
	return value;
}

export function deriveApexAlias(canonicalDomain: string): string | null {
	const normalized = canonicalDomain.trim().toLowerCase();
	if (!normalized.startsWith("www.")) return null;
	const apex = normalized.slice(4);
	// Only derive apex when at least two labels remain (e.g. www.example.com -> example.com).
	return isValidDomainHostname(apex) ? apex : null;
}

export function parseSiteAliasInput(raw: string | string[] | undefined): string[] | undefined {
	if (raw === undefined || raw === null) return undefined;
	const items = Array.isArray(raw) ? raw : raw.split(",");
	const parsed: string[] = [];
	for (const item of items) {
		const trimmed = String(item ?? "").trim();
		if (!trimmed) continue;
		parsed.push(normalizeDomainHostname(trimmed));
	}
	return parsed;
}

/**
 * Resolves the canonical public website domain and its validated alias hostnames.
 * Duplicates (case-insensitive) and the canonical hostname itself are deduplicated/excluded.
 */
export function resolveSiteDomains(options: ResolveSiteDomainsOptions): SiteDomainsResult {
	const rawCanonical = String(options.siteDomain ?? "").trim();
	if (!rawCanonical) {
		return { canonical: "", aliases: [], domains: [] };
	}

	const canonical = normalizeDomainHostname(rawCanonical);
	const cmsHost = options.cmsDomain?.trim() ? normalizeDomainHostname(options.cmsDomain) : "";
	const explicitAliases = parseSiteAliasInput(options.siteAliasDomains);
	const candidates =
		explicitAliases !== undefined
			? explicitAliases
			: (() => {
					const apex = deriveApexAlias(canonical);
					return apex ? [apex] : [];
				})();

	const seen = new Set<string>([canonical]);
	const aliases: string[] = [];
	for (const alias of candidates) {
		if (cmsHost && alias === cmsHost) {
			throw new Error(`Alias domain "${alias}" cannot match the CMS domain "${cmsHost}".`);
		}
		if (seen.has(alias)) continue;
		seen.add(alias);
		aliases.push(alias);
	}

	return {
		canonical,
		aliases,
		domains: [canonical, ...aliases],
	};
}

/**
 * Returns a safe HTTPS redirect from a configured alias host to the canonical PUBLIC_BASE_URL,
 * preserving pathname and query string. Never redirects dev/localhost, canonical host, or unknown hosts.
 */
export function resolveAliasRedirect(
	options: AliasRedirectOptions,
): { status: 301 | 308; location: string } | null {
	if (options.isDev) return null;

	const requestHost = options.requestUrl.hostname.trim().toLowerCase();
	if (!requestHost || isLocalHostname(requestHost)) return null;

	const rawBase = options.canonicalBaseUrl?.trim();
	if (!rawBase) return null;

	let canonicalUrl: URL;
	try {
		canonicalUrl = new URL(rawBase);
	} catch {
		return null;
	}
	if (
		canonicalUrl.protocol !== "https:" ||
		canonicalUrl.username ||
		canonicalUrl.password ||
		canonicalUrl.search ||
		canonicalUrl.hash
	) {
		return null;
	}

	const canonicalHost = canonicalUrl.hostname.trim().toLowerCase();
	if (!canonicalHost || isLocalHostname(canonicalHost)) return null;
	if (requestHost === canonicalHost) return null;

	let aliases: string[];
	try {
		aliases = parseSiteAliasInput(options.aliasDomains) ?? [];
	} catch {
		return null;
	}
	if (!aliases.includes(requestHost)) return null;

	const target = new URL(canonicalUrl.origin);
	target.pathname = options.requestUrl.pathname;
	target.search = options.requestUrl.search;

	if (
		target.protocol !== "https:" ||
		target.origin !== canonicalUrl.origin ||
		target.hostname.toLowerCase() !== canonicalHost ||
		target.href === options.requestUrl.href
	) {
		return null;
	}

	const method = (options.method ?? "GET").toUpperCase();
	return {
		status: method === "GET" || method === "HEAD" ? 301 : 308,
		location: target.href,
	};
}
