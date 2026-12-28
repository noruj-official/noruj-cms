import { env } from 'cloudflare:workers';
import { isMcpOwnerEmail } from '#lib/server/allowlist.js';
import { SERVER_DESCRIPTION, SERVER_TITLE } from './context.js';

export const MCP_SCOPE_ALL = 'cms:all';
export const MCP_SCOPE_READ = 'cms:read';
export const MCP_SCOPE_WRITE = 'cms:write';
export const SUPPORTED_SCOPES = [MCP_SCOPE_ALL, MCP_SCOPE_READ, MCP_SCOPE_WRITE] as const;

export const AUTH_CODE_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const ACCESS_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export interface McpUser {
	id: string;
	email: string;
	name: string;
	image: string | null;
	scope: string;
	clientId: string;
	resource: string;
}

export interface OAuthClientRecord {
	client_id: string;
	client_name: string;
	redirect_uris: string[];
	grant_types: string[];
	response_types: string[];
	token_endpoint_auth_method: 'none' | 'client_secret_post' | 'client_secret_basic';
	client_secret_hash: string | null;
	scope: string;
	created_at: number;
}

type OAuthClientRow = Omit<OAuthClientRecord, 'redirect_uris' | 'grant_types' | 'response_types'> & {
	redirect_uris: string;
	grant_types: string;
	response_types: string;
};

type OAuthCodeRow = {
	code_hash: string;
	client_id: string;
	user_id: string;
	redirect_uri: string;
	scope: string;
	resource: string;
	code_challenge: string;
	code_challenge_method: string;
	expires_at: number;
	used_at: number | null;
};

type OAuthTokenRow = {
	id: string;
	token_hash: string;
	token_type: 'access' | 'refresh';
	client_id: string;
	user_id: string;
	scope: string;
	resource: string;
	family_id: string;
	expires_at: number;
	revoked_at: number | null;
};

/** Optional ADMIN_EMAIL binding (falls back cleanly when not bound on the Worker). */
export function getConfiguredAdminEmail(): string | undefined {
	const rec = env as unknown as Record<string, unknown>;
	const raw = rec.ADMIN_EMAIL;
	return typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
}

export function isAuthorizedMcpOwner(email: string | null | undefined): boolean {
	return isMcpOwnerEmail(getConfiguredAdminEmail(), env.ALLOWED_EMAILS, email);
}

/** Canonical public origin of the CMS Worker (issuer & resource host). */
export function getMcpIssuer(requestOrigin?: string): string {
	const configured = (env.BETTER_AUTH_URL ?? '').trim().replace(/\/+$/, '');
	if (configured) return configured;
	if (requestOrigin) return requestOrigin.replace(/\/+$/, '');
	return 'http://localhost:5173';
}

export function getMcpResourceUrl(requestOrigin?: string): string {
	return `${getMcpIssuer(requestOrigin)}/mcp`;
}

/** Normalize a resource URI for audience comparison (strip trailing slash, lowercase origin). */
export function normalizeResourceUri(raw: string | null | undefined, fallback: string): string {
	const value = (raw ?? '').trim();
	if (!value) return fallback;
	try {
		const u = new URL(value);
		const path = u.pathname.replace(/\/+$/, '');
		return `${u.origin.toLowerCase()}${path}`;
	} catch {
		return value.replace(/\/+$/, '');
	}
}

export function getProtectedResourceMetadata(requestOrigin?: string) {
	const issuer = getMcpIssuer(requestOrigin);
	const resource = `${issuer}/mcp`;
	const displayName = env.APP_NAME || SERVER_TITLE;
	return {
		resource,
		authorization_servers: [issuer],
		scopes_supported: [...SUPPORTED_SCOPES],
		bearer_methods_supported: ['header'],
		resource_name: displayName,
		resource_description: SERVER_DESCRIPTION,
		description: SERVER_DESCRIPTION,
		resource_documentation: `${issuer}/mcp/authorize`
	};
}

export function getAuthorizationServerMetadata(requestOrigin?: string) {
	const issuer = getMcpIssuer(requestOrigin);
	return {
		issuer,
		authorization_endpoint: `${issuer}/mcp/authorize`,
		token_endpoint: `${issuer}/api/mcp/oauth/token`,
		registration_endpoint: `${issuer}/api/mcp/oauth/register`,
		revocation_endpoint: `${issuer}/api/mcp/oauth/revoke`,
		response_types_supported: ['code'],
		response_modes_supported: ['query'],
		grant_types_supported: ['authorization_code', 'refresh_token'],
		code_challenge_methods_supported: ['S256'],
		token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
		scopes_supported: [...SUPPORTED_SCOPES],
		service_documentation: `${issuer}/mcp`
	};
}

