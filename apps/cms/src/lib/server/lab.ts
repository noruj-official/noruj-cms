import { error } from '@sveltejs/kit';
import { docToMarkdown } from '#lib/markdown.js';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import { sanitizePageBlocks, sanitizePageSeo, type PageBlock, type SitePageSeo } from '#ui/blocks.js';
import {
	RESERVED_SITE_SLUGS,
	resolveLabCostInr,
	slugifyLabTitle,
	type CategoryInput,
	type ContactMessageView,
	type LabCategory,
	type LabComponentItem,
	type LabDraftDiff,
	type LabEntryRevision,
	type LabEntryView,
	type LabFieldChange,
	type LabPublishInput,
	type SiteRouteInput,
	type SiteRouteKind,
	type SiteRouteLayout,
	type SiteRouteView
} from '#lib/lab.js';

type LabEntryRow = {
	id: string;
	source_page_id: string | null;
	source_row_id: string | null;
	route_id: string;
	route_slug?: string | null;
	slug: string;
	category: string;
	title: string;
	summary: string;
	problem: string;
	components_json: string;
	cost_inr: number;
	youtube_url: string;
	repo_url: string;
	cover_url: string;
	body_md: string;
	results: string;
	layout_mode?: string | null;
	blocks_json?: string | null;
	seo_json?: string | null;
	status: 'draft' | 'published';
	featured: number;
	created_at: number;
	updated_at: number;
	published_at: number | null;
};

type LabEntrySummaryRow = {
	id: string;
	source_page_id: string | null;
	source_row_id: string | null;
	route_id: string;
	route_slug?: string | null;
	slug: string;
	category: string;
	title: string;
	summary: string;
	cost_inr: number;
	cover_url: string;
	status: 'draft' | 'published';
	featured: number;
	created_at: number;
	updated_at: number;
	published_at: number | null;
};

type LabSitemapRow = {
	slug: string;
	route_id: string;
	route_slug: string | null;
	title: string;
	summary: string;
	category: string;
	cover_url: string;
	updated_at: number;
	published_at: number | null;
};

export interface LabSitemapEntry {
	slug: string;
	routeId: string;
	routeSlug: string;
	title: string;
	summary: string;
	category: string;
	coverUrl: string;
	updatedAt: number;
	publishedAt: number | null;
}

type SiteRouteRow = {
	id: string;
	slug: string;
	label: string;
	description: string;
	kind: SiteRouteKind;
	icon: string;
	sort_order: number;
	visible_in_nav: number;
	post_count?: number;
};

type CategoryRow = {
	id: string;
	label: string;
	short: string;
	icon: string;
	sort_order: number;
	post_count?: number;
};

type ContactRow = {
	id: string;
	name: string;
	email: string;
	topic: string;
	message: string;
	created_at: number;
};

function parseComponents(raw: string): LabComponentItem[] {
	try {
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? (parsed as LabComponentItem[]) : [];
	} catch {
		return [];
	}
}

function parseBlocks(raw: string | null | undefined): PageBlock[] {
	if (!raw) return [];
	try {
		return sanitizePageBlocks(JSON.parse(raw));
	} catch {
		return [];
	}
}

function parseSeo(raw: string | null | undefined): SitePageSeo {
	if (!raw) return sanitizePageSeo({});
	try {
		return sanitizePageSeo(JSON.parse(raw));
	} catch {
		return sanitizePageSeo({});
	}
}

function parseLayoutMode(raw: string | null | undefined): 'markdown' | 'blocks' | 'hybrid' {
	return raw === 'blocks' || raw === 'hybrid' ? raw : 'markdown';
}

function toLabEntryView(row: LabEntryRow): LabEntryView {
	return {
		id: row.id,
		sourcePageId: row.source_page_id,
		sourceRowId: row.source_row_id ?? null,
		routeId: row.route_id ?? 'studio',
		routeSlug: row.route_slug ?? undefined,
		slug: row.slug,
		category: row.category,
		title: row.title,
		summary: row.summary,
		problem: row.problem,
		components: parseComponents(row.components_json),
		costInr: row.cost_inr,
		youtubeUrl: row.youtube_url,
		repoUrl: row.repo_url,
		coverUrl: row.cover_url,
		bodyMd: row.body_md,
		results: row.results,
		layoutMode: parseLayoutMode(row.layout_mode),
		blocks: parseBlocks(row.blocks_json),
		seo: parseSeo(row.seo_json),
		status: row.status,
		featured: Boolean(row.featured),
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		publishedAt: row.published_at
	};
}

type StoredRouteSettings = {
	layout?: SiteRouteLayout;
	showCategoryFilters?: boolean;
	previousSlugs?: string[];
};

function sanitizeStoredRouteSettings(raw: unknown): StoredRouteSettings {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
	const obj = raw as Record<string, unknown>;
	const layout: SiteRouteLayout = obj.layout === 'list' ? 'list' : 'grid';
	const showCategoryFilters = obj.showCategoryFilters === false ? false : true;
	const previousSlugs = Array.isArray(obj.previousSlugs)
		? Array.from(
				new Set(
					obj.previousSlugs
						.filter((v): v is string => typeof v === 'string')
						.map((v) => v.trim().toLowerCase())
						.filter((v) => /^[a-z0-9-]+$/.test(v))
				)
			).slice(0, 20)
		: [];
	return { layout, showCategoryFilters, previousSlugs };
}

function normalizePreviousSlugs(slugs: string[] | undefined, currentSlug: string): string[] {
	if (!slugs || slugs.length === 0) return [];
	const current = currentSlug.trim().toLowerCase();
	const out: string[] = [];
	const seen = new Set<string>();
	for (const raw of slugs) {
		const slug = raw.trim().toLowerCase();
		if (!slug || slug === current || seen.has(slug) || !/^[a-z0-9-]+$/.test(slug)) continue;
		seen.add(slug);
		out.push(slug);
		if (out.length >= 20) break;
	}
	return out;
}

