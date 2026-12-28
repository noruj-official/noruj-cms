import { env } from 'cloudflare:workers';
import {
	sanitizePageBlocks,
	sanitizePageSeo,
	type PageBlock
} from '#ui/blocks.js';
import type { DatabaseSchema } from '#lib/db/types.js';
import {
	cloneDefaultSiteContent,
	sanitizeSiteContent,
	type SiteContent
} from '../site-content.js';

export const WEB_PROJECT_SYSTEM_KEY = 'web';
export const WEB_PROJECT_KEY = 'WEB';

export const SYSTEM_HOME_SLUG = 'home';
export const SYSTEM_ABOUT_SLUG = 'about';
export const SYSTEM_VIDEOS_SLUG = '_videos';

export type EnsureWebProjectResult = {
	projectId: string;
	created: boolean;
	seededPages: string[];
};

type SiteContentRow = {
	site_content_json?: string | null;
};

type SitePageSyncRow = {
	id: string;
	slug: string;
	title: string;
	description: string;
	status: string;
	show_in_nav: number;
	sort_order: number;
	updated_at: number;
};

export function buildWebProjectSchema(): DatabaseSchema {
	return {
		properties: [
			{ id: 'title', name: 'Title', type: 'title' },
			{ id: 'slug', name: 'Slug', type: 'text' },
			{
				id: 'status',
				name: 'Status',
				type: 'select',
				options: [
					{ id: 'published', name: 'Published', color: 'green' },
					{ id: 'draft', name: 'Draft', color: 'gray' }
				]
			},
			{ id: 'in_nav', name: 'In nav', type: 'checkbox' },
			{ id: 'order', name: 'Order', type: 'number', config: { format: 'plain', decimals: 0 } },
			{ id: 'description', name: 'Description', type: 'text' }
		],
		views: [
			{
				id: 'v_pages',
				name: 'Pages',
				type: 'table',
				order: ['title', 'slug', 'status', 'in_nav', 'order', 'description'],
				sorts: [{ prop: 'order', dir: 'asc' }]
			}
		]
	};
}

/**
 * Generates default Home page blocks seeded from the user's SiteContent.
 * All URLs and block fields are sanitized through sanitizePageBlocks.
 */
export function buildDefaultHomeBlocks(content: SiteContent): PageBlock[] {
	const safe = sanitizeSiteContent(content);
	const { home, brand, seo } = safe;
	const hasOgImage = Boolean(brand.ogImageUrl);

	const blocks: unknown[] = [
		{
			id: 'home_hero',
			type: 'hero',
			hidden: false,
			spacing: 'md',
			variant: hasOgImage ? 'split' : 'centered',
			eyebrow: home.eyebrow || brand.name,
			headline: home.headline || brand.tagline || brand.name,
			subtitle: home.subtitle || seo.description || '',
			primaryLabel: home.primaryCtaLabel || 'Explore the studio',
			primaryHref: home.primaryCtaHref || '/studio',
			secondaryLabel: home.secondaryCtaLabel || 'About',
			secondaryHref: home.secondaryCtaHref || '/about',
			imageUrl: brand.ogImageUrl || '',
			imageAlt: brand.logoAlt || brand.name
		},
		{
			id: 'home_highlights',
			type: 'features',
			hidden: false,
			spacing: 'md',
			eyebrow: home.featuredHeading || 'Highlights',
			heading: home.startHereTitle || 'What you will find here',
			subtitle:
				home.startHereNote ||
				'Explore structured pages, field notes, and walkthroughs published from this workspace.',
			columns: 3,
			items: [
				{
					id: 'home_feat_lab',
					icon: 'compass',
					title: home.latestHeading || 'From the studio',
					description: 'Experiments, teardowns, and practical notes documented in public.'
				},
				{
					id: 'home_feat_videos',
					icon: 'rocket',
					title: home.videosHeading || 'Latest videos',
					description: 'Walkthroughs, builds, and behind-the-scenes sessions.'
				},
				{
					id: 'home_feat_edge',
					icon: 'zap',
					title: 'Fast & structured',
					description: 'Served from the edge with theme-aware blocks and clean SEO metadata.'
				}
			]
		},
		{
			id: 'home_stats',
			type: 'stats',
			hidden: false,
			spacing: 'md',
			heading: '',
			items: [
				{ id: 'home_stat_1', value: '100%', label: 'CMS-managed', detail: 'Edit blocks live' },
				{ id: 'home_stat_2', value: 'Edge', label: 'Fast delivery', detail: 'Cached worldwide' },
				{ id: 'home_stat_3', value: 'SEO', label: 'Ready', detail: 'Schema & sitemap' }
			]
		},
		{
			id: 'home_cta',
			type: 'cta',
			hidden: false,
			spacing: 'md',
			style: 'surface',
			eyebrow: 'Next step',
			heading: home.startHereTitle || 'Start exploring',
			body: home.subtitle || seo.description || 'Browse the latest updates and projects.',
			primaryLabel: home.primaryCtaLabel || 'Explore the lab',
			primaryHref: home.startHereHref || home.primaryCtaHref || '/lab',
			secondaryLabel: 'About',
			secondaryHref: '/about'
		},
		{
			id: 'home_faq',
			type: 'faq',
			hidden: false,
			spacing: 'md',
			eyebrow: 'FAQ',
			heading: 'Frequently asked questions',
			items: [
				{
					id: 'home_faq_1',
					question: `What is ${brand.name}?`,
					answer:
						seo.description ||
						home.subtitle ||
						`${brand.name} is a personal workspace and publishing site.`
				},
				{
					id: 'home_faq_2',
					question: 'How is this page managed?',
					answer:
						'Every section on this page is edited directly inside the Website system project in the CMS.'
				}
			]
		}
	];

	return sanitizePageBlocks(blocks);
}