export function buildWwwAuthenticateHeader(
	requestOrigin?: string,
	options?: { error?: string; errorDescription?: string; scope?: string }
): string {
	const issuer = getMcpIssuer(requestOrigin);
	const parts = [`resource_metadata="${issuer}/.well-known/oauth-protected-resource"`];
	if (options?.scope) parts.push(`scope="${options.scope}"`);
	if (options?.error) parts.push(`error="${options.error}"`);
	if (options?.errorDescription) {
		const safeDesc = options.errorDescription.replace(/"/g, "'");
		parts.push(`error_description="${safeDesc}"`);
	}
	return `Bearer ${parts.join(', ')}`;
}

// --------------------------------------------------------------------------- crypto helpers

function toBase64Url(bytes: Uint8Array): string {
	let binary = '';
	for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function randomToken(byteLength = 32): string {
	const bytes = new Uint8Array(byteLength);
	crypto.getRandomValues(bytes);
	return toBase64Url(bytes);
}

export async function sha256Base64Url(input: string): Promise<string> {
	const data = new TextEncoder().encode(input);
	const digest = await crypto.subtle.digest('SHA-256', data);
	return toBase64Url(new Uint8Array(digest));
}

export async function sha256Hex(input: string): Promise<string> {
	const data = new TextEncoder().encode(input);
	const digest = await crypto.subtle.digest('SHA-256', data);
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function timingSafeEqual(a: string, b: string): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) {
		diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	}
	return diff === 0;
}

export async function verifyPkceS256(verifier: string, challenge: string): Promise<boolean> {
	if (!verifier || verifier.length < 43 || verifier.length > 128) return false;
	if (!/^[A-Za-z0-9\-._~]+$/.test(verifier)) return false;
	const computed = await sha256Base64Url(verifier);
	return timingSafeEqual(computed, challenge);
}

// Desktop MCP integrations use application schemes or reverse-DNS app identifiers.
const desktopSchemes = new Set(['antigravity:', 'cursor:', 'vscode:', 'vscode-insiders:', 'claude:', 'codex:', 'chatgpt:', 'windsurf:']);

export function isValidRedirectUri(raw: string): boolean {
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		return false;
	}
	if (url.hash || url.username || url.password) return false;
	if (url.protocol === 'https:') return true;
	// Allow loopback HTTP for native/CLI MCP clients (Antigravity, VS Code, Cursor, Inspector)
	if (
		url.protocol === 'http:' &&
		(url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]')
	) {
		return true;
	}
	return desktopSchemes.has(url.protocol) || /^[a-z][a-z0-9-]*(?:\.[a-z0-9-]+)+:$/.test(url.protocol);
}

export function sanitizeRequestedScope(raw: string | null | undefined): string {
	if (!raw || !raw.trim()) return MCP_SCOPE_ALL;
	const tokens = raw
		.trim()
		.split(/\s+/)
		.filter((t) => (SUPPORTED_SCOPES as readonly string[]).includes(t));
	if (tokens.length === 0) return MCP_SCOPE_ALL;
	return [...new Set(tokens)].join(' ');
}

export function scopeAllowsWrite(scope: string): boolean {
	const set = new Set(scope.split(/\s+/).filter(Boolean));
	return set.has(MCP_SCOPE_ALL) || set.has(MCP_SCOPE_WRITE);
}

// --------------------------------------------------------------------------- dynamic client registration

function parseJsonStringArray(raw: string): string[] {
	try {
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
	} catch {
		return [];
	}
}

export async function getOAuthClient(
	clientId: string,
	db: D1Database = env.DB
): Promise<OAuthClientRecord | null> {
	if (!clientId || clientId.length > 512) return null;
	const row = await db
		.prepare(
			`SELECT client_id, client_name, redirect_uris, grant_types, response_types,
			        token_endpoint_auth_method, client_secret_hash, scope, created_at
			 FROM mcp_oauth_clients
			 WHERE client_id = ?1`
		)
		.bind(clientId)
		.first<OAuthClientRow>();
	if (!row) return null;
	return {
		...row,
		redirect_uris: parseJsonStringArray(row.redirect_uris),
		grant_types: parseJsonStringArray(row.grant_types),
		response_types: parseJsonStringArray(row.response_types)
	};
}

