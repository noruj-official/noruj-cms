import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import {
	canonicalPermissionsString,
	validateIntegrationManifest,
	type IntegrationManifest,
	type PublicIntegrationPolicy
} from '#ui/integrations.js';
import { publicSiteOwnerEmail } from '../public-owner.js';
import { validatePublicUrl } from '../unfurl.js';
import { BUILTIN_INTEGRATIONS, getBuiltinIntegration } from './builtins.js';
import { decryptSecret, encryptSecret, type VaultKeys } from './vault.js';

type InstalledRow = {
	user_id: string;
	integration_id: string;
	name: string;
	version: string;
	kind: 'builtin' | 'declarative';
	enabled: number;
	manifest_json: string;
	config_json: string;
	permissions_hash: string;
	installed_at: number;
	updated_at: number;
};

type SecretMetaRow = {
	integration_id: string;
	secret_key: string;
};

type SecretValueRow = {
	ciphertext: string;
	iv: string;
};

export interface IntegrationWebhookEventView {
	id: string;
	integrationId: string;
	eventType: string;
	payloadSha256: string;
	payloadBytes: number;
	signatureValid: boolean;
	receivedAt: number;
}

export interface IntegrationView {
	manifest: IntegrationManifest;
	installed: boolean;
	enabled: boolean;
	config: Record<string, string | number | boolean>;
	configuredSecrets: string[];
	permissionsHash: string;
	installedAt: number | null;
	updatedAt: number | null;
}

/** Typed error for expected client/manifest validation failures (mapped to HTTP 400). */
export class IntegrationValidationError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'IntegrationValidationError';
	}
}

const builtinHashCache = new Map<string, string>();

export async function hashPermissions(manifest: IntegrationManifest): Promise<string> {
	if (manifest.kind === 'builtin') {
		const cached = builtinHashCache.get(manifest.id);
		if (cached) return cached;
	}
	const canonical = canonicalPermissionsString(manifest.permissions);
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
	const hex = Array.from(new Uint8Array(digest).slice(0, 16))
		.map((b) => b.toString(16).padStart(2, '0'))
		.join('');
	if (manifest.kind === 'builtin') {
		builtinHashCache.set(manifest.id, hex);
	}
	return hex;
}

function parseJsonObject<T extends Record<string, unknown>>(raw: string | null | undefined, fallback: T): T {
	if (!raw) return fallback;
	try {
		const parsed = JSON.parse(raw);
		return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as T) : fallback;
	} catch {
		return fallback;
	}
}

function sanitizeConfigForManifest(
	manifest: IntegrationManifest,
	input: Record<string, unknown>
): Record<string, string | number | boolean> {
	const out: Record<string, string | number | boolean> = {};
	const fields = manifest.fields ?? [];
	for (const field of fields) {
		const raw = input[field.key];
		if (raw === undefined || raw === null) continue;
		if (field.type === 'boolean' && typeof raw === 'boolean') {
			out[field.key] = raw;
		} else if (field.type === 'number' && typeof raw === 'number' && Number.isFinite(raw)) {
			out[field.key] = raw;
		} else if (field.type === 'select' && typeof raw === 'string') {
			const allowed = field.options?.some((o) => o.value === raw);
			if (allowed) out[field.key] = raw;
		} else if ((field.type === 'text' || field.type === 'url') && typeof raw === 'string') {
			const trimmed = raw.trim().slice(0, 500);
			if (field.type === 'url' && trimmed) {
				let parsed: URL;
				try {
					parsed = validatePublicUrl(trimmed);
				} catch {
					throw new IntegrationValidationError(`Field "${field.key}" must be a valid public HTTPS URL.`);
				}
				if (parsed.protocol !== 'https:') {
					throw new IntegrationValidationError(`Field "${field.key}" must use https://.`);
				}
			}
			out[field.key] = trimmed;
		}
	}
	return out;
}

function vaultKeys(): VaultKeys {
	const dedicated = (env as unknown as Record<string, string | undefined>).INTEGRATION_VAULT_KEY?.trim();
	if (dedicated && dedicated.length >= 16) {
		return {
			primary: dedicated,
			primaryVersion: 'v2',
			legacy: env.BETTER_AUTH_SECRET
		};
	}
	return {
		primary: env.BETTER_AUTH_SECRET,
		primaryVersion: 'v1'
	};
}

