import { describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
	env: { ALLOWED_EMAILS: 'owner@example.test' }
}));
import { sanitizeBlockUrl } from '#ui/blocks.js';
import { schemaIssues } from '#lib/schemas.js';
import { cloneDefaultSiteContent } from '../site-content.js';
import {
	deleteSitePage,
	getPublicSitePageBySlug,
	listSitePages,
	updateSitePage
} from './site-pages.js';
import {
	WEB_PROJECT_KEY,
	WEB_PROJECT_SYSTEM_KEY,
	buildDefaultAboutBlocks,
	buildDefaultHomeBlocks,
	buildWebProjectSchema,
	ensureWebProject
} from './web-project.js';

type PageStoreRow = {
	id: string;
	user_id: string;
	parent_id: string | null;
	kind: string;
	title: string;
	search_title: string;
	icon: string | null;
	content: string | null;
	schema: string | null;
	position: number;
	favorite: number;
	trashed_at: number | null;
	created_at: number;
	updated_at: number;
	project_key: string | null;
	is_system: number;
	system_key: string | null;
};

type SitePageStoreRow = {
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
	is_system: number;
	source_project_id: string | null;
};

type DbRowStoreRow = {
	id: string;
	user_id: string;
	page_id: string;
	props: string;
	content: string | null;
	position: number;
	created_at: number;
	updated_at: number;
	search_text: string;
};

type PageSettingStoreRow = {
	page_id: string;
	user_id: string;
	settings: string;
	updated_at: number;
};

type SiteSettingStoreRow = {
	user_id: string;
	site_content_json: string;
};

