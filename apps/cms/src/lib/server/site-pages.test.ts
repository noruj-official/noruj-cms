import { describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
	env: { ALLOWED_EMAILS: 'owner@example.test' }
}));
import {
	BLOCK_PRESETS,
	buildFaqJsonLd,
	createDefaultBlock,
	extractYouTubeId,
	sanitizeAnchorId,
	sanitizeBlockUrl,
	sanitizePageBlocks,
	type FaqBlock
} from '#ui/blocks.js';
import {
	createSitePage,
	deleteSitePage,
	getPublicSitePageBySlug,
	getPublicSitePageSummaries,
	getPublicSitemapPages,
	getSitePageById,
	listSitePages,
	updateSitePage
} from './site-pages.js';

type StoredRow = {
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
};

/** Minimal in-memory D1 mock supporting every query in site-pages.ts. */
function createFakeD1(): D1Database {
	const rows: StoredRow[] = [];

	function prepare(sql: string) {
		let params: unknown[] = [];
		const statement = {
			bind(...values: unknown[]) {
				params = values;
				return statement;
			},
			async first<T>() {
				const q = sql.replace(/\s+/g, ' ').trim();
				if (q.startsWith('SELECT id FROM "user" WHERE email = ?1') && params[0] === 'owner@example.test') {
					return { id: 'owner' } as T;
				}
				if (q.startsWith('SELECT id FROM site_pages WHERE user_id = ?1 AND slug = ?2 AND id != ?3')) {
					const found = rows.find(
						(r) => r.user_id === params[0] && r.slug === params[1] && r.id !== params[2]
					);
					return (found ? { id: found.id } : null) as T | null;
				}
				if (q.startsWith('SELECT id FROM site_pages WHERE user_id = ?1 AND slug = ?2')) {
					const found = rows.find((r) => r.user_id === params[0] && r.slug === params[1]);
					return (found ? { id: found.id } : null) as T | null;
				}
				if (q.startsWith('SELECT id, is_system, source_project_id FROM site_pages WHERE id = ?1 AND user_id = ?2')) {
					const found = rows.find((r) => r.id === params[0] && r.user_id === params[1]);
					return (
						found
							? { id: found.id, is_system: 0, source_project_id: null }
							: null
					) as T | null;
				}
				if (q.includes('WHERE id = ?1 AND user_id = ?2')) {
					const found = rows.find((r) => r.id === params[0] && r.user_id === params[1]);
					return (found ? { ...found } : null) as T | null;
				}
				if (q.includes("WHERE status = 'published' AND slug = ?1")) {
					const found = rows.find((r) => r.status === 'published' && r.slug === params[0]);
					return (found ? { ...found } : null) as T | null;
				}
				return null;
			},
			async all<T>() {
				const q = sql.replace(/\s+/g, ' ').trim();
				let filtered: StoredRow[] = [];
				if (q.includes('WHERE user_id = ?1')) {
					filtered = rows.filter((r) => r.user_id === params[0]);
				} else if (q.includes("WHERE status = 'published'")) {
					filtered = rows.filter((r) => r.status === 'published');
				}
				filtered.sort((a, b) => a.sort_order - b.sort_order || b.updated_at - a.updated_at);
				return {
					results: filtered.map((r) => ({ ...r })) as T[],
					success: true,
					meta: { duration: 0, size_after: 0, rows_read: filtered.length, rows_written: 0, last_row_id: 0, changed_db: false, changes: 0 }
				};
			},
			async run() {
				const q = sql.replace(/\s+/g, ' ').trim();
				if (q.startsWith('INSERT INTO site_pages')) {
					const [
						id,
						user_id,
						slug,
						title,
						description,
						status,
						show_in_nav,
						sort_order,
						seo_json,
						blocks_json,
						created_at,
						updated_at,
						published_at
					] = params;
					if (rows.some((r) => r.user_id === user_id && r.slug === slug)) {
						throw new Error('UNIQUE constraint failed: site_pages.user_id, site_pages.slug');
					}
					rows.push({
						id: String(id),
						user_id: String(user_id),
						slug: String(slug),
						title: String(title),
						description: String(description),
						status: String(status),
						show_in_nav: Number(show_in_nav),
						sort_order: Number(sort_order),
						seo_json: String(seo_json),
						blocks_json: String(blocks_json),
						created_at: Number(created_at),
						updated_at: Number(updated_at),
						published_at: published_at === null ? null : Number(published_at)
					});
					return { success: true, meta: { changes: 1 } };
				}
				if (q.startsWith('UPDATE site_pages')) {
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
					const idx = rows.findIndex((r) => r.id === id && r.user_id === user_id);
					if (idx === -1 || (q.includes('updated_at) = ?13') && params[12] !== rows[idx].updated_at))
						return { success: true, meta: { changes: 0 } };
					rows[idx] = {
						...rows[idx],
						slug: String(slug),
						title: String(title),
						description: String(description),
						status: String(status),
						show_in_nav: Number(show_in_nav),
						sort_order: Number(sort_order),
						seo_json: String(seo_json),
						blocks_json: String(blocks_json),
						updated_at: Number(updated_at),
						published_at: published_at === null ? null : Number(published_at)
					};
					return { success: true, meta: { changes: 1 } };
				}
				if (q.startsWith('DELETE FROM site_pages')) {
					const [id, user_id] = params;
					const idx = rows.findIndex((r) => r.id === id && r.user_id === user_id);
					if (idx === -1) return { success: true, meta: { changes: 0 } };
					rows.splice(idx, 1);
					return { success: true, meta: { changes: 1 } };
				}
				return { success: true, meta: { changes: 0 } };
			}
		};
		return statement;
	}

	return { prepare } as unknown as D1Database;
}

