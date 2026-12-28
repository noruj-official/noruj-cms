export type IntegrationKind = 'builtin' | 'declarative';

export type IntegrationScope =
	| 'db:scoped'
	| 'secrets'
	| 'webhooks:inbound'
	| 'network:outbound'
	| 'mcp:tools'
	| 'web:blocks'
	| 'cms:settings'
	| 'public:route';

export type IntegrationCategory =
	| 'media'
	| 'ai'
	| 'payments'
	| 'developer'
	| 'publishing'
	| 'productivity'
	| 'storage'
	| 'analytics'
	| 'other';

export interface IntegrationCspPolicy {
	scriptSrc?: string[];
	connectSrc?: string[];
	frameSrc?: string[];
	imgSrc?: string[];
}

export interface IntegrationPermissions {
	scopes: IntegrationScope[];
	outboundHosts?: string[];
	csp?: IntegrationCspPolicy;
	permissionsPolicy?: string[];
	csrfExemptPaths?: string[];
}

export type IntegrationFieldType = 'text' | 'url' | 'number' | 'boolean' | 'select';

export interface IntegrationFieldDef {
	key: string;
	label: string;
	type: IntegrationFieldType;
	description?: string;
	placeholder?: string;
	required?: boolean;
	defaultValue?: string | number | boolean;
	options?: { label: string; value: string }[];
}

export interface IntegrationSecretDef {
	key: string;
	label: string;
	description?: string;
	placeholder?: string;
	envFallback?: string;
}

export interface IntegrationNavLink {
	label: string;
	href: string;
	area: 'cms' | 'web' | 'settings';
}

export interface IntegrationManifest {
	id: string;
	name: string;
	version: string;
	description: string;
	author: string;
	category: IntegrationCategory;
	kind: IntegrationKind;
	icon?: string;
	permissions: IntegrationPermissions;
	fields?: IntegrationFieldDef[];
	secrets?: IntegrationSecretDef[];
	navLinks?: IntegrationNavLink[];
	publicRoutes?: string[];
	hasCustomSettingsUi?: boolean;
	defaultEnabled?: boolean;
}

/** Public-safe metadata sent from CMS (/api/public/site) to the zero-DB Web worker. */
export interface PublicIntegrationPolicy {
	id: string;
	version: string;
	csp: IntegrationCspPolicy;
	permissionsPolicy: string[];
	publicRoutes: string[];
}

export interface IntegrationValidationResult {
	ok: boolean;
	manifest?: IntegrationManifest;
	errors: string[];
}

const VALID_ID_RE = /^[a-z0-9][a-z0-9-]{1,47}$/;
const VALID_VERSION_RE = /^\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?$/i;
const VALID_KEY_RE = /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/;
const VALID_HOST_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const RESERVED_ROUTE_PREFIXES = ['/api/', '/_app/', '/login', '/settings', '/mcp', '/.well-known/'];
const VALID_PERMISSIONS_POLICY_RE = /^[a-z][a-z-]*=\((?:(?:self|"https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+")(?:\s+(?:self|"https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+"))*)?\)$/i;

function isForbiddenHost(host: string): boolean {
	const h = host.toLowerCase();
	return (
		!h ||
		h === 'localhost' ||
		h.endsWith('.localhost') ||
		h.endsWith('.local') ||
		h.endsWith('.internal') ||
		h.endsWith('.home.arpa') ||
		h.startsWith('[') ||
		IPV4_RE.test(h)
	);
}

const VALID_SCOPES = new Set<IntegrationScope>([
	'db:scoped',
	'secrets',
	'webhooks:inbound',
	'network:outbound',
	'mcp:tools',
	'web:blocks',
	'cms:settings',
	'public:route'
]);

const VALID_CATEGORIES = new Set<IntegrationCategory>([
	'media',
	'ai',
	'payments',
	'developer',
	'publishing',
	'productivity',
	'storage',
	'analytics',
	'other'
]);

