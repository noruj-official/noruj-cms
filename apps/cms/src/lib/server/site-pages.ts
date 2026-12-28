import { publicSiteOwnerEmail } from './public-owner.js';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import {
	MAX_BLOCKS_PER_PAGE,
	isValidPageSlug,
	sanitizePageBlocks,
	sanitizePageSeo,
	slugifyPageTitle,
	type PageStatus,
	type SitePageRecord,
	type SitePageSummary
} from '#ui/blocks.js';
import { CUSTOM_CHROME_SLUGS } from '#ui/custom-blocks.js';
import { WEB_PROJECT_SYSTEM_KEY, ensureWebProject, syncWebProjectRows } from './web-project.js';

export type PublicSitemapPage = {
	slug: string;
	updatedAt: number;
	publishedAt: number | null;
};

export type SitePageMutationResult =
	| { ok: true; page: SitePageRecord }
	| { ok: false; error: string; status: 400 | 403 | 404 | 409 };

export type SitePageDeleteResult =
	| { ok: true }
	| { ok: false; error: string; status: 403 | 404 };

const pageStatusSchema = z.enum(['draft', 'published']);

const pageSeoInputSchema = z
	.object({
		title: z.string().max(120).optional(),
		description: z.string().max(320).optional(),
		canonical: z.string().max(1000).optional(),
		ogImageUrl: z.string().max(1000).optional(),
		noindex: z.boolean().optional(),
		schemaType: z
			.enum(['WebPage', 'AboutPage', 'ContactPage', 'FAQPage', 'CollectionPage'])
			.optional()
	})
	.strict();

export const createSitePageSchema = z
	.object({
		title: z.string().trim().min(1, 'Title is required').max(140, 'Title is too long'),
		slug: z.string().trim().max(80).optional(),
		description: z.string().trim().max(320).optional().default(''),
		status: pageStatusSchema.optional().default('draft'),
		showInNav: z.boolean().optional().default(false),
		sortOrder: z.number().int().min(-10000).max(10000).optional().default(0),
		seo: pageSeoInputSchema.optional().default({}),
		blocks: z.array(z.unknown()).max(MAX_BLOCKS_PER_PAGE).optional().default([])
	})
	.strict();

export const updateSitePageSchema = z
	.object({
		title: z.string().trim().min(1, 'Title is required').max(140, 'Title is too long').optional(),
		slug: z.string().trim().max(80).optional(),
		description: z.string().trim().max(320).optional(),
		status: pageStatusSchema.optional(),
		showInNav: z.boolean().optional(),
		sortOrder: z.number().int().min(-10000).max(10000).optional(),
		seo: pageSeoInputSchema.optional(),
		blocks: z.array(z.unknown()).max(MAX_BLOCKS_PER_PAGE).optional()
	})
	.strict();

export type CreateSitePageInput = z.infer<typeof createSitePageSchema>;
export type UpdateSitePageInput = z.infer<typeof updateSitePageSchema>;

type SitePageRow = {
	id: string;
	user_id: string;
	slug: string;
	title: string;
	description: string;
	status: string;
	show_in_nav: number;
	sort_order: number;
	seo_json: string;
	blocks_json: string;
	created_at: number;
	updated_at: number;
	published_at: number | null;
	is_system?: number;
	source_project_id?: string | null;
};

type SitePageSummaryRow = Omit<SitePageRow, 'blocks_json'> & {
	block_count?: number;
	blocks_json?: string;
};

function safeParseJson<T>(raw: string, fallback: T): T {
	try {
		return JSON.parse(raw) as T;
	} catch {
		return fallback;
	}
}

function toStatus(raw: string): PageStatus {
	return raw === 'published' ? 'published' : 'draft';
}

function rowToRecord(row: SitePageRow): SitePageRecord {
	const blocks = sanitizePageBlocks(safeParseJson<unknown>(row.blocks_json, []));
	const seo = sanitizePageSeo(safeParseJson<unknown>(row.seo_json, {}));
	return {
		id: row.id,
		slug: row.slug,
		title: row.title,
		description: row.description,
		status: toStatus(row.status),
		showInNav: Boolean(row.show_in_nav),
		sortOrder: row.sort_order,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		publishedAt: row.published_at ?? null,
		blockCount: blocks.length,
		isSystem: Boolean(row.is_system),
		sourceProjectId: row.source_project_id ?? null,
		seo,
		blocks
	};
}

