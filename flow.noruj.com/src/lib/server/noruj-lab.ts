import { error } from '@sveltejs/kit';
import { docToMarkdown } from '#lib/markdown.js';
import {
	resolveLabCostInr,
	slugifyLabTitle,
	type CategoryInput,
	type ContactMessageView,
	type LabCategory,
	type LabComponentItem,
	type LabEntryView,
	type LabPublishInput
} from '#lib/noruj-lab.js';

type LabEntryRow = {
	id: string;
	source_page_id: string | null;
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
	status: 'draft' | 'published';
	featured: number;
	created_at: number;
	updated_at: number;
	published_at: number | null;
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

function toLabEntryView(row: LabEntryRow): LabEntryView {
	return {
		id: row.id,
		sourcePageId: row.source_page_id,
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
		status: row.status,
		featured: Boolean(row.featured),
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		publishedAt: row.published_at
	};
}

export async function listLabCategories(db: D1Database): Promise<LabCategory[]> {
	const { results } = await db
		.prepare(
			`SELECT c.id, c.label, c.short, c.icon, c.sort_order,
			        (SELECT COUNT(*) FROM lab_entries e WHERE e.category = c.id) AS post_count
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
		.prepare(`SELECT * FROM lab_entries ORDER BY updated_at DESC`)
		.all<LabEntryRow>();
	return results.map(toLabEntryView);
}

export async function listPublishedLabEntries(
	db: D1Database,
	opts: { category?: string; limit?: number } = {}
): Promise<LabEntryView[]> {
	const limit = Math.min(Math.max(opts.limit ?? 100, 1), 200);
	if (opts.category) {
		const { results } = await db
			.prepare(
				`SELECT * FROM lab_entries
				  WHERE status = 'published' AND category = ?
				  ORDER BY featured DESC, published_at DESC
				  LIMIT ?`
			)
			.bind(opts.category, limit)
			.all<LabEntryRow>();
		return results.map(toLabEntryView);
	}
	const { results } = await db
		.prepare(
			`SELECT * FROM lab_entries
			  WHERE status = 'published'
			  ORDER BY featured DESC, published_at DESC
			  LIMIT ?`
		)
		.bind(limit)
		.all<LabEntryRow>();
	return results.map(toLabEntryView);
}

export async function getPublishedLabEntryBySlug(
	db: D1Database,
	slug: string
): Promise<LabEntryView | null> {
	const row = await db
		.prepare(`SELECT * FROM lab_entries WHERE slug = ? AND status = 'published'`)
		.bind(slug)
		.first<LabEntryRow>();
	return row ? toLabEntryView(row) : null;
}

export async function getLabEntryBySourcePage(
	db: D1Database,
	sourcePageId: string
): Promise<LabEntryView | null> {
	const row = await db
		.prepare(`SELECT * FROM lab_entries WHERE source_page_id = ?`)
		.bind(sourcePageId)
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

	if (input.sourcePageId) {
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

	if (existing) {
		await db
			.prepare(
				`UPDATE lab_entries
				    SET source_page_id = ?, slug = ?, category = ?, title = ?, summary = ?, problem = ?,
				        components_json = ?, cost_inr = ?, youtube_url = ?, repo_url = ?, cover_url = ?,
				        body_md = ?, results = ?, status = ?, featured = ?, updated_at = ?, published_at = ?
				  WHERE id = ?`
			)
			.bind(
				input.sourcePageId ?? existing.source_page_id,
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
					id, source_page_id, slug, category, title, summary, problem,
					components_json, cost_inr, youtube_url, repo_url, cover_url,
					body_md, results, status, featured, created_at, updated_at, published_at
				) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
			)
			.bind(
				id,
				input.sourcePageId ?? null,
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
				input.status,
				input.featured ? 1 : 0,
				now,
				now,
				publishedAt
			)
			.run();
	}

	const saved = await db
		.prepare(`SELECT * FROM lab_entries WHERE id = ?`)
		.bind(id)
		.first<LabEntryRow>();
	if (!saved) throw error(500, 'Failed to read saved Lab entry');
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