const VALID_FIELD_TYPES = new Set<IntegrationFieldType>(['text', 'url', 'number', 'boolean', 'select']);

/** Validates an HTTPS origin suitable for Content-Security-Policy (no wildcards, paths, or semicolons). */
export function isSafeCspOrigin(raw: string): boolean {
	const value = raw.trim();
	if (!value || value.length > 120 || /[;\s,'"*]/.test(value)) return false;
	try {
		const url = new URL(value);
		if (
			url.protocol !== 'https:' ||
			url.pathname !== '/' ||
			url.search ||
			url.hash ||
			url.username ||
			url.password ||
			(url.port && url.port !== '443')
		) {
			return false;
		}
		return !isForbiddenHost(url.hostname) && VALID_HOST_RE.test(url.hostname);
	} catch {
		return false;
	}
}

export function normalizeCspOrigin(raw: string): string | null {
	if (!isSafeCspOrigin(raw)) return null;
	return new URL(raw.trim()).origin;
}

function isSafePath(raw: string): boolean {
	return typeof raw === 'string' && raw.startsWith('/') && !raw.startsWith('//') && !/[\s?#\\]/.test(raw) && raw.length <= 120;
}

export function sanitizeCspPolicy(raw: unknown): IntegrationCspPolicy {
	if (!raw || typeof raw !== 'object') return {};
	const input = raw as Record<string, unknown>;
	const cleanList = (list: unknown): string[] => {
		if (!Array.isArray(list)) return [];
		const out: string[] = [];
		const seen = new Set<string>();
		for (const item of list) {
			if (typeof item !== 'string') continue;
			const origin = normalizeCspOrigin(item);
			if (origin && !seen.has(origin)) {
				seen.add(origin);
				out.push(origin);
			}
		}
		return out;
	};
	const scriptSrc = cleanList(input.scriptSrc);
	const connectSrc = cleanList(input.connectSrc);
	const frameSrc = cleanList(input.frameSrc);
	const imgSrc = cleanList(input.imgSrc);
	const out: IntegrationCspPolicy = {};
	if (scriptSrc.length) out.scriptSrc = scriptSrc;
	if (connectSrc.length) out.connectSrc = connectSrc;
	if (frameSrc.length) out.frameSrc = frameSrc;
	if (imgSrc.length) out.imgSrc = imgSrc;
	return out;
}

export function sanitizePermissionsPolicy(raw: unknown): string[] {
	if (!Array.isArray(raw)) return [];
	const out: string[] = [];
	const seen = new Set<string>();
	for (const item of raw) {
		if (typeof item !== 'string') continue;
		const trimmed = item.trim();
		if (VALID_PERMISSIONS_POLICY_RE.test(trimmed) && !seen.has(trimmed)) {
			seen.add(trimmed);
			out.push(trimmed);
		}
	}
	return out;
}

/**
 * Strictly validates an IntegrationManifest before it can be registered or installed.
 * Rejects unsafe CSP origins, invalid hostnames, malformed paths, and unknown scopes.
 */
export function validateIntegrationManifest(raw: unknown): IntegrationValidationResult {
	const errors: string[] = [];
	if (!raw || typeof raw !== 'object') {
		return { ok: false, errors: ['Manifest must be a JSON object.'] };
	}
	const m = raw as Record<string, unknown>;

	const id = typeof m.id === 'string' ? m.id.trim().toLowerCase() : '';
	if (!VALID_ID_RE.test(id)) {
		errors.push('id must be 2–48 lowercase alphanumeric characters or hyphens.');
	}

	const name = typeof m.name === 'string' ? m.name.trim().slice(0, 80) : '';
	if (!name) errors.push('name is required.');

	const version = typeof m.version === 'string' ? m.version.trim() : '';
	if (!VALID_VERSION_RE.test(version)) {
		errors.push('version must follow semver (e.g. 1.0.0).');
	}

	const description = typeof m.description === 'string' ? m.description.trim().slice(0, 300) : '';
	if (!description) errors.push('description is required.');

	const author = typeof m.author === 'string' ? m.author.trim().slice(0, 80) : '';
	if (!author) errors.push('author is required.');

	const category = typeof m.category === 'string' && VALID_CATEGORIES.has(m.category as IntegrationCategory)
		? (m.category as IntegrationCategory)
		: 'other';

	const kind: IntegrationKind = m.kind === 'builtin' ? 'builtin' : 'declarative';

	// Permissions validation
	const rawPerm = m.permissions && typeof m.permissions === 'object' ? (m.permissions as Record<string, unknown>) : null;
	if (!rawPerm) {
		errors.push('permissions object is required.');
	}

	const scopes: IntegrationScope[] = [];
	if (rawPerm && Array.isArray(rawPerm.scopes)) {
		for (const s of rawPerm.scopes) {
			if (typeof s === 'string' && VALID_SCOPES.has(s as IntegrationScope)) {
				if (!scopes.includes(s as IntegrationScope)) scopes.push(s as IntegrationScope);
			} else {
				errors.push(`Unknown permission scope: "${String(s)}".`);
			}
		}
	} else {
		errors.push('permissions.scopes must be an array.');
	}

	const outboundHosts: string[] = [];
	if (rawPerm?.outboundHosts !== undefined) {
		if (!Array.isArray(rawPerm.outboundHosts)) {
			errors.push('permissions.outboundHosts must be an array.');
		} else {
			for (const h of rawPerm.outboundHosts) {
				const host = typeof h === 'string' ? h.trim().toLowerCase() : '';
				if (!VALID_HOST_RE.test(host) || isForbiddenHost(host)) {
					errors.push(`Invalid outbound host: "${String(h)}".`);
				} else if (!outboundHosts.includes(host)) {
					outboundHosts.push(host);
				}
			}
		}
	}

	const csp: IntegrationCspPolicy = {};
	if (rawPerm?.csp !== undefined) {
		if (!rawPerm.csp || typeof rawPerm.csp !== 'object') {
			errors.push('permissions.csp must be an object.');
		} else {
			const c = rawPerm.csp as Record<string, unknown>;
			for (const dir of ['scriptSrc', 'connectSrc', 'frameSrc', 'imgSrc'] as const) {
				if (c[dir] === undefined) continue;
				if (!Array.isArray(c[dir])) {
					errors.push(`permissions.csp.${dir} must be an array.`);
					continue;
				}
				const list: string[] = [];
				for (const item of c[dir] as unknown[]) {
					const origin = typeof item === 'string' ? normalizeCspOrigin(item) : null;
					if (!origin) {
						errors.push(`Invalid HTTPS CSP origin in ${dir}: "${String(item)}".`);
					} else if (!list.includes(origin)) {
						list.push(origin);
					}
				}
				if (list.length) csp[dir] = list;
			}
		}
	}

	const permissionsPolicy: string[] = [];
	if (rawPerm?.permissionsPolicy !== undefined) {
		if (!Array.isArray(rawPerm.permissionsPolicy)) {
			errors.push('permissions.permissionsPolicy must be an array.');
		} else {
			for (const item of rawPerm.permissionsPolicy) {
				const trimmed = typeof item === 'string' ? item.trim() : '';
				if (!VALID_PERMISSIONS_POLICY_RE.test(trimmed)) {
					errors.push(`Invalid Permissions-Policy directive: "${String(item)}".`);
				} else if (!permissionsPolicy.includes(trimmed)) {
					permissionsPolicy.push(trimmed);
				}
			}
		}
	}

	const csrfExemptPaths: string[] = [];
	if (rawPerm?.csrfExemptPaths !== undefined) {
		if (!Array.isArray(rawPerm.csrfExemptPaths)) {
			errors.push('permissions.csrfExemptPaths must be an array.');
		} else {
			const expectedPrefix = id ? `/api/public/integrations/${id}/` : '/api/public/integrations/';
			for (const p of rawPerm.csrfExemptPaths) {
				if (typeof p !== 'string' || !isSafePath(p) || !p.startsWith(expectedPrefix)) {
					errors.push(`csrfExemptPaths entries must start with ${expectedPrefix}: "${String(p)}".`);
				} else if (!csrfExemptPaths.includes(p)) {
					csrfExemptPaths.push(p);
				}
			}
		}
	}

	// Optional settings fields
	const fields: IntegrationFieldDef[] = [];
	if (m.fields !== undefined) {
		if (!Array.isArray(m.fields)) {
			errors.push('fields must be an array.');
		} else {
			for (const f of m.fields.slice(0, 24)) {
				if (!f || typeof f !== 'object') continue;
				const fo = f as Record<string, unknown>;
				const key = typeof fo.key === 'string' ? fo.key.trim() : '';
				const label = typeof fo.label === 'string' ? fo.label.trim().slice(0, 80) : '';
				const type = typeof fo.type === 'string' && VALID_FIELD_TYPES.has(fo.type as IntegrationFieldType)
					? (fo.type as IntegrationFieldType)
					: null;
				if (!VALID_KEY_RE.test(key) || !label || !type) {
					errors.push(`Invalid field definition for key "${key || '(missing)'}".`);
					continue;
				}
				const def: IntegrationFieldDef = { key, label, type };
				if (typeof fo.description === 'string') def.description = fo.description.trim().slice(0, 200);
				if (typeof fo.placeholder === 'string') def.placeholder = fo.placeholder.trim().slice(0, 120);
				if (typeof fo.required === 'boolean') def.required = fo.required;
				if (
					typeof fo.defaultValue === 'string' ||
					typeof fo.defaultValue === 'number' ||
					typeof fo.defaultValue === 'boolean'
				) {
					def.defaultValue = fo.defaultValue;
				}
				if (type === 'select' && Array.isArray(fo.options)) {
					def.options = fo.options
						.filter((o): o is Record<string, unknown> => Boolean(o && typeof o === 'object'))
						.map((o) => ({
							label: typeof o.label === 'string' ? o.label.trim().slice(0, 60) : '',
							value: typeof o.value === 'string' ? o.value.trim().slice(0, 60) : ''
						}))
						.filter((o) => o.label && o.value);
				}
				fields.push(def);
			}
		}
	}

	// Optional secret declarations
	const secrets: IntegrationSecretDef[] = [];
	if (m.secrets !== undefined) {
		if (!Array.isArray(m.secrets)) {
			errors.push('secrets must be an array.');
		} else {
			for (const s of m.secrets.slice(0, 12)) {
				if (!s || typeof s !== 'object') continue;
				const so = s as Record<string, unknown>;
				const key = typeof so.key === 'string' ? so.key.trim() : '';
				const label = typeof so.label === 'string' ? so.label.trim().slice(0, 80) : '';
				if (!VALID_KEY_RE.test(key) || !label) {
					errors.push(`Invalid secret definition for key "${key || '(missing)'}".`);
					continue;
				}
				const def: IntegrationSecretDef = { key, label };
				if (typeof so.description === 'string') def.description = so.description.trim().slice(0, 200);
				if (typeof so.placeholder === 'string') def.placeholder = so.placeholder.trim().slice(0, 120);
				if (typeof so.envFallback === 'string' && /^[A-Z][A-Z0-9_]{1,63}$/.test(so.envFallback)) {
					def.envFallback = so.envFallback;
				}
				secrets.push(def);
			}
		}
	}

	const publicRoutes: string[] = [];
	if (m.publicRoutes !== undefined && Array.isArray(m.publicRoutes)) {
		for (const r of m.publicRoutes.slice(0, 12)) {
			if (
				typeof r === 'string' &&
				isSafePath(r) &&
				!RESERVED_ROUTE_PREFIXES.some((prefix) => r === prefix.slice(0, -1) || r.startsWith(prefix)) &&
				!publicRoutes.includes(r)
			) {
				publicRoutes.push(r);
			}
		}
	}

	if (errors.length > 0) {
		return { ok: false, errors };
	}

	const manifest: IntegrationManifest = {
		id,
		name,
		version,
		description,
		author,
		category,
		kind,
		icon: typeof m.icon === 'string' ? m.icon.trim().slice(0, 40) : undefined,
		permissions: {
			scopes,
			...(outboundHosts.length ? { outboundHosts } : {}),
			...(Object.keys(csp).length ? { csp } : {}),
			...(permissionsPolicy.length ? { permissionsPolicy } : {}),
			...(csrfExemptPaths.length ? { csrfExemptPaths } : {})
		},
		...(fields.length ? { fields } : {}),
		...(secrets.length ? { secrets } : {}),
		...(publicRoutes.length ? { publicRoutes } : {}),
		...(typeof m.hasCustomSettingsUi === 'boolean' ? { hasCustomSettingsUi: m.hasCustomSettingsUi } : {}),
		...(typeof m.defaultEnabled === 'boolean' ? { defaultEnabled: m.defaultEnabled } : {})
	};

	return { ok: true, manifest, errors: [] };
}

/** Deterministic canonical string representing an integration's requested permissions (for hashing/auditing). */
export function canonicalPermissionsString(permissions: IntegrationPermissions): string {
	return JSON.stringify({
		scopes: [...permissions.scopes].sort(),
		outboundHosts: [...(permissions.outboundHosts ?? [])].sort(),
		csp: {
			scriptSrc: [...(permissions.csp?.scriptSrc ?? [])].sort(),
			connectSrc: [...(permissions.csp?.connectSrc ?? [])].sort(),
			frameSrc: [...(permissions.csp?.frameSrc ?? [])].sort(),
			imgSrc: [...(permissions.csp?.imgSrc ?? [])].sort()
		},
		permissionsPolicy: [...(permissions.permissionsPolicy ?? [])].sort(),
		csrfExemptPaths: [...(permissions.csrfExemptPaths ?? [])].sort()
	});
}

/** Merges public integration CSP additions into a base directive list without duplicates. */
export function mergeCspOrigins(base: string[], additions: (string | undefined)[]): string[] {
	const seen = new Set(base);
	const out = [...base];
	for (const raw of additions) {
		if (!raw) continue;
		const origin = normalizeCspOrigin(raw);
		if (origin && !seen.has(origin)) {
			seen.add(origin);
			out.push(origin);
		}
	}
	return out;
}

/**
 * Merges integration Permissions-Policy directives onto a base policy map.
 * Only directives matching VALID_PERMISSIONS_POLICY_RE are accepted.
 */
export function mergePermissionsPolicy(
	base: Record<string, string>,
	additions: string[]
): string {
	const tokensByFeature = new Map<string, string[]>();
	for (const [k, v] of Object.entries(base)) {
		const inner = v.replace(/^\(/, '').replace(/\)$/, '').trim();
		tokensByFeature.set(k, inner ? inner.split(/\s+/) : []);
	}
	for (const raw of additions) {
		const trimmed = raw.trim();
		if (!VALID_PERMISSIONS_POLICY_RE.test(trimmed)) continue;
		const eqIdx = trimmed.indexOf('=');
		if (eqIdx <= 0) continue;
		const feature = trimmed.slice(0, eqIdx).toLowerCase();
		if (!tokensByFeature.has(feature)) continue;
		const inner = trimmed.slice(eqIdx + 1).replace(/^\(/, '').replace(/\)$/, '').trim();
		if (!inner) continue;
		const list = tokensByFeature.get(feature)!;
		for (const tok of inner.split(/\s+/)) {
			if (tok && !list.includes(tok)) list.push(tok);
		}
	}
	return Array.from(tokensByFeature.entries())
		.map(([k, list]) => `${k}=(${list.join(' ')})`)
		.join(', ');
}