/**
 * Generates default About page blocks seeded from the user's SiteContent.
 * All URLs and block fields are sanitized through sanitizePageBlocks.
 */
export function buildDefaultAboutBlocks(content: SiteContent): PageBlock[] {
	const safe = sanitizeSiteContent(content);
	const { about, brand, social } = safe;

	const metaParts = [about.role, about.location, about.availability].filter(Boolean);
	const storyBody =
		about.paragraphs.length > 0
			? about.paragraphs.join('\n\n')
			: [about.intro, brand.tagline].filter(Boolean).join('\n\n') ||
				`Welcome to ${brand.name}. Use this section to share your background, mission, and what you are building.`;

	const highlightItems =
		about.highlights.length > 0
			? about.highlights.map((h, i) => ({
					id: `about_hl_${i + 1}`,
					icon: i % 3 === 0 ? 'sparkles' : i % 3 === 1 ? 'layers' : 'check',
					title: h.title,
					description: h.detail
				}))
			: [
					{
						id: 'about_hl_1',
						icon: 'sparkles',
						title: 'Thoughtful builds',
						description: 'Focused on practical systems, clean design, and fast execution.'
					},
					{
						id: 'about_hl_2',
						icon: 'book',
						title: 'Open notes',
						description: 'Sharing lessons learned, prototypes, and field notes along the way.'
					},
					{
						id: 'about_hl_3',
						icon: 'globe',
						title: 'Built in public',
						description: 'Published directly from the CMS with structured metadata.'
					}
				];

	const contactHref = social.email
		? `mailto:${social.email}`
		: social.website || '/lab';
	const contactLabel = social.email ? 'Send an email' : 'Explore the lab';

	const blocks: unknown[] = [
		{
			id: 'about_hero',
			type: 'hero',
			hidden: false,
			spacing: 'md',
			variant: 'minimal',
			eyebrow: about.eyebrow || 'About',
			headline: about.headline || brand.name,
			subtitle: about.intro || metaParts.join(' · ') || brand.tagline,
			primaryLabel: '',
			primaryHref: '',
			secondaryLabel: '',
			secondaryHref: '',
			imageUrl: '',
			imageAlt: ''
		},
		{
			id: 'about_story',
			type: 'rich_text',
			hidden: false,
			spacing: 'md',
			heading: metaParts.length > 0 ? metaParts.join(' · ') : 'Story',
			body: storyBody,
			maxWidth: 'normal'
		},
		{
			id: 'about_highlights',
			type: 'features',
			hidden: false,
			spacing: 'md',
			eyebrow: 'Highlights',
			heading: 'Focus areas',
			subtitle: '',
			columns: highlightItems.length === 2 ? 2 : highlightItems.length >= 4 ? 4 : 3,
			items: highlightItems
		},
		{
			id: 'about_cta',
			type: 'cta',
			hidden: false,
			spacing: 'md',
			style: 'surface',
			eyebrow: 'Contact',
			heading: about.contactHeading || 'Get in Touch',
			body:
				about.contactText ||
				'Have a question about an experiment or collaboration? Reach out via the links below.',
			primaryLabel: contactLabel,
			primaryHref: contactHref,
			secondaryLabel: social.email ? 'Explore the lab' : '',
			secondaryHref: social.email ? '/lab' : ''
		}
	];

	return sanitizePageBlocks(blocks);
}