/**
 * Throws HTTP 403 if the given integration is disabled for the user.
 * Defaults to enabled when no DB row exists so fresh installs stay functional.
 */
export async function requireIntegration(userId: string, integrationId: string, label?: string): Promise<void> {
	const enabled = await isIntegrationEnabled(userId, integrationId);
	if (!enabled) {
		error(403, `${label ?? integrationId} integration is disabled. Enable it in Web → Integrations.`);
	}
}

/**
 * Seeds installed_integrations rows on first boot using `env.DEFAULT_INTEGRATIONS`
 * (comma-separated integration IDs written from setup.mjs / site.config.json).
 * Safe to call repeatedly: exits immediately if the user already has any rows.
 */
export async function seedDefaultIntegrations(userId: string, presetIds?: string[]): Promise<boolean> {
	const rawEnv = (env as unknown as Record<string, string | undefined>).DEFAULT_INTEGRATIONS;
	const ids = presetIds ?? (rawEnv ? rawEnv.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean) : []);
	if (ids.length === 0) return false;
	const enabledSet = new Set(ids);

	try {
		const countRow = await env.DB.prepare(
			'SELECT COUNT(*) AS cnt FROM installed_integrations WHERE user_id = ?1'
		)
			.bind(userId)
			.first<{ cnt: number }>();
		if ((countRow?.cnt ?? 0) > 0) return false;

		const now = Date.now();
		const stmts: D1PreparedStatement[] = [];
		for (const builtin of BUILTIN_INTEGRATIONS) {
			const permHash = await hashPermissions(builtin);
			stmts.push(
				env.DB.prepare(
					`INSERT OR IGNORE INTO installed_integrations
					 (user_id, integration_id, name, version, kind, enabled, manifest_json, config_json, permissions_hash, installed_at, updated_at)
					 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, '{}', ?8, ?9, ?9)`
				).bind(
					userId,
					builtin.id,
					builtin.name,
					builtin.version,
					builtin.kind,
					enabledSet.has(builtin.id) ? 1 : 0,
					JSON.stringify(builtin),
					permHash,
					now
				)
			);
		}
		if (stmts.length) await env.DB.batch(stmts);
		return true;
	} catch (err) {
		if (isMissingIntegrationTableError(err)) return false;
		throw err;
	}
}

export function isMissingIntegrationTableError(err: unknown): boolean {
	const msg = err instanceof Error ? err.message : String(err);
	return /no such table:\s*(?:installed_integrations|integration_secrets|integration_webhook_events)/i.test(msg);
}

/** Fast single-row lookup without scanning or hashing all integrations. */
export async function getIntegration(userId: string, integrationId: string): Promise<IntegrationView | null> {
	const builtin = getBuiltinIntegration(integrationId);
	let row: InstalledRow | null = null;
	let secretKeys: string[] = [];

	try {
		const [installedRes, secretsRes] = await Promise.all([
			env.DB.prepare(
				`SELECT user_id, integration_id, name, version, kind, enabled, manifest_json, config_json,
				        permissions_hash, installed_at, updated_at
				 FROM installed_integrations
				 WHERE user_id = ?1 AND integration_id = ?2`
			)
				.bind(userId, integrationId)
				.first<InstalledRow>(),
			env.DB.prepare(
				`SELECT secret_key FROM integration_secrets
				 WHERE user_id = ?1 AND integration_id = ?2`
			)
				.bind(userId, integrationId)
				.all<{ secret_key: string }>()
		]);
		row = installedRes ?? null;
		secretKeys = (secretsRes.results ?? []).map((s) => s.secret_key);
	} catch (err) {
		if (!isMissingIntegrationTableError(err)) throw err;
	}

	if (builtin) {
		return {
			manifest: builtin,
			installed: true,
			enabled: row ? row.enabled === 1 : Boolean(builtin.defaultEnabled),
			config: row ? parseJsonObject<Record<string, string | number | boolean>>(row.config_json, {}) : {},
			configuredSecrets: secretKeys,
			permissionsHash: row?.permissions_hash ?? (await hashPermissions(builtin)),
			installedAt: row?.installed_at ?? null,
			updatedAt: row?.updated_at ?? null
		};
	}

	if (!row) return null;
	const parsed = validateIntegrationManifest(parseJsonObject(row.manifest_json, {}));
	if (!parsed.ok || !parsed.manifest) return null;

	return {
		manifest: parsed.manifest,
		installed: true,
		enabled: row.enabled === 1,
		config: parseJsonObject<Record<string, string | number | boolean>>(row.config_json, {}),
		configuredSecrets: secretKeys,
		permissionsHash: row.permissions_hash,
		installedAt: row.installed_at,
		updatedAt: row.updated_at
	};
}