async function readSiteContentObject(
	db: D1Database,
	opts: { required?: boolean } = {}
): Promise<{ userId: string; data: Record<string, unknown> } | null> {
	const owner = await db
		.prepare('SELECT id FROM "user" WHERE email = ?1 COLLATE NOCASE LIMIT 1')
		.bind(publicSiteOwnerEmail())
		.first<{ id: string }>();
	if (!owner) {
		if (opts.required) throw error(500, 'Configured site owner account was not found.');
		return null;
	}
	const row = await db
		.prepare('SELECT site_content_json FROM site_settings WHERE user_id = ?1')
		.bind(owner.id)
		.first<{ site_content_json?: string | null }>();
	let data: Record<string, unknown> = {};
	if (row?.site_content_json) {
		const parsed = JSON.parse(row.site_content_json);
		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
			throw error(500, 'Site settings JSON is malformed.');
		}
		data = parsed as Record<string, unknown>;
	}
	return { userId: owner.id, data };
}

export async function readRouteSettingsMap(
	db: D1Database,
	opts: { required?: boolean } = {}
): Promise<Record<string, StoredRouteSettings>> {
	const found = await readSiteContentObject(db, opts);
	const rawMap = found?.data.collections;
	if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return {};
	const result: Record<string, StoredRouteSettings> = {};
	for (const [id, value] of Object.entries(rawMap as Record<string, unknown>)) {
		result[id] = sanitizeStoredRouteSettings(value);
	}
	return result;
}

function buildRouteSettingsUpsertStmt(
	db: D1Database,
	ownerUserId: string,
	routeId: string,
	settings: StoredRouteSettings,
	now: number
): D1PreparedStatement {
	const settingsJson = JSON.stringify(settings);
	const initialJson = JSON.stringify({ collections: { [routeId]: settings } });
	const jsonPath = `$.collections."${routeId.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
	return db
		.prepare(
			`INSERT INTO site_settings (user_id, site_content_json, updated_at)
			 VALUES (?1, ?2, ?3)
			 ON CONFLICT(user_id) DO UPDATE SET
			   site_content_json = json_set(
			     CASE
			       WHEN json_type(site_settings.site_content_json) = 'object' THEN
			         CASE
			           WHEN json_type(site_settings.site_content_json, '$.collections') = 'object'
			           THEN site_settings.site_content_json
			           ELSE json_set(site_settings.site_content_json, '$.collections', json('{}'))
			         END
			       ELSE json('{"collections":{}}')
			     END,
			     ?4,
			     json(?5)
			   ),
			   updated_at = excluded.updated_at`
		)
		.bind(ownerUserId, initialJson, now, jsonPath, settingsJson);
}

function buildRouteSettingsDeleteStmt(
	db: D1Database,
	ownerUserId: string,
	routeId: string,
	now: number
): D1PreparedStatement {
	const jsonPath = `$.collections."${routeId.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
	return db
		.prepare(
			`UPDATE site_settings
			    SET site_content_json = json_remove(site_content_json, ?1),
			        updated_at = ?2
			  WHERE user_id = ?3
			    AND json_type(site_content_json, '$.collections') = 'object'`
		)
		.bind(jsonPath, now, ownerUserId);
}

function toSiteRouteView(row: SiteRouteRow, settings?: StoredRouteSettings): SiteRouteView {
	const normalized = sanitizeStoredRouteSettings(settings);
	return {
		id: row.id,
		slug: row.slug,
		label: row.label,
		description: row.description,
		kind: row.kind,
		icon: row.icon,
		sortOrder: row.sort_order,
		visibleInNav: Boolean(row.visible_in_nav),
		layout: normalized.layout ?? 'grid',
		showCategoryFilters: normalized.showCategoryFilters ?? true,
		previousSlugs: normalizePreviousSlugs(normalized.previousSlugs, row.slug),
		postCount: row.post_count ?? 0
	};
}

function toLabEntrySummaryView(row: LabEntrySummaryRow): LabEntryView {
	return {
		id: row.id,
		sourcePageId: row.source_page_id,
		sourceRowId: row.source_row_id ?? null,
		routeId: row.route_id ?? 'studio',
		routeSlug: row.route_slug ?? undefined,
		slug: row.slug,
		category: row.category,
		title: row.title,
		summary: row.summary,
		problem: '',
		components: [],
		costInr: row.cost_inr,
		youtubeUrl: '',
		repoUrl: '',
		coverUrl: row.cover_url,
		bodyMd: '',
		results: '',
		status: row.status,
		featured: Boolean(row.featured),
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		publishedAt: row.published_at
	};
}

export async function listSiteRoutes(
	db: D1Database,
	opts: { publishedOnly?: boolean } = {}
): Promise<SiteRouteView[]> {
	const countWhere = opts.publishedOnly
		? `e.route_id = r.id AND e.status = 'published'`
		: `e.route_id = r.id`;
	const [{ results }, settingsMap] = await Promise.all([
		db
			.prepare(
				`SELECT r.id, r.slug, r.label, r.description, r.kind, r.icon, r.sort_order, r.visible_in_nav,
				        (SELECT COUNT(*) FROM studio_entries e WHERE ${countWhere}) AS post_count
				   FROM site_routes r
				  ORDER BY r.sort_order ASC, r.label ASC`
			)
			.all<SiteRouteRow>(),
		readRouteSettingsMap(db)
	]);
	return results.map((row) => toSiteRouteView(row, settingsMap[row.id]));
}