function createFakeWebD1() {
	const pages: PageStoreRow[] = [];
	const sitePages: SitePageStoreRow[] = [];
	const dbRows: DbRowStoreRow[] = [];
	const pageSettings: PageSettingStoreRow[] = [];
	const siteSettings: SiteSettingStoreRow[] = [];

	function prepare(sql: string) {
		let params: unknown[] = [];
		const q = sql.replace(/\s+/g, ' ').trim();
		const stmt = {
			bind(...values: unknown[]) {
				params = values;
				return stmt;
			},
			async first<T>() {
				if (q.startsWith('SELECT id FROM pages WHERE user_id = ?1 AND system_key = ?2')) {
					const found = pages.find((p) => p.user_id === params[0] && p.system_key === params[1]);
					return (found ? { id: found.id } : null) as T | null;
				}
				if (q.startsWith('SELECT site_content_json FROM site_settings WHERE user_id = ?1')) {
					const found = siteSettings.find((s) => s.user_id === params[0]);
					return (found ? { site_content_json: found.site_content_json } : null) as T | null;
				}
				if (q.startsWith('SELECT id, is_system, source_project_id FROM site_pages WHERE user_id = ?1 AND slug = ?2')) {
					const found = sitePages.find((p) => p.user_id === params[0] && p.slug === params[1]);
					return (
						found
							? {
									id: found.id,
									is_system: found.is_system,
									source_project_id: found.source_project_id
								}
							: null
					) as T | null;
				}
				if (q.startsWith('SELECT id, is_system, source_project_id FROM site_pages WHERE id = ?1 AND user_id = ?2')) {
					const found = sitePages.find((p) => p.id === params[0] && p.user_id === params[1]);
					return (
						found
							? {
									id: found.id,
									is_system: found.is_system,
									source_project_id: found.source_project_id
								}
							: null
					) as T | null;
				}
				if (q.includes('FROM site_page_edits WHERE id = ?1 AND user_id = ?2')) {
					const found = sitePages.find((p) => p.id === params[0] && p.user_id === params[1]);
					return (found ? { ...found } : null) as T | null;
				}
				if (q.includes("FROM site_pages WHERE status = 'published' AND slug = ?1")) {
					const found = sitePages.find((p) => p.status === 'published' && p.slug === params[0]);
					return (found ? { ...found } : null) as T | null;
				}
				return null;
			},
			async all<T>() {
				if (q.includes('FROM site_pages WHERE user_id = ?1') || q.includes('FROM site_page_edits WHERE user_id = ?1')) {
					const rows = sitePages
						.filter((p) => p.user_id === params[0])
						.sort((a, b) => a.sort_order - b.sort_order || b.updated_at - a.updated_at);
					return { results: rows.map((r) => ({ ...r })) as T[], success: true, meta: { changes: 0 } };
				}
				if (q.startsWith('SELECT id FROM db_rows WHERE user_id = ?1 AND page_id = ?2')) {
					const rows = dbRows.filter((r) => r.user_id === params[0] && r.page_id === params[1]);
					return { results: rows.map((r) => ({ id: r.id })) as T[], success: true, meta: { changes: 0 } };
				}
				return { results: [] as T[], success: true, meta: { changes: 0 } };
			},
			async run() {
				if (q.startsWith('INSERT INTO pages')) {
					const [id, user_id, schema, now, project_key, system_key] = params;
					if (pages.some((p) => p.user_id === user_id && p.system_key === system_key)) {
						throw new Error('UNIQUE constraint failed: pages.user_id, pages.system_key');
					}
					pages.push({
						id: String(id),
						user_id: String(user_id),
						parent_id: null,
						kind: 'project',
						title: 'Website',
						search_title: 'website',
						icon: 'globe',
						content: null,
						schema: String(schema),
						position: -1,
						favorite: 0,
						trashed_at: null,
						created_at: Number(now),
						updated_at: Number(now),
						project_key: String(project_key),
						is_system: 1,
						system_key: String(system_key)
					});
					return { success: true, meta: { changes: 1 } };
				}
				if (q.startsWith('INSERT INTO page_settings')) {
					const [page_id, user_id, settings, updated_at] = params;
					if (!pageSettings.some((s) => s.page_id === page_id)) {
						pageSettings.push({
							page_id: String(page_id),
							user_id: String(user_id),
							settings: String(settings),
							updated_at: Number(updated_at)
						});
					}
					return { success: true, meta: { changes: 1 } };
				}
				if (q.startsWith('INSERT INTO site_pages')) {
					const [
						id,
						user_id,
						slug,
						title,
						description,
						show_in_nav,
						sort_order,
						seo_json,
						blocks_json,
						now,
						source_project_id
					] = params;
					if (sitePages.some((p) => p.user_id === user_id && p.slug === slug)) {
						throw new Error('UNIQUE constraint failed: site_pages.user_id, site_pages.slug');
					}
					sitePages.push({
						id: String(id),
						user_id: String(user_id),
						slug: String(slug),
						title: String(title),
						description: String(description),
						status: 'published',
						show_in_nav: Number(show_in_nav),
						sort_order: Number(sort_order),
						seo_json: String(seo_json),
						blocks_json: String(blocks_json),
						created_at: Number(now),
						updated_at: Number(now),
						published_at: Number(now),
						is_system: 1,
						source_project_id: source_project_id ? String(source_project_id) : null
					});
					return { success: true, meta: { changes: 1 } };
				}
				if (q.startsWith('UPDATE site_pages SET is_system = 1, source_project_id = ?1 WHERE id = ?2 AND user_id = ?3')) {
					const [source_project_id, id, user_id] = params;
					const row = sitePages.find((p) => p.id === id && p.user_id === user_id);
					if (!row) return { success: true, meta: { changes: 0 } };
					row.is_system = 1;
					row.source_project_id = String(source_project_id);
					return { success: true, meta: { changes: 1 } };
				}
				if (q.startsWith('UPDATE site_pages SET source_project_id = ?1 WHERE user_id = ?2 AND source_project_id IS NULL')) {
					const [source_project_id, user_id] = params;
					let changes = 0;
					for (const row of sitePages) {
						if (row.user_id === user_id && row.source_project_id === null) {
							row.source_project_id = String(source_project_id);
							changes++;
						}
					}
					return { success: true, meta: { changes } };
				}
				if (q.startsWith('UPDATE site_pages SET slug = ?1')) {
					const [
						slug,
						title,
						description,
						status,
						show_in_nav,
						sort_order,
						seo_json,
						blocks_json,
						updated_at,
						published_at,
						id,
						user_id
					] = params;
					const row = sitePages.find((p) => p.id === id && p.user_id === user_id);
					if (!row) return { success: true, meta: { changes: 0 } };
					row.slug = String(slug);
					row.title = String(title);
					row.description = String(description);
					row.status = String(status);
					row.show_in_nav = Number(show_in_nav);
					row.sort_order = Number(sort_order);
					row.seo_json = String(seo_json);
					row.blocks_json = String(blocks_json);
					row.updated_at = Number(updated_at);
					row.published_at = published_at === null ? null : Number(published_at);
					return { success: true, meta: { changes: 1 } };
				}
				if (q.startsWith('DELETE FROM site_pages WHERE id = ?1 AND user_id = ?2 AND is_system = 0')) {
					const [id, user_id] = params;
					const idx = sitePages.findIndex(
						(p) => p.id === id && p.user_id === user_id && p.is_system === 0
					);
					if (idx === -1) return { success: true, meta: { changes: 0 } };
					sitePages.splice(idx, 1);
					return { success: true, meta: { changes: 1 } };
				}
				if (q.startsWith('DELETE FROM db_rows WHERE id = ?1 AND user_id = ?2 AND page_id = ?3')) {
					const [id, user_id, page_id] = params;
					const idx = dbRows.findIndex(
						(r) => r.id === id && r.user_id === user_id && r.page_id === page_id
					);
					if (idx === -1) return { success: true, meta: { changes: 0 } };
					dbRows.splice(idx, 1);
					return { success: true, meta: { changes: 1 } };
				}
				if (q.startsWith('INSERT INTO db_rows')) {
					const [id, user_id, page_id, props, position, now, search_text] = params;
					const existing = dbRows.find((r) => r.id === id);
					if (existing) {
						if (existing.user_id === user_id && existing.page_id === page_id) {
							existing.props = String(props);
							existing.position = Number(position);
							existing.updated_at = Number(now);
							existing.search_text = String(search_text);
						}
					} else {
						dbRows.push({
							id: String(id),
							user_id: String(user_id),
							page_id: String(page_id),
							props: String(props),
							content: null,
							position: Number(position),
							created_at: Number(now),
							updated_at: Number(now),
							search_text: String(search_text)
						});
					}
					return { success: true, meta: { changes: 1 } };
				}
				return { success: true, meta: { changes: 0 } };
			}
		};
		return stmt;
	}

	return {
		db: { prepare } as unknown as D1Database,
		pages,
		sitePages,
		dbRows,
		pageSettings,
		siteSettings
	};
}