/** Lightweight boolean check for gating built-in subsystems. */
export async function isIntegrationEnabled(userId: string, integrationId: string): Promise<boolean> {
	const builtin = getBuiltinIntegration(integrationId);
	try {
		const row = await env.DB.prepare(
			`SELECT enabled FROM installed_integrations WHERE user_id = ?1 AND integration_id = ?2`
		)
			.bind(userId, integrationId)
			.first<{ enabled: number }>();
		if (row) return row.enabled === 1;
	} catch (err) {
		if (!isMissingIntegrationTableError(err)) throw err;
	}
	return Boolean(builtin?.defaultEnabled);
}

export async function listIntegrations(userId: string): Promise<IntegrationView[]> {
	await seedDefaultIntegrations(userId);
	let rows: InstalledRow[] = [];
	let secretRows: SecretMetaRow[] = [];

	try {
		const [installedRes, secretsRes] = await Promise.all([
			env.DB.prepare(
				`SELECT user_id, integration_id, name, version, kind, enabled, manifest_json, config_json,
				        permissions_hash, installed_at, updated_at
				 FROM installed_integrations
				 WHERE user_id = ?1
				 ORDER BY installed_at ASC`
			)
				.bind(userId)
				.all<InstalledRow>(),
			env.DB.prepare(
				`SELECT integration_id, secret_key
				 FROM integration_secrets
				 WHERE user_id = ?1`
			)
				.bind(userId)
				.all<SecretMetaRow>()
		]);
		rows = installedRes.results ?? [];
		secretRows = secretsRes.results ?? [];
	} catch (err) {
		if (!isMissingIntegrationTableError(err)) throw err;
	}

	const secretsByIntegration = new Map<string, string[]>();
	for (const s of secretRows) {
		const list = secretsByIntegration.get(s.integration_id) ?? [];
		list.push(s.secret_key);
		secretsByIntegration.set(s.integration_id, list);
	}

	const byId = new Map<string, InstalledRow>();
	for (const row of rows) byId.set(row.integration_id, row);

	const result: IntegrationView[] = [];

	for (const builtin of BUILTIN_INTEGRATIONS) {
		const row = byId.get(builtin.id);
		byId.delete(builtin.id);
		result.push({
			manifest: builtin,
			installed: true,
			enabled: row ? row.enabled === 1 : Boolean(builtin.defaultEnabled),
			config: row ? parseJsonObject<Record<string, string | number | boolean>>(row.config_json, {}) : {},
			configuredSecrets: secretsByIntegration.get(builtin.id) ?? [],
			permissionsHash: row?.permissions_hash ?? (await hashPermissions(builtin)),
			installedAt: row?.installed_at ?? null,
			updatedAt: row?.updated_at ?? null
		});
	}

	for (const row of byId.values()) {
		const parsed = validateIntegrationManifest(parseJsonObject(row.manifest_json, {}));
		if (!parsed.ok || !parsed.manifest) continue;
		result.push({
			manifest: parsed.manifest,
			installed: true,
			enabled: row.enabled === 1,
			config: parseJsonObject<Record<string, string | number | boolean>>(row.config_json, {}),
			configuredSecrets: secretsByIntegration.get(row.integration_id) ?? [],
			permissionsHash: row.permissions_hash,
			installedAt: row.installed_at,
			updatedAt: row.updated_at
		});
	}

	return result;
}