export async function upsertSiteRoute(db: D1Database, input: SiteRouteInput): Promise<SiteRouteView> {
	const now = Date.now();
	const id = input.id?.trim() || crypto.randomUUID();
	const slug = input.slug.trim().toLowerCase();

	if (RESERVED_SITE_SLUGS.has(slug)) {
		throw error(400, `Slug "/${slug}" is reserved.`);
	}

	const [existing, allRoutesRes, owner] = await Promise.all([
		db
			.prepare(`SELECT id, slug, kind FROM site_routes WHERE id = ?`)
			.bind(id)
			.first<{ id: string; slug: string; kind: SiteRouteKind }>(),
		db
			.prepare(`SELECT id, slug FROM site_routes WHERE id != ?`)
			.bind(id)
			.all<{ id: string; slug: string }>(),
		readSiteContentObject(db, { required: true })
	]);
	if (!owner) throw error(500, 'Configured site owner account was not found.');

	const rawMap = owner.data.collections;
	const settingsMap: Record<string, StoredRouteSettings> = {};
	if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) {
		for (const [routeId, value] of Object.entries(rawMap as Record<string, unknown>)) {
			settingsMap[routeId] = sanitizeStoredRouteSettings(value);
		}
	}

	const activeRouteSlugs = new Set((allRoutesRes.results ?? []).map((r) => r.slug.trim().toLowerCase()));
	if (activeRouteSlugs.has(slug)) {
		throw error(409, `Route slug "/${slug}" is already in use.`);
	}

	const currentSettings = sanitizeStoredRouteSettings(settingsMap[id]);
	const nextPreviousBase =
		input.previousSlugs !== undefined
			? input.previousSlugs
			: (currentSettings.previousSlugs ?? []);
	const mergedPrevious =
		existing && existing.slug !== slug
			? [...nextPreviousBase, existing.slug]
			: nextPreviousBase;
	const uniquePrevious = Array.from(
		new Set(
			mergedPrevious
				.map((v) => v.trim().toLowerCase())
				.filter((v) => v && v !== slug && /^[a-z0-9-]+$/.test(v))
		)
	);
	if (uniquePrevious.length > 20) {
		throw error(400, 'A route can have at most 20 previous slug aliases.');
	}
	const normalizedPrevious = uniquePrevious;

	const [pagesRes, redirRes] = await Promise.all([
		db
			.prepare(`SELECT slug FROM site_pages WHERE user_id = ?`)
			.bind(owner.userId)
			.all<{ slug: string }>(),
		db
			.prepare(`SELECT from_path FROM site_redirects WHERE user_id = ? AND enabled = 1`)
			.bind(owner.userId)
			.all<{ from_path: string }>()
	]);
	const pageSlugs = new Set((pagesRes.results ?? []).map((p) => p.slug.trim().toLowerCase()));
	const redirectFromPaths = new Set((redirRes.results ?? []).map((r) => r.from_path.trim().toLowerCase()));

	// Validate canonical slug against other routes' aliases, static pages, and enabled redirects (never steal aliases).
	for (const [otherId, otherSettings] of Object.entries(settingsMap)) {
		if (otherId === id || !otherSettings.previousSlugs?.length) continue;
		if (otherSettings.previousSlugs.includes(slug)) {
			throw error(409, `Route slug "/${slug}" conflicts with an alias assigned to another route.`);
		}
	}
	if (pageSlugs.has(slug)) {
		throw error(409, `Route slug "/${slug}" conflicts with an existing page.`);
	}
	if (redirectFromPaths.has(`/${slug}`)) {
		throw error(409, `Route slug "/${slug}" conflicts with an existing redirect rule.`);
	}

	// Validate ALL explicit/previous aliases BEFORE performing any database writes.
	for (const alias of normalizedPrevious) {
		if (RESERVED_SITE_SLUGS.has(alias)) {
			throw error(400, `Alias "/${alias}" is reserved.`);
		}
		if (activeRouteSlugs.has(alias)) {
			throw error(409, `Alias "/${alias}" conflicts with an active route.`);
		}
		if (pageSlugs.has(alias)) {
			throw error(409, `Alias "/${alias}" conflicts with an existing page.`);
		}
		if (redirectFromPaths.has(`/${alias}`)) {
			throw error(409, `Alias "/${alias}" conflicts with an existing redirect rule.`);
		}
		for (const [otherId, otherSettings] of Object.entries(settingsMap)) {
			if (otherId === id || !otherSettings.previousSlugs?.length) continue;
			if (otherSettings.previousSlugs.includes(alias)) {
				throw error(409, `Alias "/${alias}" is already assigned to another route.`);
			}
		}
	}

	const nextSettings: StoredRouteSettings = {
		layout: input.layout ?? currentSettings.layout ?? 'grid',
		showCategoryFilters:
			input.showCategoryFilters ?? currentSettings.showCategoryFilters ?? true,
		previousSlugs: normalizedPrevious
	};
	const shouldPersistSettings =
		input.layout !== undefined ||
		input.showCategoryFilters !== undefined ||
		input.previousSlugs !== undefined ||
		Boolean(existing && existing.slug !== slug) ||
		Boolean(settingsMap[id]);

	const routeStmt = existing
		? db
				.prepare(
					`UPDATE site_routes
					    SET slug = ?, label = ?, description = ?, kind = ?, icon = ?, sort_order = ?, visible_in_nav = ?, updated_at = ?
					  WHERE id = ?`
				)
				.bind(
					slug,
					input.label,
					input.description,
					input.kind,
					input.icon,
					input.sortOrder,
					input.visibleInNav ? 1 : 0,
					now,
					id
				)
		: db
				.prepare(
					`INSERT INTO site_routes (id, slug, label, description, kind, icon, sort_order, visible_in_nav, created_at, updated_at)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
				)
				.bind(
					id,
					slug,
					input.label,
					input.description,
					input.kind,
					input.icon,
					input.sortOrder,
					input.visibleInNav ? 1 : 0,
					now,
					now
				);

	const statements: D1PreparedStatement[] = [routeStmt];
	if (shouldPersistSettings && owner) {
		statements.push(buildRouteSettingsUpsertStmt(db, owner.userId, id, nextSettings, now));
	}

	await db.batch(statements);

	const saved = await db
		.prepare(
			`SELECT r.id, r.slug, r.label, r.description, r.kind, r.icon, r.sort_order, r.visible_in_nav,
			        (SELECT COUNT(*) FROM studio_entries e WHERE e.route_id = r.id) AS post_count
			   FROM site_routes r
			  WHERE r.id = ?`
		)
		.bind(id)
		.first<SiteRouteRow>();
	if (!saved) throw error(500, 'Failed to read saved route');
	return toSiteRouteView(saved, shouldPersistSettings ? nextSettings : settingsMap[id]);
}

export async function deleteSiteRoute(db: D1Database, id: string, userId: string): Promise<void> {
	if (id === 'studio' || id === 'videos' || id === 'about') {
		throw error(400, 'Built-in routes can be renamed or hidden from navigation, but not deleted.');
	}
	const countRow = await db
		.prepare(`SELECT (SELECT COUNT(*) FROM studio_entries WHERE route_id = ?1) +
			(SELECT COUNT(*) FROM studio_entry_drafts WHERE user_id = ?2 AND route_id = ?1) AS n`)
		.bind(id, userId)
		.first<{ n: number }>();
	if ((countRow?.n ?? 0) > 0) {
		throw error(409, `Cannot delete this route because ${countRow?.n} post(s) or draft(s) still use it.`);
	}
	const owner = await readSiteContentObject(db, { required: true });
	if (!owner) throw error(500, 'Configured site owner account was not found.');
	const statements: D1PreparedStatement[] = [
		db.prepare(`DELETE FROM site_routes WHERE id = ?`).bind(id),
		buildRouteSettingsDeleteStmt(db, owner.userId, id, Date.now())
	];
	await db.batch(statements);
}

export async function listLabCategories(
	db: D1Database,
	opts: { publishedOnly?: boolean } = {}
): Promise<LabCategory[]> {
	const countWhere = opts.publishedOnly
		? `e.category = c.id AND e.status = 'published'`
		: `e.category = c.id`;
	const { results } = await db
		.prepare(
			`SELECT c.id, c.label, c.short, c.icon, c.sort_order,
			        (SELECT COUNT(*) FROM studio_entries e WHERE ${countWhere}) AS post_count
			   FROM categories c
			  ORDER BY c.sort_order ASC, c.label ASC`
		)
		.all<CategoryRow>();
	return results.map((r) => ({
		id: r.id,
		label: r.label,
		short: r.short,
		icon: r.icon,
		sortOrder: r.sort_order,
		postCount: r.post_count ?? 0
	}));
}

export async function upsertLabCategory(db: D1Database, input: CategoryInput): Promise<LabCategory> {
	const now = Date.now();
	await db
		.prepare(
			`INSERT INTO categories (id, label, short, icon, sort_order, created_at, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT(id) DO UPDATE SET
			   label = excluded.label,
			   short = excluded.short,
			   icon = excluded.icon,
			   sort_order = excluded.sort_order,
			   updated_at = excluded.updated_at`
		)
		.bind(input.id, input.label, input.short, input.icon, input.sortOrder, now, now)
		.run();
	return { ...input };
}

export async function deleteLabCategory(db: D1Database, id: string): Promise<void> {
	const countRow = await db
		.prepare(`SELECT COUNT(*) AS n FROM studio_entries WHERE category = ?`)
		.bind(id)
		.first<{ n: number }>();
	if ((countRow?.n ?? 0) > 0) {
		throw error(409, `Cannot delete category "${id}" because ${countRow?.n} post(s) still use it.`);
	}
	await db.prepare(`DELETE FROM categories WHERE id = ?`).bind(id).run();
}

type EditorialRow = LabEntryRow & {
	payload: string | null;
	draft_time: number | null;
	draft_route: string | null;
};

const editorialQuery = `SELECT e.*, r.slug AS route_slug, d.payload,
       d.updated_at AS draft_time, dr.slug AS draft_route
  FROM studio_entries e
  LEFT JOIN site_routes r ON r.id = e.route_id
  LEFT JOIN studio_entry_drafts d ON d.entry_id = e.id AND d.user_id = ?1 AND d.base_updated_at = e.updated_at
  LEFT JOIN site_routes dr ON dr.id = d.route_id`;

function editorialView(row: EditorialRow): LabEntryView {
	const live = toLabEntryView(row);
	if (!row.payload) return live;
	const draft = JSON.parse(row.payload) as LabPublishInput;
	return {
		...live, ...draft, id: row.id, status: 'draft',
		sourcePageId: draft.sourcePageId ?? live.sourcePageId,
		sourceRowId: draft.sourceRowId ?? live.sourceRowId,
		blocks: sanitizePageBlocks(draft.blocks), seo: sanitizePageSeo(draft.seo),
		routeSlug: row.draft_route ?? undefined, updatedAt: row.draft_time!,
		liveSlug: live.slug, liveRouteSlug: live.routeSlug ?? 'studio'
	};
}

export async function listLabEntries(db: D1Database, userId: string): Promise<LabEntryView[]> {
	const { results } = await db.prepare(
		`${editorialQuery} ORDER BY coalesce(d.updated_at,e.updated_at) DESC`
	).bind(userId).all<EditorialRow>();
	return results.map(editorialView);
}

export async function getEditorialLabEntry(
	db: D1Database, userId: string, key: 'id' | 'slug' | 'source_page_id' | 'source_row_id', value: string
): Promise<LabEntryView | null> {
	const column = { id: 'e.id', slug: 'coalesce(d.slug,e.slug)', source_page_id: 'e.source_page_id', source_row_id: 'e.source_row_id' }[key];
	const row = await db.prepare(`${editorialQuery} WHERE ${column} = ?2 LIMIT 1`)
		.bind(userId, value).first<EditorialRow>();
	return row ? editorialView(row) : null;
}

export async function listPublishedLabEntries(
	db: D1Database,
	opts: { category?: string; route?: string; limit?: number; offset?: number } = {}
): Promise<LabEntryView[]> {
	const limit = Math.min(Math.max(Math.trunc(opts.limit ?? 100), 1), 500);
	const offset = Math.max(Math.trunc(opts.offset ?? 0), 0);
	const conditions: string[] = [`e.status = 'published'`];
	const params: unknown[] = [];

	if (opts.category) {
		conditions.push(`e.category = ?`);
		params.push(opts.category);
	}
	if (opts.route) {
		conditions.push(`(r.slug = ? OR e.route_id = ?)`);
		params.push(opts.route, opts.route);
	}
	params.push(limit, offset);

	const { results } = await db
		.prepare(
			`SELECT e.id, e.source_page_id, e.source_row_id, e.route_id, r.slug AS route_slug,
			        e.slug, e.category, e.title, e.summary, e.cost_inr, e.cover_url,
			        e.status, e.featured, e.created_at, e.updated_at, e.published_at
			   FROM studio_entries e
			   LEFT JOIN site_routes r ON r.id = e.route_id
			  WHERE ${conditions.join(' AND ')}
			  ORDER BY e.featured DESC, e.published_at DESC
			  LIMIT ? OFFSET ?`
		)
		.bind(...params)
		.all<LabEntrySummaryRow>();
	return results.map(toLabEntrySummaryView);
}

export async function listPublishedSitemapEntries(db: D1Database): Promise<LabSitemapEntry[]> {
	const { results } = await db
		.prepare(
			`SELECT e.slug, e.route_id, r.slug AS route_slug, e.title, e.summary,
			        e.category, e.cover_url, e.updated_at, e.published_at
			   FROM studio_entries e
			   LEFT JOIN site_routes r ON r.id = e.route_id
			  WHERE e.status = 'published'
			  ORDER BY e.updated_at DESC`
		)
		.all<LabSitemapRow>();
	return results.map((row) => ({
		slug: row.slug,
		routeId: row.route_id ?? 'studio',
		routeSlug: row.route_slug || row.route_id || 'studio',
		title: row.title,
		summary: row.summary,
		category: row.category,
		coverUrl: row.cover_url,
		updatedAt: row.updated_at,
		publishedAt: row.published_at
	}));
}

export async function getPublishedLabEntryBySlug(
	db: D1Database,
	slug: string
): Promise<LabEntryView | null> {
	const row = await db
		.prepare(
			`SELECT e.*, r.slug AS route_slug
			   FROM studio_entries e
			   LEFT JOIN site_routes r ON r.id = e.route_id
			  WHERE e.slug = ? AND e.status = 'published'`
		)
		.bind(slug)
		.first<LabEntryRow>();
	return row ? toLabEntryView(row) : null;
}

export async function publishLabEntry(
	db: D1Database,
	userId: string,
	input: LabPublishInput,
	useSnapshot = false
): Promise<LabEntryView> {
	let bodyMd = input.bodyMd;
	let title = input.title;
	let existing: LabEntryRow | null = null;

	if (input.sourceRowId) {
		const dbRow = await db
			.prepare(`SELECT id, page_id, props, content FROM db_rows WHERE id = ? AND user_id = ?`)
			.bind(input.sourceRowId, userId)
			.first<{ id: string; page_id: string; props: string; content: string | null }>();
		if (!dbRow) throw error(404, 'Database row not found');
		if (!useSnapshot && !bodyMd && dbRow.content) {
			try {
				bodyMd = docToMarkdown(JSON.parse(dbRow.content));
			} catch {
				bodyMd = '';
			}
		}
		existing = await db
			.prepare(`SELECT * FROM studio_entries WHERE source_row_id = ?`)
			.bind(input.sourceRowId)
			.first<LabEntryRow>();
	} else if (input.sourcePageId) {
		const page = await db
			.prepare(`SELECT id, title, content, trashed_at FROM pages WHERE id = ? AND user_id = ?`)
			.bind(input.sourcePageId, userId)
			.first<{ id: string; title: string; content: string | null; trashed_at: number | null }>();
		if (!page) throw error(404, 'Source page not found');
		if (page.trashed_at !== null) throw error(409, 'Restore this page from trash before publishing.');
		if (!useSnapshot && !bodyMd && page.content) {
			try {
				bodyMd = docToMarkdown(JSON.parse(page.content));
			} catch {
				bodyMd = '';
			}
		}
		if (!title && page.title) title = page.title;
		existing = await db
			.prepare(`SELECT * FROM studio_entries WHERE source_page_id = ?`)
			.bind(input.sourcePageId)
			.first<LabEntryRow>();
	}

	if (!existing && input.id) {
		existing = await db
			.prepare(`SELECT * FROM studio_entries WHERE id = ?`)
			.bind(input.id)
			.first<LabEntryRow>();
	}

	if (input.id && existing?.id !== input.id) throw error(409, 'Post or source changed. Reload before saving.');
	const staged = existing ? await db.prepare(
		'SELECT updated_at, payload FROM studio_entry_drafts WHERE user_id = ? AND entry_id = ? AND base_updated_at = ?'
	).bind(userId, existing.id, existing.updated_at).first<{ updated_at: number; payload: string }>() : null;
	const previous = staged ? JSON.parse(staged.payload) as LabPublishInput : null;
	const version = staged?.updated_at ?? existing?.updated_at ?? 0;
	if (input.expectedUpdatedAt !== undefined && input.expectedUpdatedAt !== version)
		throw error(409, 'Post changed. Reload before saving.');
	const now = Math.max(Date.now(), version + 1);
	const routeId = input.routeId || existing?.route_id || 'studio';
	const slug = input.slug || previous?.slug || existing?.slug || slugifyLabTitle(title);
	if (!slug || slug.length < 2) {
		throw error(400, 'Please provide a valid URL slug.');
	}

	const slugConflict = await db
		.prepare(`SELECT id FROM studio_entries WHERE slug = ? AND id != ?`)
		.bind(slug, existing?.id ?? '')
		.first<{ id: string }>();
	if (slugConflict || await db.prepare(
		'SELECT entry_id FROM studio_entry_drafts WHERE user_id = ? AND slug = ? AND entry_id != ?'
	).bind(userId, slug, existing?.id ?? '').first()) {
		throw error(409, `Slug "${slug}" is already used by another Lab post.`);
	}

	const id = existing?.id ?? crypto.randomUUID();
	const costInr = resolveLabCostInr(input.costInr, input.components);
	const componentsJson = JSON.stringify(input.components);
	const publishedAt =
		input.status === 'published' ? (existing?.published_at ?? now) : (existing?.published_at ?? null);
	const layoutMode = parseLayoutMode(input.layoutMode ?? existing?.layout_mode);
	const blocks = input.blocks !== undefined ? sanitizePageBlocks(input.blocks) : previous ? sanitizePageBlocks(previous.blocks) : parseBlocks(existing?.blocks_json);
	const seo = input.seo !== undefined ? sanitizePageSeo(input.seo) : previous ? sanitizePageSeo(previous.seo) : parseSeo(existing?.seo_json);
	const blocksJson = JSON.stringify(blocks);
	const seoJson = JSON.stringify(seo);

	if (existing?.status === 'published' && input.status === 'draft') {
		const payload = JSON.stringify({ ...input, expectedUpdatedAt: undefined, id, title, slug, routeId,
			layoutMode, blocks, seo, costInr, bodyMd });
		const write = await db.prepare(
			`INSERT INTO studio_entry_drafts(entry_id,user_id,slug,route_id,payload,base_updated_at,updated_at)
			 SELECT ?1,?2,?3,?4,?5,?6,?7 FROM studio_entries WHERE id=?1 AND updated_at=?6 AND status='published'
			 ON CONFLICT(user_id,entry_id) DO UPDATE SET slug=excluded.slug,route_id=excluded.route_id,
			    payload=excluded.payload,updated_at=excluded.updated_at
			 WHERE studio_entry_drafts.updated_at=?8`
		).bind(id,userId,slug,routeId,payload,existing.updated_at,now,version).run();
		if (!write.meta.changes) throw error(409, 'Post changed. Reload before saving.');
		const saved = await getEditorialLabEntry(db, userId, 'id', id);
		if (!saved) throw error(404, 'Lab post no longer exists.');
		return saved;
	}

	if (existing) {
		const write = await db
			.prepare(
				`UPDATE studio_entries
				    SET source_page_id = ?, source_row_id = ?, route_id = ?, slug = ?, category = ?, title = ?, summary = ?, problem = ?,
				        components_json = ?, cost_inr = ?, youtube_url = ?, repo_url = ?, cover_url = ?,
				        body_md = ?, results = ?, layout_mode = ?, blocks_json = ?, seo_json = ?,
				        status = ?, featured = ?, updated_at = ?, published_at = ?
				  WHERE id = ? AND updated_at = ?
				    AND coalesce((SELECT updated_at FROM studio_entry_drafts
				      WHERE user_id = ? AND entry_id = studio_entries.id),updated_at) = ?`
			)
			.bind(
				input.sourceRowId ? null : (input.sourcePageId ?? existing.source_page_id),
				input.sourceRowId ?? existing.source_row_id ?? null,
				routeId,
				slug,
				input.category,
				title,
				input.summary,
				input.problem,
				componentsJson,
				costInr,
				input.youtubeUrl,
				input.repoUrl,
				input.coverUrl,
				bodyMd,
				input.results,
				layoutMode,
				blocksJson,
				seoJson,
				input.status,
				input.featured ? 1 : 0,
				now,
				publishedAt,
				id, existing.updated_at, userId, version
			)
			.run();
		if (!write.meta.changes) throw error(409, 'Post changed. Reload before saving.');
	} else {
		await db
			.prepare(
				`INSERT INTO studio_entries (
					id, source_page_id, source_row_id, route_id, slug, category, title, summary, problem,
					components_json, cost_inr, youtube_url, repo_url, cover_url,
					body_md, results, layout_mode, blocks_json, seo_json,
					status, featured, created_at, updated_at, published_at
				) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
			)
			.bind(
				id,
				input.sourceRowId ? null : (input.sourcePageId ?? null),
				input.sourceRowId ?? null,
				routeId,
				slug,
				input.category,
				title,
				input.summary,
				input.problem,
				componentsJson,
				costInr,
				input.youtubeUrl,
				input.repoUrl,
				input.coverUrl,
				bodyMd,
				input.results,
				layoutMode,
				blocksJson,
				seoJson,
				input.status,
				input.featured ? 1 : 0,
				now,
				now,
				publishedAt
			)
			.run();
	}

	const saved = await db
		.prepare(
			`SELECT e.*, r.slug AS route_slug
			   FROM studio_entries e
			   LEFT JOIN site_routes r ON r.id = e.route_id
			  WHERE e.id = ?`
		)
		.bind(id)
		.first<LabEntryRow>();
	if (!saved) throw error(500, 'Failed to read saved Lab entry');

	// Publishing must not infer task status or dates from property labels.
	if (saved.status === 'published' && saved.source_row_id) {
		try {
			const linked = await db
				.prepare('SELECT id, page_id FROM db_rows WHERE id = ? AND user_id = ?')
				.bind(saved.source_row_id, userId)
				.first<{ id: string; page_id: string }>();
			if (linked) {
				const { createNotification } = await import('./notifications.js');
				await createNotification(userId, {
					pageId: linked.page_id,
					rowId: linked.id,
					sourceKey: `published:${saved.id}`,
					kind: 'published',
					title: `Published: ${saved.title}`,
					body: `Live at /${saved.route_slug ?? 'studio'}/${saved.slug}.`
				});
			}
		} catch (err) {
			console.error('[lab] publication notification failed:', err);
		}
	}

	return toLabEntryView(saved);
}