async function readSiteContentSafe(userId: string, db: D1Database): Promise<SiteContent> {
	try {
		const row = await db
			.prepare('SELECT site_content_json FROM site_settings WHERE user_id = ?1')
			.bind(userId)
			.first<SiteContentRow>();
		if (!row?.site_content_json) return cloneDefaultSiteContent();
		return sanitizeSiteContent(JSON.parse(row.site_content_json));
	} catch {
		return cloneDefaultSiteContent();
	}
}

function isUniqueConstraintError(err: unknown): boolean {
	if (!err || typeof err !== 'object') return false;
	const msg = 'message' in err ? String(err.message) : '';
	return /UNIQUE constraint failed/i.test(msg);
}

/**
 * Mirrors `site_pages` for a user into `db_rows` under the Website system project.
 * Best-effort and safe against minimal mock DBs or missing optional columns.
 */
export async function syncWebProjectRows(
	userId: string,
	projectId: string,
	db: D1Database = env.DB
): Promise<void> {
	try {
		const { results: pages } = await db
			.prepare(
				`SELECT id, slug, title, description, status, show_in_nav, sort_order, updated_at
				 FROM site_pages
				 WHERE user_id = ?1
				 ORDER BY sort_order ASC, updated_at DESC`
			)
			.bind(userId)
			.all<SitePageSyncRow>();

		const { results: existingRows } = await db
			.prepare('SELECT id FROM db_rows WHERE user_id = ?1 AND page_id = ?2')
			.bind(userId, projectId)
			.all<{ id: string }>();

		const validIds = new Set(pages.map((p) => p.id));
		for (const row of existingRows) {
			if (!validIds.has(row.id)) {
				await db
					.prepare('DELETE FROM db_rows WHERE id = ?1 AND user_id = ?2 AND page_id = ?3')
					.bind(row.id, userId, projectId)
					.run();
			}
		}

		for (let i = 0; i < pages.length; i++) {
			const p = pages[i]!;
			const props = JSON.stringify({
				title: p.title,
				slug: p.slug === SYSTEM_HOME_SLUG ? '/' : `/${p.slug}`,
				status: p.status === 'published' ? 'published' : 'draft',
				in_nav: Boolean(p.show_in_nav),
				order: p.sort_order,
				description: p.description
			});
			const searchText = `${p.title} ${p.slug} ${p.description}`.toLowerCase().slice(0, 20000);
			const now = p.updated_at || Date.now();
			await db
				.prepare(
					`INSERT INTO db_rows (id, user_id, page_id, props, content, position, created_at, updated_at, search_text)
					 VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?6, ?6, ?7)
					 ON CONFLICT(id) DO UPDATE SET
					   props = excluded.props,
					   position = excluded.position,
					   updated_at = excluded.updated_at,
					   search_text = excluded.search_text
					 WHERE db_rows.user_id = excluded.user_id AND db_rows.page_id = excluded.page_id`
				)
				.bind(p.id, userId, projectId, props, i, now, searchText)
				.run();
		}
	} catch {
		// Best-effort sync: never fail provisioning or page mutations if db_rows schema differs in mocks.
	}
}

/**
 * Idempotently provisions the protected Website system project for a user,
 * seeds the default `home` and `about` system pages from their current SiteContent,
 * backfills `source_project_id` on existing `site_pages`, and syncs `db_rows`.
 */
