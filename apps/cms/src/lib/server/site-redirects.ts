import { publicSiteOwnerEmail } from './public-owner.js';
import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { z } from 'zod';

export type SiteRedirectStatus = 301 | 302 | 308;

export type SiteRedirectView = {
	id: string;
	fromPath: string;
	toPath: string;
	statusCode: SiteRedirectStatus;
	enabled: boolean;
	createdAt: number;
	updatedAt: number;
};

export type PublicSiteRedirect = {
	fromPath: string;
	toPath: string;
	statusCode: SiteRedirectStatus;
};

export function normalizeRedirectPath(raw: string): string {
	const trimmed = raw.trim();
	if (!trimmed) return '';
	// Strip query/hash for exact pathname matching
	const pathOnly = trimmed.split(/[?#]/, 1)[0] ?? '';
	const withSlash = pathOnly.startsWith('/') ? pathOnly : `/${pathOnly}`;
	const collapsed = withSlash.replace(/\/{2,}/g, '/');
	if (collapsed.length > 1 && collapsed.endsWith('/')) {
		return collapsed.slice(0, -1);
	}
	return collapsed;
}

export function isSafeRedirectTarget(raw: string): boolean {
	const trimmed = raw.trim();
	if (!trimmed || trimmed.length > 1000) return false;
	if (/[\r\n\t\0]/.test(trimmed)) return false;
	// Allow relative single-slash paths (block protocol-relative //evil.com)
	if (trimmed.startsWith('/')) {
		return !trimmed.startsWith('//');
	}
	try {
		const url = new URL(trimmed);
		return url.protocol === 'https:' || url.protocol === 'http:';
	} catch {
		return false;
	}
}

const fromPathSchema = z
	.string()
	.trim()
	.min(1, 'Source path is required')
	.max(300, 'Source path is too long')
	.transform(normalizeRedirectPath)
	.refine((v) => v.startsWith('/') && !v.startsWith('//') && v !== '/', 'Source must be a non-root path like /old-page')
	.refine((v) => !/[\r\n\t\0?#]/.test(v), 'Source path cannot contain query strings, hashes, or control characters');

const toPathSchema = z
	.string()
	.trim()
	.min(1, 'Target path or URL is required')
	.max(1000, 'Target URL is too long')
	.refine(isSafeRedirectTarget, 'Target must be a relative path (/new-page) or http(s) URL');

const statusCodeSchema = z.union([z.literal(301), z.literal(302), z.literal(308)]);

export const redirectCreateSchema = z
	.object({
		fromPath: fromPathSchema,
		toPath: toPathSchema,
		statusCode: statusCodeSchema.optional().default(308),
		enabled: z.boolean().optional().default(true)
	})
	.strict()
	.refine((v) => v.fromPath !== normalizeRedirectPath(v.toPath), {
		message: 'Redirect source and target cannot be the same path',
		path: ['toPath']
	});

export const redirectUpdateSchema = z
	.object({
		id: z.string().trim().min(1).max(120),
		fromPath: fromPathSchema.optional(),
		toPath: toPathSchema.optional(),
		statusCode: statusCodeSchema.optional(),
		enabled: z.boolean().optional()
	})
	.strict();

export const redirectDeleteSchema = z
	.object({
		id: z.string().trim().min(1).max(120)
	})
	.strict();

type RedirectRow = {
	id: string;
	from_path: string;
	to_path: string;
	status_code: number;
	enabled: number;
	created_at: number;
	updated_at: number;
};

function toStatusCode(code: number): SiteRedirectStatus {
	return code === 301 || code === 302 ? code : 308;
}

function rowToView(row: RedirectRow): SiteRedirectView {
	return {
		id: row.id,
		fromPath: row.from_path,
		toPath: row.to_path,
		statusCode: toStatusCode(row.status_code),
		enabled: Boolean(row.enabled),
		createdAt: row.created_at,
		updatedAt: row.updated_at
	};
}

export async function listSiteRedirects(userId: string): Promise<SiteRedirectView[]> {
	try {
		const { results } = await env.DB.prepare(
			`SELECT id, from_path, to_path, status_code, enabled, created_at, updated_at
			 FROM site_redirects
			 WHERE user_id = ?1
			 ORDER BY updated_at DESC, from_path ASC`
		)
			.bind(userId)
			.all<RedirectRow>();
		return results.map(rowToView);
	} catch {
		return [];
	}
}

export async function createSiteRedirect(
	userId: string,
	input: z.infer<typeof redirectCreateSchema>
): Promise<SiteRedirectView> {
	const existing = await env.DB.prepare(
		'SELECT id FROM site_redirects WHERE user_id = ?1 AND from_path = ?2'
	)
		.bind(userId, input.fromPath)
		.first<{ id: string }>();
	if (existing) {
		error(409, `A redirect for "${input.fromPath}" already exists.`);
	}
	const now = Date.now();
	const id = crypto.randomUUID();
	await env.DB.prepare(
		`INSERT INTO site_redirects (id, user_id, from_path, to_path, status_code, enabled, created_at, updated_at)
		 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`
	)
		.bind(id, userId, input.fromPath, input.toPath, input.statusCode, input.enabled ? 1 : 0, now, now)
		.run();
	return {
		id,
		fromPath: input.fromPath,
		toPath: input.toPath,
		statusCode: input.statusCode,
		enabled: input.enabled,
		createdAt: now,
		updatedAt: now
	};
}

export async function updateSiteRedirect(
	userId: string,
	input: z.infer<typeof redirectUpdateSchema>
): Promise<SiteRedirectView> {
	const current = await env.DB.prepare(
		`SELECT id, from_path, to_path, status_code, enabled, created_at, updated_at
		 FROM site_redirects
		 WHERE id = ?1 AND user_id = ?2`
	)
		.bind(input.id, userId)
		.first<RedirectRow>();
	if (!current) error(404, 'Redirect not found.');

	const nextFrom = input.fromPath ?? current.from_path;
	const nextTo = input.toPath ?? current.to_path;
	if (nextFrom === normalizeRedirectPath(nextTo)) {
		error(400, 'Redirect source and target cannot be the same path.');
	}
	const nextStatus = input.statusCode ?? toStatusCode(current.status_code);
	const nextEnabled = input.enabled ?? Boolean(current.enabled);
	const now = Date.now();

	if (nextFrom !== current.from_path) {
		const dup = await env.DB.prepare(
			'SELECT id FROM site_redirects WHERE user_id = ?1 AND from_path = ?2 AND id != ?3'
		)
			.bind(userId, nextFrom, input.id)
			.first<{ id: string }>();
		if (dup) error(409, `A redirect for "${nextFrom}" already exists.`);
	}

	await env.DB.prepare(
		`UPDATE site_redirects
		 SET from_path = ?1, to_path = ?2, status_code = ?3, enabled = ?4, updated_at = ?5
		 WHERE id = ?6 AND user_id = ?7`
	)
		.bind(nextFrom, nextTo, nextStatus, nextEnabled ? 1 : 0, now, input.id, userId)
		.run();

	return {
		id: current.id,
		fromPath: nextFrom,
		toPath: nextTo,
		statusCode: nextStatus,
		enabled: nextEnabled,
		createdAt: current.created_at,
		updatedAt: now
	};
}

export async function deleteSiteRedirect(userId: string, id: string): Promise<void> {
	const result = await env.DB.prepare('DELETE FROM site_redirects WHERE id = ?1 AND user_id = ?2')
		.bind(id, userId)
		.run();
	if ((result.meta?.changes ?? 0) === 0) {
		error(404, 'Redirect not found.');
	}
}

export async function getPublicSiteRedirects(db: D1Database): Promise<PublicSiteRedirect[]> {
	try {
		const { results } = await db
			.prepare(
				`SELECT from_path, to_path, status_code
				 FROM site_redirects
				 WHERE enabled = 1
				   AND user_id = (SELECT id FROM "user" WHERE email = ?1 COLLATE NOCASE)
				 ORDER BY from_path ASC
				 LIMIT 500`
			)
			.bind(publicSiteOwnerEmail())
			.all<{ from_path: string; to_path: string; status_code: number }>();
		return results
			.filter((r) => isSafeRedirectTarget(r.to_path))
			.map((r) => ({
				fromPath: r.from_path,
				toPath: r.to_path,
				statusCode: toStatusCode(r.status_code)
			}));
	} catch {
		return [];
	}
}