export async function setLabEntryStatus(
	db: D1Database, id: string, status: 'draft' | 'published', userId: string, expectedUpdatedAt?: number
): Promise<LabEntryView> {
	const row = await db.prepare(`${editorialQuery} WHERE e.id = ?2`).bind(userId, id).first<EditorialRow>();
	if (!row) throw error(404, 'Lab entry not found');
	const version = row.draft_time ?? row.updated_at;
	if (expectedUpdatedAt !== undefined && expectedUpdatedAt !== version)
		throw error(409, 'Post changed. Reload before publishing.');
	if (row.payload) {
		if (status !== 'published') throw error(409, 'Resolve the saved draft before unpublishing.');
		return publishLabEntry(db, userId, { ...JSON.parse(row.payload), id, status, expectedUpdatedAt: version }, true);
	}
	if (row.status === status) return editorialView(row);
	const now = Math.max(Date.now(), version + 1);
	const res = await db.prepare(
		`UPDATE studio_entries SET status = ?, updated_at = ?,
		    published_at = CASE WHEN ? = 'published' AND published_at IS NULL THEN ? ELSE published_at END
		  WHERE id = ? AND updated_at = ? AND NOT EXISTS
		    (SELECT 1 FROM studio_entry_drafts WHERE user_id = ? AND entry_id = studio_entries.id)`
	).bind(status, now, status, now, id, version, userId).run();
	if (!res.meta.changes) throw error(409, 'Post changed. Reload before publishing.');
	return toLabEntryView({ ...row, status, updated_at: now,
		published_at: status === 'published' ? row.published_at ?? now : row.published_at });
}