function rowToSummary(row: SitePageSummaryRow): SitePageSummary {
	const seo = sanitizePageSeo(safeParseJson<unknown>(row.seo_json, {}));
	const blockCount =
		typeof row.block_count === 'number' && Number.isFinite(row.block_count)
			? Math.max(0, Math.trunc(row.block_count))
			: row.blocks_json
				? sanitizePageBlocks(safeParseJson<unknown>(row.blocks_json, [])).length
				: 0;
	return {
		id: row.id,
		slug: row.slug,
		title: row.title,
		description: row.description,
		status: toStatus(row.status),
		showInNav: Boolean(row.show_in_nav),
		sortOrder: row.sort_order,
		updatedAt: row.updated_at,
		publishedAt: row.published_at ?? null,
		blockCount,
		isSystem: Boolean(row.is_system),
		sourceProjectId: row.source_project_id ?? null,
		seo
	};
}

async function findWebProjectIdSafe(userId: string, db: D1Database): Promise<string | null> {
	try {
		const row = await db
			.prepare('SELECT id FROM pages WHERE user_id = ?1 AND system_key = ?2 LIMIT 1')
			.bind(userId, WEB_PROJECT_SYSTEM_KEY)
			.first<{ id: string }>();
		return row?.id ?? null;
	} catch (err) {
		console.error('[site-pages] findWebProjectIdSafe failed:', err);
		return null;
	}
}

function isUniqueConstraintError(err: unknown): boolean {
	if (!err || typeof err !== 'object') return false;
	const msg = 'message' in err ? String(err.message) : '';
	return /UNIQUE constraint failed/i.test(msg);
}

export async function listSitePages(
	userId: string,
	db: D1Database = env.DB
): Promise<SitePageSummary[]> {
	try {
		const { results } = await db
			.prepare(
				`SELECT id, user_id, slug, title, description, status, show_in_nav, sort_order,
				        seo_json, COALESCE(json_array_length(blocks_json), 0) AS block_count,
				        created_at, updated_at, published_at, is_system, source_project_id
				 FROM site_pages
				 WHERE user_id = ?1
				 ORDER BY sort_order ASC, updated_at DESC`
			)
			.bind(userId)
			.all<SitePageSummaryRow>();
		return results.map(rowToSummary);
	} catch (err) {
		console.error('[site-pages] listSitePages failed:', err);
		throw err;
	}
}

export async function getSitePageById(
	userId: string,
	id: string,
	db: D1Database = env.DB
): Promise<SitePageRecord | null> {
	const row = await db
		.prepare(
			`SELECT id, user_id, slug, title, description, status, show_in_nav, sort_order,
			        seo_json, blocks_json, created_at, updated_at, published_at,
			        is_system, source_project_id
			 FROM site_pages
			 WHERE id = ?1 AND user_id = ?2`
		)
		.bind(id, userId)
		.first<SitePageRow>();
	return row ? rowToRecord(row) : null;
}

export async function createSitePage(
	userId: string,
	input: CreateSitePageInput,
	db: D1Database = env.DB
): Promise<SitePageMutationResult> {
	const rawSlug = input.slug && input.slug.length > 0 ? input.slug : input.title;
	const trimmedRaw = rawSlug.trim().toLowerCase();
	const isChromeSlug = CUSTOM_CHROME_SLUGS.has(trimmedRaw);
	const slug = isChromeSlug ? trimmedRaw : slugifyPageTitle(rawSlug);
	if (!isValidPageSlug(slug, { allowSystem: isChromeSlug })) {
		return {
			ok: false,
			status: 400,
			error: slug
				? `Slug "${slug}" is reserved or invalid.`
				: 'A valid URL slug is required.'
		};
	}

	const existing = await db
		.prepare('SELECT id FROM site_pages WHERE user_id = ?1 AND slug = ?2')
		.bind(userId, slug)
		.first<{ id: string }>();
	if (existing) {
		return {
			ok: false,
			status: 409,
			error: `A page with slug "${slug}" already exists.`
		};
	}

	const now = Date.now();
	const id = crypto.randomUUID();
	const status: PageStatus = input.status === 'published' ? 'published' : 'draft';
	const publishedAt = status === 'published' ? now : null;
	const seo = sanitizePageSeo(input.seo);
	const blocks = sanitizePageBlocks(input.blocks);
	const seoJson = JSON.stringify(seo);
	const blocksJson = JSON.stringify(blocks);
	let sourceProjectId = await findWebProjectIdSafe(userId, db);
	if (!sourceProjectId) {
		try {
			const ensured = await ensureWebProject(userId, db);
			sourceProjectId = ensured.projectId;
		} catch (err) {
			console.error('[site-pages] ensureWebProject during createSitePage failed:', err);
		}
	}

	try {
		await db
			.prepare(
				`INSERT INTO site_pages (
					id, user_id, slug, title, description, status, show_in_nav, sort_order,
					seo_json, blocks_json, created_at, updated_at, published_at,
					is_system, source_project_id
				) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, 0, ?14)`
			)
			.bind(
				id,
				userId,
				slug,
				input.title,
				input.description ?? '',
				status,
				input.showInNav ? 1 : 0,
				input.sortOrder ?? 0,
				seoJson,
				blocksJson,
				now,
				now,
				publishedAt,
				sourceProjectId
			)
			.run();
	} catch (err) {
		if (isUniqueConstraintError(err)) {
			return {
				ok: false,
				status: 409,
				error: `A page with slug "${slug}" already exists.`
			};
		}
		throw err;
	}

	if (sourceProjectId) {
		await syncWebProjectRows(userId, sourceProjectId, db);
	}

	return {
		ok: true,
		page: {
			id,
			slug,
			title: input.title,
			description: input.description ?? '',
			status,
			showInNav: Boolean(input.showInNav),
			sortOrder: input.sortOrder ?? 0,
			createdAt: now,
			updatedAt: now,
			publishedAt,
			blockCount: blocks.length,
			isSystem: false,
			sourceProjectId,
			seo,
			blocks
		}
	};
}