export interface RegisterClientInput {
	client_name?: string;
	redirect_uris?: string[];
	grant_types?: string[];
	response_types?: string[];
	token_endpoint_auth_method?: string;
	scope?: string;
}

export async function registerOAuthClient(
	input: RegisterClientInput,
	db: D1Database = env.DB
): Promise<
	| {
			ok: true;
			client: {
				client_id: string;
				client_secret?: string;
				client_id_issued_at: number;
				client_secret_expires_at?: number;
				client_name: string;
				redirect_uris: string[];
				grant_types: string[];
				response_types: string[];
				token_endpoint_auth_method: 'none' | 'client_secret_post' | 'client_secret_basic';
				scope: string;
			};
	  }
	| { ok: false; error: string; error_description: string }
> {
	const rawUris = Array.isArray(input.redirect_uris) ? input.redirect_uris : [];
	const redirectUris = [...new Set(rawUris.map((u) => (typeof u === 'string' ? u.trim() : '')).filter(Boolean))];
	if (redirectUris.length === 0 || redirectUris.length > 20) {
		return {
			ok: false,
			error: 'invalid_redirect_uri',
			error_description: 'At least one valid redirect_uri (up to 20) is required.'
		};
	}
	for (const uri of redirectUris) {
		if (!isValidRedirectUri(uri)) {
			return {
				ok: false,
				error: 'invalid_redirect_uri',
				error_description: `Redirect URI is not allowed: ${uri}`
			};
		}
	}

	const clientName = (typeof input.client_name === 'string' ? input.client_name.trim() : '').slice(0, 120) || 'MCP Client';
	const authMethod =
		input.token_endpoint_auth_method === 'client_secret_post' ||
		input.token_endpoint_auth_method === 'client_secret_basic'
			? input.token_endpoint_auth_method
			: 'none';
	const grantTypes = ['authorization_code', 'refresh_token'];
	const responseTypes = ['code'];
	const scope = sanitizeRequestedScope(input.scope);

	const now = Date.now();
	const clientId = `mcp_${randomToken(18)}`;
	const clientSecret = authMethod === 'none' ? undefined : `mcps_${randomToken(32)}`;
	const secretHash = clientSecret ? await sha256Hex(clientSecret) : null;

	await db
		.prepare(
			`INSERT INTO mcp_oauth_clients (
				client_id, client_name, redirect_uris, grant_types, response_types,
				token_endpoint_auth_method, client_secret_hash, scope, created_at
			) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`
		)
		.bind(
			clientId,
			clientName,
			JSON.stringify(redirectUris),
			JSON.stringify(grantTypes),
			JSON.stringify(responseTypes),
			authMethod,
			secretHash,
			scope,
			now
		)
		.run();

	return {
		ok: true,
		client: {
			client_id: clientId,
			...(clientSecret ? { client_secret: clientSecret, client_secret_expires_at: 0 } : {}),
			client_id_issued_at: Math.floor(now / 1000),
			client_name: clientName,
			redirect_uris: redirectUris,
			grant_types: grantTypes,
			response_types: responseTypes,
			token_endpoint_auth_method: authMethod,
			scope
		}
	};
}

/**
 * Supports pre-registered DCR clients and Client ID Metadata Documents (CIMD) when `client_id`
 * is an HTTPS URL pointing to a public JSON metadata document containing `redirect_uris`.
 */