describe('Website system project', () => {
	it('builds a valid database schema with zero issues', () => {
		const schema = buildWebProjectSchema();
		expect(schemaIssues(schema)).toEqual([]);
	});

	it('creates the protected Website project and seeds home & about from SiteContent', async () => {
		const store = createFakeWebD1();
		const content = cloneDefaultSiteContent();
		content.brand.name = 'Acme Studio';
		content.home.headline = 'Ship faster at the edge';
		content.about.headline = 'About Acme';
		content.about.paragraphs = ['First paragraph.', 'Second paragraph.'];
		content.about.highlights = [{ title: 'Speed', detail: 'Sub-50ms edge responses.' }];
		content.social.email = 'hello@acme.example';
		store.siteSettings.push({
			user_id: 'user-a',
			site_content_json: JSON.stringify(content)
		});

		const res = await ensureWebProject('user-a', store.db);
		expect(res.created).toBe(true);
		expect(res.seededPages).toEqual(['home', 'about', '_videos']);

		const project = store.pages.find((p) => p.id === res.projectId);
		expect(project).toBeDefined();
		expect(project?.title).toBe('Website');
		expect(project?.icon).toBe('globe');
		expect(project?.project_key).toBe(WEB_PROJECT_KEY);
		expect(project?.system_key).toBe(WEB_PROJECT_SYSTEM_KEY);
		expect(project?.is_system).toBe(1);

		const lockRow = store.pageSettings.find((s) => s.page_id === res.projectId);
		expect(lockRow ? JSON.parse(lockRow.settings) : null).toEqual({ locked: true });

		const pages = await listSitePages('user-a', store.db);
		expect(pages.map((p) => p.slug)).toEqual(['home', 'about', '_videos']);
		expect(pages.every((p) => p.isSystem && p.sourceProjectId === res.projectId)).toBe(true);

		const homeRow = store.sitePages.find((p) => p.user_id === 'user-a' && p.slug === 'home');
		expect(homeRow?.blocks_json).toContain('Ship faster at the edge');

		const aboutRow = store.sitePages.find((p) => p.user_id === 'user-a' && p.slug === 'about');
		expect(aboutRow?.blocks_json).toContain('About Acme');
		expect(aboutRow?.blocks_json).toContain('mailto:hello@acme.example');

		expect(store.dbRows.filter((r) => r.page_id === res.projectId)).toHaveLength(3);
	});

	it('is idempotent and preserves customized blocks on subsequent runs', async () => {
		const store = createFakeWebD1();
		const first = await ensureWebProject('user-a', store.db);
		expect(first.created).toBe(true);
		expect(first.seededPages).toEqual(['home', 'about', '_videos']);

		const home = store.sitePages.find((p) => p.user_id === 'user-a' && p.slug === 'home')!;
		const updated = await updateSitePage(
			'user-a',
			home.id,
			{
				blocks: [
					{
						id: 'custom_hero',
						type: 'hero',
						hidden: false,
						spacing: 'md',
						variant: 'centered',
						eyebrow: 'Custom',
						headline: 'Custom Home Headline',
						subtitle: '',
						primaryLabel: '',
						primaryHref: '',
						secondaryLabel: '',
						secondaryHref: '',
						imageUrl: '',
						imageAlt: ''
					}
				]
			},
			store.db
		);
		expect(updated.ok).toBe(true);

		const second = await ensureWebProject('user-a', store.db);
		expect(second.created).toBe(false);
		expect(second.projectId).toBe(first.projectId);
		expect(second.seededPages).toEqual([]);
		expect(store.pages).toHaveLength(1);
		expect(store.sitePages).toHaveLength(3);

		const homeAfter = store.sitePages.find((p) => p.id === home.id)!;
		expect(homeAfter.blocks_json).toContain('Custom Home Headline');
	});

	it('sanitizes all URLs produced by buildDefaultHomeBlocks and buildDefaultAboutBlocks', () => {
		const content = cloneDefaultSiteContent();
		content.brand.ogImageUrl = 'javascript:alert(1)';
		content.home.primaryCtaHref = 'javascript:alert(2)';
		content.home.secondaryCtaHref = '//evil.example.com';
		content.home.startHereHref = 'data:text/html,<script>';
		content.social.email = 'not-an-email';
		content.social.website = 'vbscript:msgbox(1)';

		const homeBlocks = buildDefaultHomeBlocks(content);
		const aboutBlocks = buildDefaultAboutBlocks(content);
		expect(homeBlocks.length).toBeGreaterThanOrEqual(4);
		expect(aboutBlocks.length).toBeGreaterThanOrEqual(3);

		for (const block of [...homeBlocks, ...aboutBlocks]) {
			if (block.type === 'hero') {
				expect(block.primaryHref).toBe(sanitizeBlockUrl(block.primaryHref, { allowMailto: true }));
				expect(block.secondaryHref).toBe(sanitizeBlockUrl(block.secondaryHref, { allowMailto: true }));
				expect(block.imageUrl).toBe(sanitizeBlockUrl(block.imageUrl));
			}
			if (block.type === 'cta') {
				expect(block.primaryHref).toBe(sanitizeBlockUrl(block.primaryHref, { allowMailto: true }));
				expect(block.secondaryHref).toBe(sanitizeBlockUrl(block.secondaryHref, { allowMailto: true }));
			}
		}
	});

	it('isolates Website projects and system pages per user', async () => {
		const store = createFakeWebD1();
		const resA = await ensureWebProject('user-a', store.db);
		const resB = await ensureWebProject('user-b', store.db);

		expect(resA.projectId).not.toBe(resB.projectId);
		expect(store.pages).toHaveLength(2);
		expect(store.sitePages).toHaveLength(6);

		const pagesA = await listSitePages('user-a', store.db);
		const pagesB = await listSitePages('user-b', store.db);
		expect(pagesA.every((p) => p.sourceProjectId === resA.projectId)).toBe(true);
		expect(pagesB.every((p) => p.sourceProjectId === resB.projectId)).toBe(true);
	});

	it('protects system site pages from deletion and slug changes while allowing public reads', async () => {
		const store = createFakeWebD1();
		await ensureWebProject('user-a', store.db);
		const home = store.sitePages.find((p) => p.user_id === 'user-a' && p.slug === 'home')!;
		const about = store.sitePages.find((p) => p.user_id === 'user-a' && p.slug === 'about')!;

		const delHome = await deleteSitePage('user-a', home.id, store.db);
		expect(delHome.ok).toBe(false);
		if (!delHome.ok) expect(delHome.status).toBe(403);

		const delAbout = await deleteSitePage('user-a', about.id, store.db);
		expect(delAbout.ok).toBe(false);
		if (!delAbout.ok) expect(delAbout.status).toBe(403);

		const renameSlug = await updateSitePage('user-a', home.id, { slug: 'welcome' }, store.db);
		expect(renameSlug.ok).toBe(false);
		if (!renameSlug.ok) expect(renameSlug.status).toBe(400);

		const pubHome = await getPublicSitePageBySlug(store.db, 'home');
		expect(pubHome?.slug).toBe('home');
		expect(pubHome?.isSystem).toBe(true);
	});
});