export async function deleteLabEntry(db: D1Database, id: string): Promise<void> {
	const res = await db.prepare(`DELETE FROM studio_entries WHERE id = ?`).bind(id).run();
	if ((res.meta?.changes ?? 0) === 0) throw error(404, 'Lab entry not found');
}

type LabRevisionRow = {
	entry_id: string;
	revision: number;
	route_id: string;
	route_slug?: string | null;
	slug: string;
	category: string;
	title: string;
	summary: string;
	problem: string;
	components_json: string;
	cost_inr: number;
	youtube_url: string;
	repo_url: string;
	cover_url: string;
	body_md: string;
	results: string;
	layout_mode: string | null;
	blocks_json: string | null;
	seo_json: string | null;
	featured: number;
};

function toRevisionSummary(row: LabRevisionRow, live: boolean): LabEntryRevision {
	const blocks = parseBlocks(row.blocks_json);
	return {
		revision: row.revision,
		live,
		title: row.title,
		slug: row.slug,
		routeId: row.route_id,
		routeSlug: row.route_slug ?? undefined,
		category: row.category,
		summary: row.summary,
		featured: Boolean(row.featured),
		layoutMode: parseLayoutMode(row.layout_mode),
		blockCount: blocks.length,
		bodyLength: row.body_md.length
	};
}