export async function ensureWebProject(
	userId: string,
	db: D1Database = env.DB
): Promise<EnsureWebProjectResult> {
	const existing = await db
		.prepare('SELECT id FROM pages WHERE user_id = ?1 AND system_key = ?2 LIMIT 1')
		.bind(userId, WEB_PROJECT_SYSTEM_KEY)
		.first<{ id: string }>();

	let projectId = existing?.id ?? '';
	let created = false;
	const now = Date.now();

	if (!projectId) {
		projectId = crypto.randomUUID();
		const schemaJson = JSON.stringify(buildWebProjectSchema());
		try {
			await db
				.prepare(
					`INSERT INTO pages (
						id, user_id, parent_id, kind, title, search_title, icon, content, schema,
						position, favorite, trashed_at, created_at, updated_at,
						project_key, is_system, system_key
					) VALUES (?1, ?2, NULL, 'project', 'Website', 'website', 'globe', NULL, ?3, -1, 0, NULL, ?4, ?4, ?5, 1, ?6)`
				)
				.bind(projectId, userId, schemaJson, now, WEB_PROJECT_KEY, WEB_PROJECT_SYSTEM_KEY)
				.run();
			created = true;
		} catch (err) {
			if (isUniqueConstraintError(err)) {
				const race = await db
					.prepare('SELECT id FROM pages WHERE user_id = ?1 AND system_key = ?2 LIMIT 1')
					.bind(userId, WEB_PROJECT_SYSTEM_KEY)
					.first<{ id: string }>();
				if (!race) throw err;
				projectId = race.id;
			} else {
				throw err;
			}
		}

		// Ensure locked = 1 in page_settings as an extra defense layer.
		try {
			await db
				.prepare(
					`INSERT INTO page_settings (page_id, user_id, settings, updated_at)
					 VALUES (?1, ?2, ?3, ?4)
					 ON CONFLICT(page_id) DO NOTHING`
				)
				.bind(projectId, userId, JSON.stringify({ locked: true }), now)
				.run();
		} catch {
			// Best-effort: page_settings may be absent in minimal mock DBs.
		}
	}

	const content = await readSiteContentSafe(userId, db);
	const seededPages: string[] = [];

	const defaults = [
		{
			slug: SYSTEM_HOME_SLUG,
			title: 'Home',
			description: content.seo.description || content.home.subtitle || '',
			showInNav: 0,
			sortOrder: 0,
			seo: sanitizePageSeo({
				title: content.seo.title,
				description: content.seo.description,
				ogImageUrl: content.brand.ogImageUrl,
				noindex: false,
				schemaType: 'WebPage'
			}),
			blocks: buildDefaultHomeBlocks(content)
		},
		{
			slug: SYSTEM_ABOUT_SLUG,
			title: 'About',
			description: content.about.intro || '',
			showInNav: 1,
			sortOrder: 10,
			seo: sanitizePageSeo({
				title: content.about.headline || 'About',
				description: content.about.intro,
				ogImageUrl: '',
				noindex: false,
				schemaType: 'AboutPage'
			}),
			blocks: buildDefaultAboutBlocks(content)
		},
		{
			slug: SYSTEM_VIDEOS_SLUG,
			title: 'Videos',
			description: content.videos.subtitle || 'Latest videos, shorts, and playlists.',
			showInNav: 0,
			sortOrder: 20,
			seo: sanitizePageSeo({
				title: content.videos.headline || 'Videos',
				description: content.videos.subtitle,
				ogImageUrl: '',
				noindex: false,
				schemaType: 'WebPage'
			}),
			blocks: sanitizePageBlocks([
				{
					id: 'videos_hero',
					type: 'hero',
					hidden: false,
					spacing: 'md',
					variant: 'centered',
					eyebrow: content.videos.eyebrow || 'YouTube',
					headline: content.videos.headline || 'Videos.',
					subtitle: content.videos.subtitle || 'Walkthroughs, builds, and notes published on YouTube.',
					primaryLabel: 'Explore the studio',
					primaryHref: '/studio',
					secondaryLabel: '',
					secondaryHref: '',
					imageUrl: '',
					imageAlt: ''
				}
			])
		}
	];

	for (const def of defaults) {
		const found = await db
			.prepare('SELECT id, is_system, source_project_id FROM site_pages WHERE user_id = ?1 AND slug = ?2')
			.bind(userId, def.slug)
			.first<{ id: string; is_system?: number; source_project_id?: string | null }>();

		if (found) {
			if (found.is_system !== 1 || found.source_project_id !== projectId) {
				await db
					.prepare(
						'UPDATE site_pages SET is_system = 1, source_project_id = ?1 WHERE id = ?2 AND user_id = ?3'
					)
					.bind(projectId, found.id, userId)
					.run();
			}
			continue;
		}

		try {
			await db
				.prepare(
					`INSERT INTO site_pages (
						id, user_id, slug, title, description, status, show_in_nav, sort_order,
						seo_json, blocks_json, created_at, updated_at, published_at,
						is_system, source_project_id
					) VALUES (?1, ?2, ?3, ?4, ?5, 'published', ?6, ?7, ?8, ?9, ?10, ?10, ?10, 1, ?11)`
				)
				.bind(
					crypto.randomUUID(),
					userId,
					def.slug,
					def.title,
					def.description,
					def.showInNav,
					def.sortOrder,
					JSON.stringify(def.seo),
					JSON.stringify(def.blocks),
					now,
					projectId
				)
				.run();
			seededPages.push(def.slug);
		} catch (err) {
			if (!isUniqueConstraintError(err)) throw err;
		}
	}

	// Backfill any existing user site_pages that aren't yet linked to the Website project.
	await db
		.prepare(
			'UPDATE site_pages SET source_project_id = ?1 WHERE user_id = ?2 AND source_project_id IS NULL'
		)
		.bind(projectId, userId)
		.run();

	await syncWebProjectRows(userId, projectId, db);

	return { projectId, created, seededPages };
}