export async function updateSitePage(
	userId: string,
	id: string,
	input: UpdateSitePageInput,
	db: D1Database = env.DB
): Promise<SitePageMutationResult> {
	const current = await db
		.prepare(
			`SELECT id, user_id, slug, title, description, status, show_in_nav, sort_order,
			        seo_json, blocks_json, created_at, updated_at, published_at,
			        is_system, source_project_id
			 FROM site_pages
			 WHERE id = ?1 AND user_id = ?2`
		)
		.bind(id, userId)
		.first<SitePageRow>();

	if (!current) {
		return { ok: false, status: 404, error: 'Page not found.' };
	}

	const isSystem = Boolean(current.is_system);
	let nextSlug = current.slug;
	if (input.slug !== undefined) {
		const trimmedRaw = input.slug.trim().toLowerCase();
		const isChromeSlug = CUSTOM_CHROME_SLUGS.has(trimmedRaw);
		nextSlug = isChromeSlug ? trimmedRaw : slugifyPageTitle(input.slug);
		if (isSystem && nextSlug !== current.slug) {
			return {
				ok: false,
				status: 400,
				error: 'System page slugs cannot be changed.'
			};
		}
		if (!isChromeSlug && !isValidPageSlug(nextSlug, { allowSystem: isSystem })) {
			return {
				ok: false,
				status: 400,
				error: nextSlug
					? `Slug "${nextSlug}" is reserved or invalid.`
					: 'A valid URL slug is required.'
			};
		}
		if (nextSlug !== current.slug) {
			const dup = await db
				.prepare('SELECT id FROM site_pages WHERE user_id = ?1 AND slug = ?2 AND id != ?3')
				.bind(userId, nextSlug, id)
				.first<{ id: string }>();
			if (dup) {
				return {
					ok: false,
					status: 409,
					error: `A page with slug "${nextSlug}" already exists.`
				};
			}
		}
	}

	const nextTitle = input.title ?? current.title;
	const nextDescription = input.description ?? current.description;
	const nextStatus: PageStatus = input.status ?? toStatus(current.status);
	const nextShowInNav = input.showInNav ?? Boolean(current.show_in_nav);
	const nextSortOrder = input.sortOrder ?? current.sort_order;
	const nextSeo =
		input.seo !== undefined
			? sanitizePageSeo(input.seo)
			: sanitizePageSeo(safeParseJson<unknown>(current.seo_json, {}));
	const nextBlocks =
		input.blocks !== undefined
			? sanitizePageBlocks(input.blocks)
			: sanitizePageBlocks(safeParseJson<unknown>(current.blocks_json, []));

	const now = Date.now();
	const nextPublishedAt =
		nextStatus === 'published' ? (current.published_at ?? now) : null;

	try {
		await db
			.prepare(
				`UPDATE site_pages
				 SET slug = ?1, title = ?2, description = ?3, status = ?4, show_in_nav = ?5,
				     sort_order = ?6, seo_json = ?7, blocks_json = ?8, updated_at = ?9, published_at = ?10
				 WHERE id = ?11 AND user_id = ?12`
			)
			.bind(
				nextSlug,
				nextTitle,
				nextDescription,
				nextStatus,
				nextShowInNav ? 1 : 0,
				nextSortOrder,
				JSON.stringify(nextSeo),
				JSON.stringify(nextBlocks),
				now,
				nextPublishedAt,
				id,
				userId
			)
			.run();
	} catch (err) {
		if (isUniqueConstraintError(err)) {
			return {
				ok: false,
				status: 409,
				error: `A page with slug "${nextSlug}" already exists.`
			};
		}
		throw err;
	}

	const sourceProjectId = current.source_project_id ?? null;
	if (sourceProjectId) {
		await syncWebProjectRows(userId, sourceProjectId, db);
	}

	return {
		ok: true,
		page: {
			id: current.id,
			slug: nextSlug,
			title: nextTitle,
			description: nextDescription,
			status: nextStatus,
			showInNav: nextShowInNav,
			sortOrder: nextSortOrder,
			createdAt: current.created_at,
			updatedAt: now,
			publishedAt: nextPublishedAt,
			blockCount: nextBlocks.length,
			isSystem,
			sourceProjectId,
			seo: nextSeo,
			blocks: nextBlocks
		}
	};
}