export async function listLabEntryRevisions(db: D1Database, entryId: string): Promise<LabEntryRevision[]> {
	const current = await db
		.prepare(
			`SELECT e.id AS entry_id, e.updated_at AS revision, e.route_id, r.slug AS route_slug,
			        e.slug, e.category, e.title, e.summary, e.problem, e.components_json, e.cost_inr,
			        e.youtube_url, e.repo_url, e.cover_url, e.body_md, e.results,
			        e.layout_mode, e.blocks_json, e.seo_json, e.featured, e.status
			   FROM studio_entries e
			   LEFT JOIN site_routes r ON r.id = e.route_id
			  WHERE e.id = ?`
		)
		.bind(entryId)
		.first<LabRevisionRow & { status: 'draft' | 'published' }>();
	if (!current) return [];

	const { results } = await db
		.prepare(
			`SELECT v.entry_id, v.revision, v.route_id, r.slug AS route_slug,
			        v.slug, v.category, v.title, v.summary, v.problem, v.components_json, v.cost_inr,
			        v.youtube_url, v.repo_url, v.cover_url, v.body_md, v.results,
			        v.layout_mode, v.blocks_json, v.seo_json, v.featured
			   FROM studio_entry_revisions v
			   LEFT JOIN site_routes r ON r.id = v.route_id
			  WHERE v.entry_id = ?
			  ORDER BY v.revision DESC
			  LIMIT 10`
		)
		.bind(entryId)
		.all<LabRevisionRow>();

	const revisions = results.map((row) => toRevisionSummary(row, false));
	if (current.status === 'published') {
		revisions.unshift(toRevisionSummary(current, true));
	}
	return revisions;
}