export async function installIntegration(
	userId: string,
	rawManifest: unknown,
	options?: { enabled?: boolean; config?: Record<string, unknown>; approvePermissions?: boolean }
): Promise<IntegrationView> {
	const validated = validateIntegrationManifest(rawManifest);
	if (!validated.ok || !validated.manifest) {
		throw new IntegrationValidationError(`Invalid integration manifest: ${validated.errors.join(' ')}`);
	}
	const manifest = validated.manifest;
	if (manifest.kind === 'builtin' && !getBuiltinIntegration(manifest.id)) {
		throw new IntegrationValidationError(`Unknown built-in integration: ${manifest.id}`);
	}
	if (manifest.kind === 'declarative' && getBuiltinIntegration(manifest.id)) {
		throw new IntegrationValidationError(`Integration ID "${manifest.id}" is reserved by a built-in integration.`);
	}

	const existing = await getIntegration(userId, manifest.id);
	const permissionsHash = await hashPermissions(manifest);
	if (
		existing &&
		existing.installedAt !== null &&
		existing.permissionsHash !== permissionsHash &&
		!options?.approvePermissions
	) {
		throw new IntegrationValidationError(
			`Permissions changed for "${manifest.id}". Explicit re-approval (approvePermissions: true) is required.`
		);
	}
	const mergedConfig =
		options?.config !== undefined
			? sanitizeConfigForManifest(manifest, options.config)
			: (existing?.config ?? {});

	const now = Date.now();
	const enabled = options?.enabled ?? true ? 1 : 0;

	await env.DB.prepare(
		`INSERT INTO installed_integrations
		 (user_id, integration_id, name, version, kind, enabled, manifest_json, config_json, permissions_hash, installed_at, updated_at)
		 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)
		 ON CONFLICT(user_id, integration_id) DO UPDATE SET
		   name = excluded.name,
		   version = excluded.version,
		   enabled = excluded.enabled,
		   manifest_json = excluded.manifest_json,
		   config_json = excluded.config_json,
		   permissions_hash = excluded.permissions_hash,
		   updated_at = excluded.updated_at`
	)
		.bind(
			userId,
			manifest.id,
			manifest.name,
			manifest.version,
			manifest.kind,
			enabled,
			JSON.stringify(manifest),
			JSON.stringify(mergedConfig),
			permissionsHash,
			now
		)
		.run();

	const found = await getIntegration(userId, manifest.id);
	if (!found) throw new Error('Failed to load installed integration');
	return found;
}

export async function setIntegrationEnabled(
	userId: string,
	integrationId: string,
	enabled: boolean
): Promise<IntegrationView> {
	const existing = await env.DB.prepare(
		`SELECT integration_id FROM installed_integrations WHERE user_id = ?1 AND integration_id = ?2`
	)
		.bind(userId, integrationId)
		.first<{ integration_id: string }>();

	if (!existing) {
		const builtin = getBuiltinIntegration(integrationId);
		if (!builtin) throw new IntegrationValidationError('Integration not found');
		return installIntegration(userId, builtin, { enabled });
	}

	await env.DB.prepare(
		`UPDATE installed_integrations SET enabled = ?1, updated_at = ?2 WHERE user_id = ?3 AND integration_id = ?4`
	)
		.bind(enabled ? 1 : 0, Date.now(), userId, integrationId)
		.run();

	const found = await getIntegration(userId, integrationId);
	if (!found) throw new IntegrationValidationError('Integration not found');
	return found;
}

export async function updateIntegrationConfig(
	userId: string,
	integrationId: string,
	input: Record<string, unknown>,
	options?: { enabled?: boolean }
): Promise<IntegrationView> {
	const current = await getIntegration(userId, integrationId);
	if (!current) throw new IntegrationValidationError('Integration not found');

	const sanitized = sanitizeConfigForManifest(current.manifest, input);
	const validKeys = new Set((current.manifest.fields ?? []).map((f) => f.key));
	const pruned: Record<string, string | number | boolean> = {};
	for (const [k, v] of Object.entries(current.config)) {
		if (validKeys.has(k)) pruned[k] = v;
	}
	const merged = { ...pruned, ...sanitized };
	const enabled = options?.enabled !== undefined ? options.enabled : current.enabled;
	const now = Date.now();
	const permissionsHash = await hashPermissions(current.manifest);

	await env.DB.prepare(
		`INSERT INTO installed_integrations
		 (user_id, integration_id, name, version, kind, enabled, manifest_json, config_json, permissions_hash, installed_at, updated_at)
		 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)
		 ON CONFLICT(user_id, integration_id) DO UPDATE SET
		   enabled = excluded.enabled,
		   config_json = excluded.config_json,
		   updated_at = excluded.updated_at`
	)
		.bind(
			userId,
			current.manifest.id,
			current.manifest.name,
			current.manifest.version,
			current.manifest.kind,
			enabled ? 1 : 0,
			JSON.stringify(current.manifest),
			JSON.stringify(merged),
			permissionsHash,
			now
		)
		.run();

	return { ...current, enabled, config: merged, updatedAt: now };
}