export async function resolveOAuthClient(
	clientId: string,
	db: D1Database = env.DB
): Promise<OAuthClientRecord | null> {
	const existing = await getOAuthClient(clientId, db);
	if (existing) return existing;

	// CIMD support: HTTPS URL client_id (only allow safe https URLs with no credentials/localhost)
	if (clientId.startsWith('https://')) {
		try {
			const metaUrl = new URL(clientId);
			if (metaUrl.protocol !== 'https:' || metaUrl.username || metaUrl.password) return null;
			const res = await fetch(metaUrl.toString(), {
				headers: { accept: 'application/json' },
				signal: AbortSignal.timeout(4000)
			});
			if (!res.ok) return null;
			const doc = (await res.json()) as {
				client_id?: string;
				client_name?: string;
				redirect_uris?: unknown;
				scope?: string;
			};
			if (doc.client_id && doc.client_id !== clientId) return null;
			const uris = Array.isArray(doc.redirect_uris)
				? doc.redirect_uris.filter((u): u is string => typeof u === 'string' && isValidRedirectUri(u))
				: [];
			if (uris.length === 0) return null;
			return {
				client_id: clientId,
				client_name: (typeof doc.client_name === 'string' ? doc.client_name.trim() : '').slice(0, 120) || metaUrl.hostname,
				redirect_uris: uris,
				grant_types: ['authorization_code', 'refresh_token'],
				response_types: ['code'],
				token_endpoint_auth_method: 'none',
				client_secret_hash: null,
				scope: sanitizeRequestedScope(doc.scope),
				created_at: Date.now()
			};
		} catch {
			return null;
		}
	}
	return null;
}

// --------------------------------------------------------------------------- authorization codes

export async function createAuthorizationCode(
	params: {
		clientId: string;
		userId: string;
		redirectUri: string;
		scope: string;
		resource: string;
		codeChallenge: string;
	},
	db: D1Database = env.DB
): Promise<string> {
	const code = `mcpa_${randomToken(32)}`;
	const codeHash = await sha256Hex(code);
	const now = Date.now();
	await db
		.prepare(
			`INSERT INTO mcp_oauth_codes (
				code_hash, client_id, user_id, redirect_uri, scope, resource,
				code_challenge, code_challenge_method, expires_at, created_at
			) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'S256', ?8, ?9)`
		)
		.bind(
			codeHash,
			params.clientId,
			params.userId,
			params.redirectUri,
			params.scope,
			params.resource,
			params.codeChallenge,
			now + AUTH_CODE_TTL_MS,
			now
		)
		.run();
	return code;
}

export async function issueTokenPair(
	params: {
		clientId: string;
		userId: string;
		scope: string;
		resource: string;
		familyId?: string;
	},
	db: D1Database = env.DB
): Promise<{
	access_token: string;
	token_type: 'Bearer';
	expires_in: number;
	refresh_token: string;
	scope: string;
}> {
	const now = Date.now();
	const familyId = params.familyId ?? crypto.randomUUID();
	const accessToken = `mcpt_${randomToken(32)}`;
	const refreshToken = `mcpr_${randomToken(32)}`;
	const [accessHash, refreshHash] = await Promise.all([
		sha256Hex(accessToken),
		sha256Hex(refreshToken)
	]);

	await db.batch([
		db
			.prepare(
				`INSERT INTO mcp_oauth_tokens (
					id, token_hash, token_type, client_id, user_id, scope, resource,
					family_id, expires_at, created_at
				) VALUES (?1, ?2, 'access', ?3, ?4, ?5, ?6, ?7, ?8, ?9)`
			)
			.bind(
				crypto.randomUUID(),
				accessHash,
				params.clientId,
				params.userId,
				params.scope,
				params.resource,
				familyId,
				now + ACCESS_TOKEN_TTL_MS,
				now
			),
		db
			.prepare(
				`INSERT INTO mcp_oauth_tokens (
					id, token_hash, token_type, client_id, user_id, scope, resource,
					family_id, expires_at, created_at
				) VALUES (?1, ?2, 'refresh', ?3, ?4, ?5, ?6, ?7, ?8, ?9)`
			)
			.bind(
				crypto.randomUUID(),
				refreshHash,
				params.clientId,
				params.userId,
				params.scope,
				params.resource,
				familyId,
				now + REFRESH_TOKEN_TTL_MS,
				now
			)
	]);

	return {
		access_token: accessToken,
		token_type: 'Bearer',
		expires_in: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
		refresh_token: refreshToken,
		scope: params.scope
	};
}

export async function verifyClientAuth(
	client: OAuthClientRecord | null,
	request: Request,
	formClientSecret: string | null
): Promise<boolean> {
	if (!client) return true; // CIMD/public clients checked at authorization time
	if (client.token_endpoint_auth_method === 'none') return true;
	let provided = formClientSecret ?? '';
	if (!provided) {
		const auth = request.headers.get('authorization') ?? '';
		if (auth.toLowerCase().startsWith('basic ')) {
			try {
				const decoded = atob(auth.slice(6).trim());
				const colon = decoded.indexOf(':');
				if (colon >= 0) provided = decoded.slice(colon + 1);
			} catch {
				return false;
			}
		}
	}
	if (!provided || !client.client_secret_hash) return false;
	const hash = await sha256Hex(provided);
	return timingSafeEqual(hash, client.client_secret_hash);
}