export async function restoreLabEntryRevision(
	db: D1Database,
	userId: string,
	entryId: string,
	revision: number,
	expectedUpdatedAt: number
): Promise<LabEntryView> {
	const current = await db
		.prepare(`SELECT * FROM studio_entries WHERE id = ?`)
		.bind(entryId)
		.first<LabEntryRow>();
	if (!current) throw error(404, 'Lab entry not found');

	const snapshot =
		current.status === 'published' && current.updated_at === revision
			? current
			: await db
					.prepare(`SELECT * FROM studio_entry_revisions WHERE entry_id = ? AND revision = ?`)
					.bind(entryId, revision)
					.first<LabRevisionRow>();
	if (!snapshot) throw error(404, 'Revision not found');

	const components = parseComponents(snapshot.components_json);
	const blocks = parseBlocks(snapshot.blocks_json);
	const seo = parseSeo(snapshot.seo_json);

	return publishLabEntry(
		db,
		userId,
		{
			id: entryId,
			expectedUpdatedAt,
			routeId: snapshot.route_id,
			slug: snapshot.slug,
			category: snapshot.category,
			title: snapshot.title,
			summary: snapshot.summary,
			problem: snapshot.problem,
			components,
			costInr: snapshot.cost_inr,
			youtubeUrl: snapshot.youtube_url,
			repoUrl: snapshot.repo_url,
			coverUrl: snapshot.cover_url,
			bodyMd: snapshot.body_md,
			results: snapshot.results,
			layoutMode: parseLayoutMode(snapshot.layout_mode),
			blocks,
			seo: { ...seo },
			featured: Boolean(snapshot.featured),
			status: 'draft'
		},
		true
	);
}

