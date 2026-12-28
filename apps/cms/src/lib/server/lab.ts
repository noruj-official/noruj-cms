import { error } from '@sveltejs/kit';
import { docToMarkdown } from '#lib/markdown.js';
import { sanitizePageBlocks, sanitizePageSeo, type PageBlock, type SitePageSeo } from '#ui/blocks.js';
import {
	resolveLabCostInr,
	slugifyLabTitle,
	type CategoryInput,
	type ContactMessageView,
	type LabCategory,
	type LabComponentItem,
	type LabEntryView,
	type LabPublishInput,
	type SiteRouteInput,
	type SiteRouteKind,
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
		routeId: row.route_id ?? 'lab',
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

function toSiteRouteView(row: SiteRouteRow): SiteRouteView {
	return {
		id: row.id,
		slug: row.slug,
		label: row.label,
		description: row.description,
		kind: row.kind,
		icon: row.icon,
		sortOrder: row.sort_order,
		visibleInNav: Boolean(row.visible_in_nav),
		postCount: row.post_count ?? 0
	};
}

function toLabEntrySummaryView(row: LabEntrySummaryRow): LabEntryView {
	return {
		id: row.id,
		sourcePageId: row.source_page_id,
		sourceRowId: row.source_row_id ?? null,
		routeId: row.route_id ?? 'lab',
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
	const { results } = await db
		.prepare(
			`SELECT r.id, r.slug, r.label, r.description, r.kind, r.icon, r.sort_order, r.visible_in_nav,
			        (SELECT COUNT(*) FROM lab_entries e WHERE ${countWhere}) AS post_count
			   FROM site_routes r
			  ORDER BY r.sort_order ASC, r.label ASC`
		)
		.all<SiteRouteRow>();
	return results.map(toSiteRouteView);
}

export async function upsertSiteRoute(db: D1Database, input: SiteRouteInput): Promise<SiteRouteView> {
	const now = Date.now();
	const id = input.id?.trim() || crypto.randomUUID();
	const slugConflict = await db
		.prepare(`SELECT id FROM site_routes WHERE slug = ? AND id != ?`)
		.bind(input.slug, id)
		.first<{ id: string }>();
	if (slugConflict) {
		throw error(409, `Route slug "/${input.slug}" is already in use.`);
	}

	const existing = await db
		.prepare(`SELECT id FROM site_routes WHERE id = ?`)
		.bind(id)
		.first<{ id: string }>();

	if (existing) {
		await db
			.prepare(
				`UPDATE site_routes
				    SET slug = ?, label = ?, description = ?, kind = ?, icon = ?, sort_order = ?, visible_in_nav = ?, updated_at = ?
				  WHERE id = ?`
			)
			.bind(
				input.slug,
				input.label,
				input.description,
				input.kind,
				input.icon,
				input.sortOrder,
				input.visibleInNav ? 1 : 0,
				now,
				id
			)
			.run();
	} else {
		await db
			.prepare(
				`INSERT INTO site_routes (id, slug, label, description, kind, icon, sort_order, visible_in_nav, created_at, updated_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
			)
			.bind(
				id,
				input.slug,
				input.label,
				input.description,
				input.kind,
				input.icon,
				input.sortOrder,
				input.visibleInNav ? 1 : 0,
				now,
				now
			)
			.run();
	}

	const saved = await db
		.prepare(
			`SELECT r.id, r.slug, r.label, r.description, r.kind, r.icon, r.sort_order, r.visible_in_nav,
			        (SELECT COUNT(*) FROM lab_entries e WHERE e.route_id = r.id) AS post_count
			   FROM site_routes r
			  WHERE r.id = ?`
		)
		.bind(id)
		.first<SiteRouteRow>();
	if (!saved) throw error(500, 'Failed to read saved route');
	return toSiteRouteView(saved);
}

export async function deleteSiteRoute(db: D1Database, id: string): Promise<void> {
	if (id === 'lab' || id === 'videos' || id === 'about') {
		throw error(400, 'Built-in routes can be renamed or hidden from navigation, but not deleted.');
	}
	const countRow = await db
		.prepare(`SELECT COUNT(*) AS n FROM lab_entries WHERE route_id = ?`)
		.bind(id)
		.first<{ n: number }>();
	if ((countRow?.n ?? 0) > 0) {
		throw error(409, `Cannot delete this route because ${countRow?.n} published item(s) still use it.`);
	}
	await db.prepare(`DELETE FROM site_routes WHERE id = ?`).bind(id).run();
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
			        (SELECT COUNT(*) FROM lab_entries e WHERE ${countWhere}) AS post_count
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
		.prepare(`SELECT COUNT(*) AS n FROM lab_entries WHERE category = ?`)
		.bind(id)
		.first<{ n: number }>();
	if ((countRow?.n ?? 0) > 0) {
		throw error(409, `Cannot delete category "${id}" because ${countRow?.n} post(s) still use it.`);
	}
	await db.prepare(`DELETE FROM categories WHERE id = ?`).bind(id).run();
}

export async function listLabEntries(db: D1Database): Promise<LabEntryView[]> {
	const { results } = await db
		.prepare(
			`SELECT e.*, r.slug AS route_slug
			   FROM lab_entries e
			   LEFT JOIN site_routes r ON r.id = e.route_id
			  ORDER BY e.updated_at DESC`
		)
		.all<LabEntryRow>();
	return results.map(toLabEntryView);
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
			   FROM lab_entries e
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
			   FROM lab_entries e
			   LEFT JOIN site_routes r ON r.id = e.route_id
			  WHERE e.status = 'published'
			  ORDER BY e.updated_at DESC`
		)
		.all<LabSitemapRow>();
	return results.map((row) => ({
		slug: row.slug,
		routeId: row.route_id ?? 'lab',
		routeSlug: row.route_slug || row.route_id || 'lab',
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
			   FROM lab_entries e
			   LEFT JOIN site_routes r ON r.id = e.route_id
			  WHERE e.slug = ? AND e.status = 'published'`
		)
		.bind(slug)
		.first<LabEntryRow>();
	return row ? toLabEntryView(row) : null;
}

export async function getLabEntryBySourcePage(
	db: D1Database,
	sourcePageId: string
): Promise<LabEntryView | null> {
	const row = await db
		.prepare(
			`SELECT e.*, r.slug AS route_slug
			   FROM lab_entries e
			   LEFT JOIN site_routes r ON r.id = e.route_id
			  WHERE e.source_page_id = ?`
		)
		.bind(sourcePageId)
		.first<LabEntryRow>();
	return row ? toLabEntryView(row) : null;
}

export async function getLabEntryBySourceRow(
	db: D1Database,
	sourceRowId: string
): Promise<LabEntryView | null> {
	const row = await db
		.prepare(
			`SELECT e.*, r.slug AS route_slug
			   FROM lab_entries e
			   LEFT JOIN site_routes r ON r.id = e.route_id
			  WHERE e.source_row_id = ?`
		)
		.bind(sourceRowId)
		.first<LabEntryRow>();
	return row ? toLabEntryView(row) : null;
}

export async function publishLabEntry(
	db: D1Database,
	userId: string,
	input: LabPublishInput
): Promise<LabEntryView> {
	const now = Date.now();
	let bodyMd = input.bodyMd;
	let title = input.title;
	let existing: LabEntryRow | null = null;

	if (input.sourceRowId) {
		const dbRow = await db
			.prepare(`SELECT id, page_id, props, content FROM db_rows WHERE id = ? AND user_id = ?`)
			.bind(input.sourceRowId, userId)
			.first<{ id: string; page_id: string; props: string; content: string | null }>();
		if (!dbRow) throw error(404, 'Database row not found');
		if (!bodyMd && dbRow.content) {
			try {
				bodyMd = docToMarkdown(JSON.parse(dbRow.content));
			} catch {
				bodyMd = '';
			}
		}
		existing = await db
			.prepare(`SELECT * FROM lab_entries WHERE source_row_id = ?`)
			.bind(input.sourceRowId)
			.first<LabEntryRow>();
	} else if (input.sourcePageId) {
		const page = await db
			.prepare(`SELECT id, title, content, trashed_at FROM pages WHERE id = ? AND user_id = ?`)
			.bind(input.sourcePageId, userId)
			.first<{ id: string; title: string; content: string | null; trashed_at: number | null }>();
		if (!page) throw error(404, 'Source page not found');
		if (page.trashed_at !== null) throw error(409, 'Restore this page from trash before publishing.');
		if (!bodyMd && page.content) {
			try {
				bodyMd = docToMarkdown(JSON.parse(page.content));
			} catch {
				bodyMd = '';
			}
		}
		if (!title && page.title) title = page.title;
		existing = await db
			.prepare(`SELECT * FROM lab_entries WHERE source_page_id = ?`)
			.bind(input.sourcePageId)
			.first<LabEntryRow>();
	}

	if (!existing && input.id) {
		existing = await db
			.prepare(`SELECT * FROM lab_entries WHERE id = ?`)
			.bind(input.id)
			.first<LabEntryRow>();
	}

	const routeId = input.routeId || existing?.route_id || 'lab';
	const slug = input.slug || existing?.slug || slugifyLabTitle(title);
	if (!slug || slug.length < 2) {
		throw error(400, 'Please provide a valid URL slug.');
	}

	const slugConflict = await db
		.prepare(`SELECT id FROM lab_entries WHERE slug = ? AND id != ?`)
		.bind(slug, existing?.id ?? '')
		.first<{ id: string }>();
	if (slugConflict) {
		throw error(409, `Slug "${slug}" is already used by another Lab post.`);
	}

	const id = existing?.id ?? crypto.randomUUID();
	const costInr = resolveLabCostInr(input.costInr, input.components);
	const componentsJson = JSON.stringify(input.components);
	const publishedAt =
		input.status === 'published' ? (existing?.published_at ?? now) : (existing?.published_at ?? null);
	const layoutMode = parseLayoutMode(input.layoutMode ?? existing?.layout_mode);
	const blocks = input.blocks !== undefined ? sanitizePageBlocks(input.blocks) : parseBlocks(existing?.blocks_json);
	const seo = input.seo !== undefined ? sanitizePageSeo(input.seo) : parseSeo(existing?.seo_json);
	const blocksJson = JSON.stringify(blocks);
	const seoJson = JSON.stringify(seo);

	if (existing) {
		await db
			.prepare(
				`UPDATE lab_entries
				    SET source_page_id = ?, source_row_id = ?, route_id = ?, slug = ?, category = ?, title = ?, summary = ?, problem = ?,
				        components_json = ?, cost_inr = ?, youtube_url = ?, repo_url = ?, cover_url = ?,
				        body_md = ?, results = ?, layout_mode = ?, blocks_json = ?, seo_json = ?,
				        status = ?, featured = ?, updated_at = ?, published_at = ?
				  WHERE id = ?`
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
				id
			)
			.run();
	} else {
		await db
			.prepare(
				`INSERT INTO lab_entries (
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
			   FROM lab_entries e
			   LEFT JOIN site_routes r ON r.id = e.route_id
			  WHERE e.id = ?`
		)
		.bind(id)
		.first<LabEntryRow>();
	if (!saved) throw error(500, 'Failed to read saved Lab entry');

	// Auto-sync published posts back to the linked project task & calendar!
	if (saved.status === 'published' && saved.source_row_id) {
		try {
			const linked = await db
				.prepare(
					`SELECT r.id, r.page_id, r.props, p.schema
					   FROM db_rows r
					   JOIN pages p ON p.id = r.page_id AND p.user_id = r.user_id
					  WHERE r.id = ? AND r.user_id = ?
					  LIMIT 1`
				)
				.bind(saved.source_row_id, userId)
				.first<{ id: string; page_id: string; props: string; schema: string | null }>();
			if (linked) {
				const props = JSON.parse(linked.props || '{}') as Record<string, unknown>;
				const schema = JSON.parse(linked.schema || '{}') as {
					properties?: { id: string; name?: string; type: string; options?: { id: string; name: string }[] }[];
				};
				let changed = false;
				const today = new Date().toISOString().slice(0, 10);
				for (const prop of schema.properties ?? []) {
					if (prop.type === 'select' && /status/i.test(prop.name ?? '') && Array.isArray(prop.options)) {
						const doneOpt = prop.options.find((o) => /done|complete|publish/i.test(o.name));
						if (doneOpt && props[prop.id] !== doneOpt.id) {
							props[prop.id] = doneOpt.id;
							changed = true;
						}
					} else if (prop.type === 'date' && !props[prop.id]) {
						props[prop.id] = today;
						changed = true;
					}
				}
				if (changed) {
					await db
						.prepare(`UPDATE db_rows SET props = ?, updated_at = ? WHERE id = ? AND user_id = ?`)
						.bind(JSON.stringify(props), now, linked.id, userId)
						.run();
				}
				const { createNotification } = await import('./notifications.js');
				await createNotification(userId, {
					pageId: linked.page_id,
					rowId: linked.id,
					sourceKey: `published:${saved.id}`,
					kind: 'published',
					title: `Published: ${saved.title}`,
					body: `Live at /${saved.route_slug ?? 'lab'}/${saved.slug}. Task status & calendar updated automatically.`
				});
			}
		} catch (err) {
			console.error('[lab] auto-sync task on publish failed:', err);
		}
	}

	return toLabEntryView(saved);
}

export async function setLabEntryStatus(
	db: D1Database,
	id: string,
	status: 'draft' | 'published'
): Promise<void> {
	const now = Date.now();
	const res = await db
		.prepare(
			`UPDATE lab_entries
			    SET status = ?,
			        updated_at = ?,
			        published_at = CASE WHEN ? = 'published' AND published_at IS NULL THEN ? ELSE published_at END
			  WHERE id = ?`
		)
		.bind(status, now, status, now, id)
		.run();
	if ((res.meta?.changes ?? 0) === 0) throw error(404, 'Lab entry not found');
}

export async function deleteLabEntry(db: D1Database, id: string): Promise<void> {
	const res = await db.prepare(`DELETE FROM lab_entries WHERE id = ?`).bind(id).run();
	if ((res.meta?.changes ?? 0) === 0) throw error(404, 'Lab entry not found');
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