export async function deleteSitePage(
	userId: string,
	id: string,
	db: D1Database = env.DB
): Promise<SitePageDeleteResult> {
	const existing = await db
		.prepare('SELECT id, is_system, source_project_id FROM site_pages WHERE id = ?1 AND user_id = ?2')
		.bind(id, userId)
		.first<{ id: string; is_system?: number; source_project_id?: string | null }>();
	if (!existing) {
		return { ok: false, status: 404, error: 'Page not found.' };
	}
	if (existing.is_system === 1) {
		return { ok: false, status: 403, error: 'System pages cannot be deleted.' };
	}

	const result = await db
		.prepare('DELETE FROM site_pages WHERE id = ?1 AND user_id = ?2 AND is_system = 0')
		.bind(id, userId)
		.run();
	if ((result.meta?.changes ?? 0) === 0) {
		return { ok: false, status: 404, error: 'Page not found.' };
	}
	if (existing.source_project_id) {
		await syncWebProjectRows(userId, existing.source_project_id, db);
	}
	return { ok: true };
}

export async function getPublicSitePageSummaries(db: D1Database): Promise<SitePageSummary[]> {
	try {
		const { results } = await db
			.prepare(
				`SELECT id, user_id, slug, title, description, status, show_in_nav, sort_order,
				        seo_json, COALESCE(json_array_length(blocks_json), 0) AS block_count,
				        created_at, updated_at, published_at, is_system, source_project_id
				 FROM site_pages
				 WHERE status = 'published' AND user_id = (SELECT id FROM "user" WHERE email = ?1 COLLATE NOCASE)
				 ORDER BY sort_order ASC, updated_at DESC
				 LIMIT 200`
			)
			.bind(publicSiteOwnerEmail())
			.all<SitePageSummaryRow>();
		return results.map(rowToSummary);
	} catch (err) {
		console.error('[site-pages] getPublicSitePageSummaries failed:', err);
		return [];
	}
}

export async function getPublicSitePageBySlug(
	db: D1Database,
	slug: string
): Promise<SitePageRecord | null> {
	const normalized = slug.trim().toLowerCase();
	if (!isValidPageSlug(normalized, { allowSystem: true })) return null;
	try {
		const row = await db
			.prepare(
				`SELECT id, user_id, slug, title, description, status, show_in_nav, sort_order,
				        seo_json, blocks_json, created_at, updated_at, published_at,
				        is_system, source_project_id
				 FROM site_pages
				 WHERE status = 'published' AND slug = ?1
				   AND user_id = (SELECT id FROM "user" WHERE email = ?2 COLLATE NOCASE)
				 LIMIT 1`
			)
			.bind(normalized, publicSiteOwnerEmail())
			.first<SitePageRow>();
		return row ? rowToRecord(row) : null;
	} catch (err) {
		console.error('[site-pages] getPublicSitePageBySlug failed:', err);
		return null;
	}
}

export async function getPublicSitemapPages(db: D1Database): Promise<PublicSitemapPage[]> {
	try {
		const { results } = await db
			.prepare(
				`SELECT slug, seo_json, updated_at, published_at
				 FROM site_pages
				 WHERE status = 'published' AND user_id = (SELECT id FROM "user" WHERE email = ?1 COLLATE NOCASE)
				 ORDER BY sort_order ASC, updated_at DESC
				 LIMIT 500`
			)
			.bind(publicSiteOwnerEmail())
			.all<{
				slug: string;
				seo_json: string;
				updated_at: number;
				published_at: number | null;
			}>();

		const pages: PublicSitemapPage[] = [];
		for (const row of results) {
			const seo = sanitizePageSeo(safeParseJson<unknown>(row.seo_json, {}));
			if (seo.noindex) continue;
			pages.push({
				slug: row.slug,
				updatedAt: row.updated_at,
				publishedAt: row.published_at ?? null
			});
		}
		return pages;
	} catch (err) {
		console.error('[site-pages] getPublicSitemapPages failed:', err);
		return [];
	}
}