export async function discardLabEntryDraft(
	db: D1Database,
	userId: string,
	entryId: string,
	expectedUpdatedAt: number
): Promise<LabEntryView> {
	const res = await db
		.prepare(`DELETE FROM studio_entry_drafts WHERE user_id = ? AND entry_id = ? AND updated_at = ?`)
		.bind(userId, entryId, expectedUpdatedAt)
		.run();
	if ((res.meta?.changes ?? 0) === 0) {
		const exists = await db
			.prepare(`SELECT updated_at FROM studio_entry_drafts WHERE user_id = ? AND entry_id = ?`)
			.bind(userId, entryId)
			.first<{ updated_at: number }>();
		if (exists) throw error(409, 'Draft changed. Reload before discarding.');
		throw error(404, 'No pending draft found for this post.');
	}
	const live = await getEditorialLabEntry(db, userId, 'id', entryId);
	if (!live) throw error(404, 'Lab entry not found');
	return live;
}

function summarizeValue(val: unknown): string {
	if (val === undefined || val === null) return '';
	if (typeof val === 'boolean') return val ? 'Yes' : 'No';
	if (typeof val === 'number') return String(val);
	if (typeof val === 'string') return val;
	return JSON.stringify(val);
}

export async function compareLabEntryWithLive(
	db: D1Database,
	userId: string,
	entryId: string
): Promise<LabDraftDiff> {
	const row = await db
		.prepare(`${editorialQuery} WHERE e.id = ?2`)
		.bind(userId, entryId)
		.first<EditorialRow>();
	if (!row) throw error(404, 'Lab entry not found');
	if (!row.payload) {
		return { hasDraft: false, liveUpdatedAt: row.updated_at, draftUpdatedAt: null, changes: [] };
	}

	const live = toLabEntryView(row);
	const draft = editorialView(row);

	const fields: Array<{ field: keyof LabEntryView; label: string; format?: (v: LabEntryView) => string }> = [
		{ field: 'title', label: 'Title' },
		{ field: 'slug', label: 'Slug' },
		{ field: 'routeId', label: 'Route', format: (v) => v.routeSlug ? `/${v.routeSlug}` : v.routeId },
		{ field: 'category', label: 'Category' },
		{ field: 'summary', label: 'Summary' },
		{ field: 'problem', label: 'Problem' },
		{ field: 'results', label: 'Results' },
		{ field: 'bodyMd', label: 'Body', format: (v) => `${v.bodyMd.length} chars` },
		{ field: 'youtubeUrl', label: 'YouTube URL' },
		{ field: 'repoUrl', label: 'Repo URL' },
		{ field: 'coverUrl', label: 'Cover URL' },
		{ field: 'costInr', label: 'Cost (INR)' },
		{ field: 'components', label: 'Components', format: (v) => `${v.components.length} item(s)` },
		{ field: 'layoutMode', label: 'Layout mode' },
		{ field: 'blocks', label: 'Blocks', format: (v) => `${v.blocks?.length ?? 0} block(s)` },
		{ field: 'seo', label: 'SEO' },
		{ field: 'featured', label: 'Featured' }
	];

	const changes: LabFieldChange[] = [];
	for (const f of fields) {
		const liveRaw = summarizeValue(live[f.field]);
		const draftRaw = summarizeValue(draft[f.field]);
		if (liveRaw !== draftRaw) {
			changes.push({
				field: f.field,
				label: f.label,
				live: f.format ? f.format(live) : liveRaw,
				draft: f.format ? f.format(draft) : draftRaw
			});
		}
	}

	return {
		hasDraft: true,
		liveUpdatedAt: row.updated_at,
		draftUpdatedAt: row.draft_time,
		changes
	};
}

export async function listContactMessages(db: D1Database, limit = 50): Promise<ContactMessageView[]> {
	const { results } = await db
		.prepare(`SELECT id, name, email, topic, message, created_at FROM contact_messages ORDER BY created_at DESC LIMIT ?`)
		.bind(limit)
		.all<ContactRow>();
	return results.map((r) => ({
		id: r.id,
		name: r.name,
		email: r.email,
		topic: r.topic,
		message: r.message,
		createdAt: r.created_at
	}));
}

export async function deleteContactMessage(db: D1Database, id: string): Promise<void> {
	await db.prepare(`DELETE FROM contact_messages WHERE id = ?`).bind(id).run();
}