export async function exchangeAuthorizationCode(
	params: {
		code: string;
		clientId: string;
		redirectUri: string;
		codeVerifier: string;
		resource?: string;
		requestOrigin?: string;
	},
	db: D1Database = env.DB
) {
	const codeHash = await sha256Hex(params.code);
	const now = Date.now();
	const row = await db
		.prepare(
			`SELECT code_hash, client_id, user_id, redirect_uri, scope, resource,
			        code_challenge, code_challenge_method, expires_at, used_at
			 FROM mcp_oauth_codes
			 WHERE code_hash = ?1`
		)
		.bind(codeHash)
		.first<OAuthCodeRow>();

	if (!row || row.used_at !== null || row.expires_at < now) {
		return { ok: false as const, error: 'invalid_grant', error_description: 'Authorization code is invalid or expired.' };
	}
	if (row.client_id !== params.clientId) {
		return { ok: false as const, error: 'invalid_grant', error_description: 'Client mismatch.' };
	}
	if (row.redirect_uri !== params.redirectUri) {
		return { ok: false as const, error: 'invalid_grant', error_description: 'Redirect URI mismatch.' };
	}
	if (row.code_challenge_method !== 'S256') {
		return { ok: false as const, error: 'invalid_grant', error_description: 'Unsupported PKCE method.' };
	}
	const pkceOk = await verifyPkceS256(params.codeVerifier, row.code_challenge);
	if (!pkceOk) {
		return { ok: false as const, error: 'invalid_grant', error_description: 'PKCE verification failed.' };
	}

	const expectedResource = normalizeResourceUri(row.resource, getMcpResourceUrl(params.requestOrigin));
	if (params.resource) {
		const requestedResource = normalizeResourceUri(params.resource, expectedResource);
		if (requestedResource !== expectedResource) {
			return { ok: false as const, error: 'invalid_target', error_description: 'Resource indicator mismatch.' };
		}
	}

	// Atomically mark code used so concurrent replays fail closed
	const used = await db
		.prepare('UPDATE mcp_oauth_codes SET used_at = ?1 WHERE code_hash = ?2 AND used_at IS NULL')
		.bind(now, codeHash)
		.run();
	if ((used.meta?.changes ?? 0) === 0) {
		return { ok: false as const, error: 'invalid_grant', error_description: 'Authorization code already used.' };
	}

	// Verify user still satisfies owner allowlist & ADMIN_EMAIL
	const user = await db
		.prepare('SELECT id, email FROM user WHERE id = ?1')
		.bind(row.user_id)
		.first<{ id: string; email: string }>();
	if (!user || !isAuthorizedMcpOwner(user.email)) {
		return { ok: false as const, error: 'access_denied', error_description: 'User is not authorized as the CMS owner.' };
	}

	const pair = await issueTokenPair(
		{
			clientId: row.client_id,
			userId: row.user_id,
			scope: row.scope,
			resource: expectedResource
		},
		db
	);
	return { ok: true as const, tokens: pair };
}