export async function uninstallIntegration(userId: string, integrationId: string): Promise<void> {
	if (getBuiltinIntegration(integrationId)) {
		await setIntegrationEnabled(userId, integrationId, false);
		return;
	}
	await env.DB.prepare(
		`DELETE FROM installed_integrations WHERE user_id = ?1 AND integration_id = ?2`
	)
		.bind(userId, integrationId)
		.run();
}

export async function setIntegrationSecret(
	userId: string,
	integrationId: string,
	secretKey: string,
	value: string
): Promise<void> {
	const target = await getIntegration(userId, integrationId);
	if (!target) throw new IntegrationValidationError('Integration not found');
	if (!target.manifest.permissions.scopes.includes('secrets')) {
		throw new IntegrationValidationError('Integration does not have the "secrets" permission scope');
	}
	const declared = target.manifest.secrets?.some((s) => s.key === secretKey);
	if (!declared) {
		throw new IntegrationValidationError(`Secret "${secretKey}" is not declared by integration "${integrationId}"`);
	}

	if (target.installedAt === null) {
		const now = Date.now();
		await env.DB.prepare(
			`INSERT OR IGNORE INTO installed_integrations
			 (user_id, integration_id, name, version, kind, enabled, manifest_json, config_json, permissions_hash, installed_at, updated_at)
			 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)`
		)
			.bind(
				userId,
				target.manifest.id,
				target.manifest.name,
				target.manifest.version,
				target.manifest.kind,
				target.enabled ? 1 : 0,
				JSON.stringify(target.manifest),
				JSON.stringify(target.config),
				target.permissionsHash,
				now
			)
			.run();
	}

	const encrypted = await encryptSecret(vaultKeys(), { userId, integrationId, secretKey }, value);
	await env.DB.prepare(
		`INSERT INTO integration_secrets (user_id, integration_id, secret_key, ciphertext, iv, updated_at)
		 VALUES (?1, ?2, ?3, ?4, ?5, ?6)
		 ON CONFLICT(user_id, integration_id, secret_key) DO UPDATE SET
		   ciphertext = excluded.ciphertext,
		   iv = excluded.iv,
		   updated_at = excluded.updated_at`
	)
		.bind(userId, integrationId, secretKey, encrypted.ciphertext, encrypted.iv, Date.now())
		.run();
}

export async function deleteIntegrationSecret(
	userId: string,
	integrationId: string,
	secretKey: string
): Promise<void> {
	await env.DB.prepare(
		`DELETE FROM integration_secrets WHERE user_id = ?1 AND integration_id = ?2 AND secret_key = ?3`
	)
		.bind(userId, integrationId, secretKey)
		.run();
}

export async function getIntegrationSecret(
	userId: string,
	integrationId: string,
	secretKey: string
): Promise<string | null> {
	const row = await env.DB.prepare(
		`SELECT ciphertext, iv FROM integration_secrets
		 WHERE user_id = ?1 AND integration_id = ?2 AND secret_key = ?3`
	)
		.bind(userId, integrationId, secretKey)
		.first<SecretValueRow>();
	if (!row) return null;
	return decryptSecret(vaultKeys(), { userId, integrationId, secretKey }, row);
}