describe('site-pages CRUD & tenant isolation', () => {
	it('rejects a stale save without overwriting a more recent edit', async () => {
		const db = createFakeD1();
		const created = await createSitePage('a', { title: 'First', slug: 'first', description: '', showInNav: false, sortOrder: 0, status: 'draft', blocks: [], seo: {} }, db);
		expect(created.ok).toBe(true);
		if (!created.ok) return;
		const { id, updatedAt: expectedUpdatedAt } = created.page;
		expect((await updateSitePage('a', id, { expectedUpdatedAt, title: 'Second' }, db)).ok).toBe(true);
		expect(await updateSitePage('a', id, { expectedUpdatedAt, title: 'Stale' }, db)).toMatchObject({ status: 409 });
		expect((await getSitePageById('a', id, db))?.title).toBe('Second');
	});

	it('isolates list, get, update, and delete strictly by user_id', async () => {
		const db = createFakeD1();

		const createdA = await createSitePage(
			'user-a',
			{
				title: 'Services',
				slug: 'services',
				description: 'User A services',
				status: 'draft',
				showInNav: true,
				sortOrder: 1,
				seo: {},
				blocks: []
			},
			db
		);
		expect(createdA.ok).toBe(true);
		if (!createdA.ok) return;

		// User B cannot see, read, update, or delete User A's page
		expect(await listSitePages('user-b', db)).toHaveLength(0);
		expect(await getSitePageById('user-b', createdA.page.id, db)).toBeNull();
		const updB = await updateSitePage('user-b', createdA.page.id, { title: 'Hacked' }, db);
		expect(updB.ok).toBe(false);
		if (!updB.ok) expect(updB.status).toBe(404);
		const delB = await deleteSitePage('user-b', createdA.page.id, db);
		expect(delB.ok).toBe(false);
		if (!delB.ok) expect(delB.status).toBe(404);

		// User B can create their own page with the same slug
		const createdB = await createSitePage(
			'user-b',
			{
				title: 'Services B',
				slug: 'services',
				description: '',
				status: 'draft',
				showInNav: false,
				sortOrder: 0,
				seo: {},
				blocks: []
			},
			db
		);
		expect(createdB.ok).toBe(true);

		// Duplicate slug for the same user is rejected with 409
		const dupA = await createSitePage(
			'user-a',
			{
				title: 'Services Dup',
				slug: 'services',
				description: '',
				status: 'draft',
				showInNav: false,
				sortOrder: 0,
				seo: {},
				blocks: []
			},
			db
		);
		expect(dupA.ok).toBe(false);
		if (!dupA.ok) expect(dupA.status).toBe(409);

		// User A can update and delete their own page
		const updA = await updateSitePage('user-a', createdA.page.id, { title: 'Services v2' }, db);
		expect(updA.ok).toBe(true);
		if (updA.ok) expect(updA.page.title).toBe('Services v2');

		const delA = await deleteSitePage('user-a', createdA.page.id, db);
		expect(delA.ok).toBe(true);
		expect(await getSitePageById('user-a', createdA.page.id, db)).toBeNull();
	});

	it('rejects reserved and invalid slugs cleanly', async () => {
		const db = createFakeD1();
		for (const slug of ['api', 'admin', 'login', 'lab', 'about', 'videos', 'sitemap']) {
			const res = await createSitePage(
				'user-a',
				{
					title: 'Blocked',
					slug,
					description: '',
					status: 'draft',
					showInNav: false,
					sortOrder: 0,
					seo: {},
					blocks: []
				},
				db
			);
			expect(res.ok).toBe(false);
			if (!res.ok) expect(res.status).toBe(400);
		}
	});

	it('filters drafts from public APIs and excludes noindex pages from sitemap', async () => {
		const db = createFakeD1();

		await createSitePage(
			'user-a',
			{
				title: 'Draft Only',
				slug: 'draft-only',
				description: '',
				status: 'draft',
				showInNav: true,
				sortOrder: 1,
				seo: {},
				blocks: []
			},
			db
		);
		await createSitePage(
			'user-a',
			{
				title: 'Public Indexed',
				slug: 'public-indexed',
				description: 'Indexed page',
				status: 'published',
				showInNav: true,
				sortOrder: 2,
				seo: { noindex: false },
				blocks: []
			},
			db
		);
		await createSitePage(
			'user-a',
			{
				title: 'Public Hidden From SEO',
				slug: 'public-noindex',
				description: 'Noindex page',
				status: 'published',
				showInNav: false,
				sortOrder: 3,
				seo: { noindex: true },
				blocks: []
			},
			db
		);

		const summaries = await getPublicSitePageSummaries(db);
		expect(summaries.map((p) => p.slug)).toEqual(['public-indexed', 'public-noindex']);

		expect(await getPublicSitePageBySlug(db, 'draft-only')).toBeNull();
		const pub = await getPublicSitePageBySlug(db, 'public-indexed');
		expect(pub?.slug).toBe('public-indexed');
		expect(pub?.publishedAt).not.toBeNull();

		const sitemapPages = await getPublicSitemapPages(db);
		expect(sitemapPages.map((p) => p.slug)).toEqual(['public-indexed']);
	});
});