export async function rotateRefreshToken(
	params: {
		refreshToken: string;
		clientId: string;
		resource?: string;
		requestOrigin?: string;
	},
	db: D1Database = env.DB
) {
	const tokenHash = await sha256Hex(params.refreshToken);
	const now = Date.now();
	const row = await db
		.prepare(
			`SELECT id, token_hash, token_type, client_id, user_id, scope, resource, family_id, expires_at, revoked_at
			 FROM mcp_oauth_tokens
			 WHERE token_hash = ?1 AND token_type = 'refresh'`
		)
		.bind(tokenHash)
		.first<OAuthTokenRow>();

	if (!row) {
		return { ok: false as const, error: 'invalid_grant', error_description: 'Refresh token not found.' };
	}
	if (row.revoked_at !== null) {
		// Reuse detection: revoke entire token family on replay of a rotated refresh token
		await db
			.prepare('UPDATE mcp_oauth_tokens SET revoked_at = ?1 WHERE family_id = ?2 AND revoked_at IS NULL')
			.bind(now, row.family_id)
			.run();
		return { ok: false as const, error: 'invalid_grant', error_description: 'Refresh token has been revoked.' };
	}
	if (row.expires_at < now) {
		return { ok: false as const, error: 'invalid_grant', error_description: 'Refresh token expired.' };
	}
	if (row.client_id !== params.clientId) {
		return { ok: false as const, error: 'invalid_grant', error_description: 'Client mismatch.' };
	}

	const expectedResource = normalizeResourceUri(row.resource, getMcpResourceUrl(params.requestOrigin));
	if (params.resource && normalizeResourceUri(params.resource, expectedResource) !== expectedResource) {
		return { ok: false as const, error: 'invalid_target', error_description: 'Resource indicator mismatch.' };
	}

	// Re-verify owner access on every refresh so revoking ADMIN_EMAIL/ALLOWED_EMAILS locks out immediately
	const user = await db
		.prepare('SELECT id, email FROM user WHERE id = ?1')
		.bind(row.user_id)
		.first<{ id: string; email: string }>();
	if (!user || !isAuthorizedMcpOwner(user.email)) {
		await db
			.prepare('UPDATE mcp_oauth_tokens SET revoked_at = ?1 WHERE family_id = ?2 AND revoked_at IS NULL')
			.bind(now, row.family_id)
			.run();
		return { ok: false as const, error: 'access_denied', error_description: 'User is no longer authorized as the CMS owner.' };
	}

	// Revoke old refresh token and mint rotated pair in same family
	await db
		.prepare('UPDATE mcp_oauth_tokens SET revoked_at = ?1 WHERE id = ?2 AND revoked_at IS NULL')
		.bind(now, row.id)
		.run();

	const pair = await issueTokenPair(
		{
			clientId: row.client_id,
			userId: row.user_id,
			scope: row.scope,
			resource: expectedResource,
			familyId: row.family_id
		},
		db
	);
	return { ok: true as const, tokens: pair };
}

export async function revokeToken(rawToken: string, db: D1Database = env.DB): Promise<void> {
	if (!rawToken) return;
	const hash = await sha256Hex(rawToken);
	const now = Date.now();
	const row = await db
		.prepare('SELECT family_id FROM mcp_oauth_tokens WHERE token_hash = ?1')
		.bind(hash)
		.first<{ family_id: string }>();
	if (!row) return;
	await db
		.prepare('UPDATE mcp_oauth_tokens SET revoked_at = ?1 WHERE family_id = ?2 AND revoked_at IS NULL')
		.bind(now, row.family_id)
		.run();
}

/** Resolve and validate an incoming Bearer token on `/mcp`. */
export async function resolveMcpBearerUser(
	request: Request,
	db: D1Database = env.DB
): Promise<McpUser | null> {
	const auth = request.headers.get('authorization') ?? '';
	if (!auth.toLowerCase().startsWith('bearer ')) return null;
	const token = auth.slice(7).trim();
	if (!token || token.length < 16) return null;

	const tokenHash = await sha256Hex(token);
	const now = Date.now();
	const row = await db
		.prepare(
			`SELECT t.id, t.client_id, t.user_id, t.scope, t.resource, t.expires_at, t.revoked_at,
			        u.email, u.name, u.image
			 FROM mcp_oauth_tokens t
			 JOIN user u ON u.id = t.user_id
			 WHERE t.token_hash = ?1 AND t.token_type = 'access'`
		)
		.bind(tokenHash)
		.first<{
			id: string;
			client_id: string;
			user_id: string;
			scope: string;
			resource: string;
			expires_at: number;
			revoked_at: number | null;
			email: string;
			name: string;
			image: string | null;
		}>();

	if (!row || row.revoked_at !== null || row.expires_at < now) return null;
	if (!isAuthorizedMcpOwner(row.email)) return null;

	const expectedResource = normalizeResourceUri(getMcpResourceUrl(new URL(request.url).origin), row.resource);
	const tokenResource = normalizeResourceUri(row.resource, expectedResource);
	if (tokenResource !== expectedResource) return null;

	// Best-effort last_used_at update (non-blocking)
	db.prepare('UPDATE mcp_oauth_tokens SET last_used_at = ?1 WHERE id = ?2').bind(now, row.id).run().catch(() => {});

	return {
		id: row.user_id,
		email: row.email,
		name: row.name,
		image: row.image ?? null,
		scope: row.scope,
		clientId: row.client_id,
		resource: tokenResource
	};
}