export async function listWebhookEvents(
	userId: string,
	integrationId: string,
	limit = 20
): Promise<IntegrationWebhookEventView[]> {
	const safeLimit = Math.min(100, Math.max(1, Math.trunc(limit)));
	try {
		const res = await env.DB.prepare(
			`SELECT id, integration_id, event_type, payload_sha256, payload_bytes, signature_valid, received_at
			 FROM integration_webhook_events
			 WHERE user_id = ?1 AND integration_id = ?2
			 ORDER BY received_at DESC
			 LIMIT ?3`
		)
			.bind(userId, integrationId, safeLimit)
			.all<{
				id: string;
				integration_id: string;
				event_type: string;
				payload_sha256: string;
				payload_bytes: number;
				signature_valid: number;
				received_at: number;
			}>();
		return (res.results ?? []).map((r) => ({
			id: r.id,
			integrationId: r.integration_id,
			eventType: r.event_type,
			payloadSha256: r.payload_sha256,
			payloadBytes: r.payload_bytes,
			signatureValid: r.signature_valid === 1,
			receivedAt: r.received_at
		}));
	} catch (err) {
		if (isMissingIntegrationTableError(err)) return [];
		throw err;
	}
}

/**
 * Outbound HTTP helper that enforces both SSRF defense (validatePublicUrl)
 * and the integration's declared `outboundHosts` allowlist.
 */
export async function safeIntegrationFetch(
	userId: string,
	integrationId: string,
	url: string,
	init?: RequestInit
): Promise<Response> {
	const target = await getIntegration(userId, integrationId);
	if (!target || !target.enabled) {
		throw new IntegrationValidationError(`Integration "${integrationId}" is not enabled`);
	}
	if (!target.manifest.permissions.scopes.includes('network:outbound')) {
		throw new IntegrationValidationError(`Integration "${integrationId}" lacks network:outbound permission`);
	}
	const parsed = validatePublicUrl(url);
	const allowed = target.manifest.permissions.outboundHosts ?? [];
	const host = parsed.hostname.toLowerCase();
	if (!allowed.includes(host)) {
		throw new IntegrationValidationError(`Outbound host "${host}" is not allowed by integration "${integrationId}"`);
	}
	return fetch(parsed.toString(), {
		...init,
		redirect: 'manual',
		signal: init?.signal ?? AbortSignal.timeout(10_000)
	});
}

/**
 * Public-safe CSP / Permissions-Policy metadata for the zero-DB public site.
 * Always derived from the owner's enabled integrations.
 */
export async function getPublicIntegrationPolicies(db: D1Database): Promise<PublicIntegrationPolicy[]> {
	const rowsMap = new Map<string, { manifest: IntegrationManifest; enabled: boolean }>();
	for (const b of BUILTIN_INTEGRATIONS) {
		rowsMap.set(b.id, { manifest: b, enabled: Boolean(b.defaultEnabled) });
	}

	try {
		const res = await db
			.prepare(
				`SELECT integration_id, enabled, manifest_json
				 FROM installed_integrations
				 WHERE user_id = (SELECT id FROM "user" WHERE email = ?1 COLLATE NOCASE)`
			)
			.bind(publicSiteOwnerEmail())
			.all<{ integration_id: string; enabled: number; manifest_json: string }>();

		for (const row of res.results ?? []) {
			const builtin = getBuiltinIntegration(row.integration_id);
			if (builtin) {
				rowsMap.set(builtin.id, { manifest: builtin, enabled: row.enabled === 1 });
				continue;
			}
			const parsed = validateIntegrationManifest(parseJsonObject(row.manifest_json, {}));
			if (parsed.ok && parsed.manifest) {
				rowsMap.set(parsed.manifest.id, { manifest: parsed.manifest, enabled: row.enabled === 1 });
			}
		}
	} catch (err) {
		if (!isMissingIntegrationTableError(err)) throw err;
	}

	const policies: PublicIntegrationPolicy[] = [];
	for (const entry of rowsMap.values()) {
		if (!entry.enabled) continue;
		policies.push({
			id: entry.manifest.id,
			version: entry.manifest.version,
			csp: entry.manifest.permissions.csp ?? {},
			permissionsPolicy: entry.manifest.permissions.permissionsPolicy ?? [],
			publicRoutes: entry.manifest.publicRoutes ?? []
		});
	}
	return policies;
}