describe('block sanitizers & SEO helpers', () => {
	it('blocks dangerous URL schemes and protocol-relative links', () => {
		expect(sanitizeBlockUrl('javascript:alert(1)')).toBe('');
		expect(sanitizeBlockUrl('data:text/html,<script>alert(1)</script>')).toBe('');
		expect(sanitizeBlockUrl('//evil.example.com/x')).toBe('');
		expect(sanitizeBlockUrl('vbscript:msgbox(1)')).toBe('');
		expect(sanitizeBlockUrl('/docs')).toBe('/docs');
		expect(sanitizeBlockUrl('#faq')).toBe('#faq');
		expect(sanitizeBlockUrl('https://example.com/page')).toBe('https://example.com/page');
		expect(sanitizeBlockUrl('mailto:hi@example.com', { allowMailto: true })).toBe(
			'mailto:hi@example.com'
		);
		expect(sanitizeBlockUrl('mailto:hi@example.com')).toBe('');
	});

	it('sanitizes XSS URLs inside blocks and extracts YouTube IDs', () => {
		const blocks = sanitizePageBlocks([
			{
				id: 'h1',
				type: 'hero',
				headline: 'Hello',
				primaryHref: 'javascript:alert(1)',
				secondaryHref: '//evil.com',
				imageUrl: 'data:image/svg+xml,<svg onload=alert(1)>'
			},
			{
				id: 'e1',
				type: 'embed',
				youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
			}
		]);
		expect(blocks).toHaveLength(2);
		const hero = blocks[0];
		expect(hero.type).toBe('hero');
		if (hero.type === 'hero') {
			expect(hero.primaryHref).toBe('');
			expect(hero.secondaryHref).toBe('');
			expect(hero.imageUrl).toBe('');
		}
		const embed = blocks[1];
		expect(embed.type).toBe('embed');
		if (embed.type === 'embed') {
			expect(embed.youtubeId).toBe('dQw4w9WgXcQ');
		}

		expect(extractYouTubeId('https://youtu.be/abcDEF12345')).toBe('abcDEF12345');
		expect(extractYouTubeId('https://youtube.com/shorts/abcDEF12345')).toBe('abcDEF12345');
		expect(extractYouTubeId('https://evil.com/watch?v=abcDEF12345')).toBe('');
	});

	it('builds FAQPage JSON-LD only from visible non-empty FAQ items', () => {
		const visibleFaq: FaqBlock = {
			id: 'f1',
			type: 'faq',
			hidden: false,
			spacing: 'md',
			eyebrow: 'FAQ',
			heading: 'Questions',
			items: [
				{ id: 'q1', question: 'What is Noruj?', answer: 'A fast CMS.' },
				{ id: 'q2', question: '   ', answer: 'Ignored' }
			]
		};
		const hiddenFaq: FaqBlock = {
			...visibleFaq,
			id: 'f2',
			hidden: true,
			items: [{ id: 'q3', question: 'Hidden?', answer: 'Should not appear' }]
		};

		const ld = buildFaqJsonLd([visibleFaq, hiddenFaq]);
		expect(ld).toEqual({
			'@context': 'https://schema.org',
			'@type': 'FAQPage',
			mainEntity: [
				{
					'@type': 'Question',
					name: 'What is Noruj?',
					acceptedAnswer: {
						'@type': 'Answer',
						text: 'A fast CMS.'
					}
				}
			]
		});
		expect(buildFaqJsonLd([hiddenFaq])).toBeNull();
	});

	it('sanitizes new block types, surface bands, anchors, responsive flags, and presets', () => {
		expect(sanitizeAnchorId(' Pricing Plan #1! ')).toBe('pricing-plan-1');
		expect(sanitizeAnchorId('___')).toBe('');

		const raw = [
			{
				...createDefaultBlock('pricing'),
				surface: 'muted',
				anchorId: 'Pricing Tier!',
				hideOnMobile: true,
				items: [
					{
						id: 't1',
						name: 'Pro',
						price: '$19',
						period: '/mo',
						ctaHref: 'javascript:alert(1)',
						features: ['A', 'B'],
						highlighted: true
					}
				]
			},
			{
				...createDefaultBlock('testimonials'),
				hideOnDesktop: true,
				items: [{ id: 'tm1', quote: 'Great', author: 'Lee', avatarUrl: '//evil.com/a.png' }]
			},
			{
				...createDefaultBlock('logo_cloud'),
				items: [{ id: 'lg1', name: 'Acme', imageUrl: 'https://example.com/logo.svg', href: 'mailto:a@b.com' }]
			},
			{
				...createDefaultBlock('gallery'),
				items: [{ id: 'g1', imageUrl: 'https://example.com/img.jpg', alt: 'Photo', caption: 'Cap' }]
			},
			{
				...createDefaultBlock('timeline'),
				surface: 'invalid-surface'
			}
		];

		const clean = sanitizePageBlocks(raw);
		expect(clean).toHaveLength(5);
		expect(clean[0].surface).toBe('muted');
		expect(clean[0].anchorId).toBe('pricing-tier');
		expect(clean[0].hideOnMobile).toBe(true);
		if (clean[0].type === 'pricing') {
			expect(clean[0].items[0].ctaHref).toBe('');
		}
		expect(clean[1].hideOnDesktop).toBe(true);
		if (clean[1].type === 'testimonials') {
			expect(clean[1].items[0].avatarUrl).toBe('');
		}
		if (clean[2].type === 'logo_cloud') {
			expect(clean[2].items[0].href).toBe('');
		}
		expect(clean[4].surface).toBeUndefined();

		for (const preset of BLOCK_PRESETS) {
			const built = sanitizePageBlocks(preset.build());
			expect(built.length).toBeGreaterThan(0);
		}
	});

	it('preserves chrome slot slugs (_header, _footer, _videos, _blog) on update', async () => {
		const db = createFakeD1();
		const created = await createSitePage(
			'user-a',
			{
				title: 'Site Header',
				slug: '_header',
				description: 'Custom header',
				status: 'published',
				showInNav: false,
				sortOrder: 999,
				seo: {},
				blocks: []
			},
			db
		);
		expect(created.ok).toBe(true);
		if (!created.ok) return;
		expect(created.page.slug).toBe('_header');

		const updated = await updateSitePage(
			'user-a',
			created.page.id,
			{
				slug: '_header',
				title: 'Custom Site Header'
			},
			db
		);
		expect(updated.ok).toBe(true);
		if (!updated.ok) return;
		expect(updated.page.slug).toBe('_header');
		expect(updated.page.title).toBe('Custom Site Header');
	});
});
