export type BlockType =
	| 'hero'
	| 'rich_text'
	| 'features'
	| 'cards'
	| 'split'
	| 'cta'
	| 'stats'
	| 'quote'
	| 'faq'
	| 'media'
	| 'embed'
	| 'spacer';

export type BlockSpacing = 'none' | 'sm' | 'md' | 'lg';
export type BlockCategory = 'Sections' | 'Content' | 'Media' | 'Layout';
export type PageStatus = 'draft' | 'published';
export type PageSchemaType = 'WebPage' | 'AboutPage' | 'ContactPage' | 'FAQPage' | 'CollectionPage';

export interface BaseBlock {
	id: string;
	type: BlockType;
	hidden: boolean;
	spacing: BlockSpacing;
}

export interface HeroBlock extends BaseBlock {
	type: 'hero';
	variant: 'centered' | 'split' | 'minimal';
	eyebrow: string;
	headline: string;
	subtitle: string;
	primaryLabel: string;
	primaryHref: string;
	secondaryLabel: string;
	secondaryHref: string;
	imageUrl: string;
	imageAlt: string;
}

export interface RichTextBlock extends BaseBlock {
	type: 'rich_text';
	heading: string;
	body: string;
	maxWidth: 'narrow' | 'normal' | 'wide';
}

export interface FeatureItem {
	id: string;
	icon: string;
	title: string;
	description: string;
}

export interface FeaturesBlock extends BaseBlock {
	type: 'features';
	eyebrow: string;
	heading: string;
	subtitle: string;
	columns: 2 | 3 | 4;
	items: FeatureItem[];
}

export interface CardItem {
	id: string;
	badge: string;
	title: string;
	description: string;
	href: string;
	linkLabel: string;
}

export interface CardsBlock extends BaseBlock {
	type: 'cards';
	eyebrow: string;
	heading: string;
	subtitle: string;
	columns: 2 | 3;
	items: CardItem[];
}

export interface SplitBlock extends BaseBlock {
	type: 'split';
	mediaPosition: 'left' | 'right';
	eyebrow: string;
	heading: string;
	body: string;
	ctaLabel: string;
	ctaHref: string;
	imageUrl: string;
	imageAlt: string;
}

export interface CtaBlock extends BaseBlock {
	type: 'cta';
	style: 'surface' | 'accent' | 'outline';
	eyebrow: string;
	heading: string;
	body: string;
	primaryLabel: string;
	primaryHref: string;
	secondaryLabel: string;
	secondaryHref: string;
}

export interface StatItem {
	id: string;
	value: string;
	label: string;
	detail: string;
}

export interface StatsBlock extends BaseBlock {
	type: 'stats';
	heading: string;
	items: StatItem[];
}

export interface QuoteBlock extends BaseBlock {
	type: 'quote';
	style: 'editorial' | 'card';
	text: string;
	author: string;
	role: string;
}

export interface FaqItem {
	id: string;
	question: string;
	answer: string;
}

export interface FaqBlock extends BaseBlock {
	type: 'faq';
	eyebrow: string;
	heading: string;
	items: FaqItem[];
}

export interface MediaBlock extends BaseBlock {
	type: 'media';
	imageUrl: string;
	alt: string;
	caption: string;
	aspect: '16/9' | '4/3' | 'auto';
	width: 'normal' | 'wide' | 'full';
}

export interface EmbedBlock extends BaseBlock {
	type: 'embed';
	youtubeUrl: string;
	youtubeId: string;
	title: string;
	caption: string;
}

export interface SpacerBlock extends BaseBlock {
	type: 'spacer';
	size: 'sm' | 'md' | 'lg';
	showDivider: boolean;
}

export type PageBlock =
	| HeroBlock
	| RichTextBlock
	| FeaturesBlock
	| CardsBlock
	| SplitBlock
	| CtaBlock
	| StatsBlock
	| QuoteBlock
	| FaqBlock
	| MediaBlock
	| EmbedBlock
	| SpacerBlock;

export interface SitePageSeo {
	title: string;
	description: string;
	canonical: string;
	ogImageUrl: string;
	noindex: boolean;
	schemaType: PageSchemaType;
}

export interface SitePageSummary {
	id: string;
	slug: string;
	title: string;
	description: string;
	status: PageStatus;
	showInNav: boolean;
	sortOrder: number;
	updatedAt: number;
	publishedAt: number | null;
	blockCount: number;
	isSystem?: boolean;
	sourceProjectId?: string | null;
	seo: SitePageSeo;
}

export interface SitePageRecord extends SitePageSummary {
	blocks: PageBlock[];
	createdAt: number;
}

export interface BlockCatalogEntry {
	type: BlockType;
	label: string;
	description: string;
	category: BlockCategory;
}

export const BLOCK_CATEGORIES: BlockCategory[] = ['Sections', 'Content', 'Media', 'Layout'];

export const BLOCK_CATALOG: BlockCatalogEntry[] = [
	{ type: 'hero', label: 'Hero', description: 'Headline, subtitle, CTAs, and optional image.', category: 'Sections' },
	{ type: 'split', label: 'Split Feature', description: 'Side-by-side media and editorial copy.', category: 'Sections' },
	{ type: 'features', label: 'Feature Grid', description: 'Highlight pillars, services, or principles.', category: 'Sections' },
	{ type: 'cards', label: 'Link Cards', description: 'Curated cards with badges and outbound links.', category: 'Sections' },
	{ type: 'cta', label: 'Call to Action', description: 'Focused banner with primary and secondary actions.', category: 'Sections' },
	{ type: 'stats', label: 'Stats Strip', description: 'Key metrics in tabular display numerals.', category: 'Sections' },
	{ type: 'rich_text', label: 'Rich Text', description: 'Long-form Markdown paragraphs, lists, and code.', category: 'Content' },
	{ type: 'quote', label: 'Pull Quote', description: 'Editorial serif quote with attribution.', category: 'Content' },
	{ type: 'faq', label: 'FAQ Accordion', description: 'Expandable Q&A with automatic FAQPage SEO schema.', category: 'Content' },
	{ type: 'media', label: 'Image / Media', description: 'Responsive image with aspect ratio and caption.', category: 'Media' },
	{ type: 'embed', label: 'YouTube Video', description: 'Privacy-enhanced youtube-nocookie.com embed.', category: 'Media' },
	{ type: 'spacer', label: 'Spacer / Divider', description: 'Vertical rhythm or subtle hairline divider.', category: 'Layout' }
];

export const FEATURE_ICON_NAMES = [
	'sparkles',
	'zap',
	'shield',
	'layers',
	'compass',
	'cpu',
	'globe',
	'book',
	'rocket',
	'star',
	'check',
	'code'
] as const;

export type FeatureIconName = (typeof FEATURE_ICON_NAMES)[number];

export const MAX_BLOCKS_PER_PAGE = 60;
export const MAX_ITEMS_PER_BLOCK = 24;

export const SYSTEM_PAGE_SLUGS = new Set(['home', 'about']);

export const RESERVED_PAGE_SLUGS = new Set([
	'api',
	'admin',
	'cms',
	'login',
	'logout',
	'auth',
	'settings',
	'search',
	'sitemap',
	'sitemap.xml',
	'robots.txt',
	'rss.xml',
	'security.txt',
	'.well-known',
	'lab',
	'videos',
	'about',
	'home',
	'web',
	'site',
	'media',
	'static',
	'_app'
]);

export const DEFAULT_PAGE_SEO: SitePageSeo = {
	title: '',
	description: '',
	canonical: '',
	ogImageUrl: '',
	noindex: false,
	schemaType: 'WebPage'
};

export const PAGE_SCHEMA_TYPES: PageSchemaType[] = [
	'WebPage',
	'AboutPage',
	'ContactPage',
	'FAQPage',
	'CollectionPage'
];

export const VALID_BLOCK_TYPES = new Set<string>(BLOCK_CATALOG.map((b) => b.type));
const VALID_SPACING = new Set<BlockSpacing>(['none', 'sm', 'md', 'lg']);
const VALID_SCHEMA_TYPES = new Set<PageSchemaType>(PAGE_SCHEMA_TYPES);
const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

export function makeBlockId(prefix = 'blk'): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
	}
	return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function slugifyPageTitle(input: string): string {
	return input
		.toLowerCase()
		.trim()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 64);
}

export function isValidPageSlug(slug: string, opts: { allowSystem?: boolean } = {}): boolean {
	if (!slug || slug.length > 64) return false;
	if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return false;
	if (opts.allowSystem && SYSTEM_PAGE_SLUGS.has(slug)) return true;
	return !RESERVED_PAGE_SLUGS.has(slug);
}

/**
 * Strict URL sanitizer for block links and image sources.
 * Allows https:, http:, mailto:, single-slash relative paths (/...), and #anchors.
 * Rejects javascript:, data:, vbscript:, protocol-relative //, and control chars.
 */
export function sanitizeBlockUrl(raw: unknown, opts: { allowMailto?: boolean } = {}): string {
	if (typeof raw !== 'string') return '';
	const value = raw.trim();
	if (!value) return '';
	if (/[\u0000-\u001f\u007f]/.test(value)) return '';
	if (value.startsWith('//')) return '';
	if (value.startsWith('/')) return value;
	if (value.startsWith('#')) return value;
	if (opts.allowMailto && value.toLowerCase().startsWith('mailto:')) {
		return /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(value) ? value : '';
	}
	try {
		const parsed = new URL(value);
		if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
			return parsed.toString();
		}
		return '';
	} catch {
		return '';
	}
}

export function extractYouTubeId(input: string): string {
	const raw = input.trim();
	if (!raw) return '';
	if (YOUTUBE_ID_RE.test(raw)) return raw;
	try {
		const u = new URL(raw);
		const host = u.hostname.replace(/^www\./, '').toLowerCase();
		if (host === 'youtu.be') {
			const id = u.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
			return YOUTUBE_ID_RE.test(id) ? id : '';
		}
		if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
			const v = u.searchParams.get('v');
			if (v && YOUTUBE_ID_RE.test(v)) return v;
			const parts = u.pathname.split('/').filter(Boolean);
			if ((parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') && parts[1]) {
				return YOUTUBE_ID_RE.test(parts[1]) ? parts[1] : '';
			}
		}
	} catch {
		return '';
	}
	return '';
}

function str(val: unknown, max = 500): string {
	if (typeof val !== 'string') return '';
	return val.slice(0, max);
}

function oneOf<T extends string>(val: unknown, allowed: readonly T[], fallback: T): T {
	return typeof val === 'string' && (allowed as readonly string[]).includes(val)
		? (val as T)
		: fallback;
}

function safeSpacing(val: unknown): BlockSpacing {
	return typeof val === 'string' && VALID_SPACING.has(val as BlockSpacing)
		? (val as BlockSpacing)
		: 'md';
}

export function sanitizePageSeo(raw: unknown): SitePageSeo {
	const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
	return {
		title: str(obj.title, 120).trim(),
		description: str(obj.description, 320).trim(),
		canonical: sanitizeBlockUrl(obj.canonical),
		ogImageUrl: sanitizeBlockUrl(obj.ogImageUrl),
		noindex: Boolean(obj.noindex),
		schemaType:
			typeof obj.schemaType === 'string' && VALID_SCHEMA_TYPES.has(obj.schemaType as PageSchemaType)
				? (obj.schemaType as PageSchemaType)
				: 'WebPage'
	};
}

export function sanitizePageBlock(raw: unknown): PageBlock | null {
	if (!raw || typeof raw !== 'object') return null;
	const obj = raw as Record<string, unknown>;
	const type = obj.type;
	if (typeof type !== 'string' || !VALID_BLOCK_TYPES.has(type)) return null;

	const id = str(obj.id, 64).trim() || makeBlockId(type.slice(0, 4));
	const hidden = Boolean(obj.hidden);
	const spacing = safeSpacing(obj.spacing);

	switch (type as BlockType) {
		case 'hero':
			return {
				id,
				type: 'hero',
				hidden,
				spacing,
				variant: oneOf(obj.variant, ['centered', 'split', 'minimal'] as const, 'centered'),
				eyebrow: str(obj.eyebrow, 80),
				headline: str(obj.headline, 220),
				subtitle: str(obj.subtitle, 500),
				primaryLabel: str(obj.primaryLabel, 60),
				primaryHref: sanitizeBlockUrl(obj.primaryHref, { allowMailto: true }),
				secondaryLabel: str(obj.secondaryLabel, 60),
				secondaryHref: sanitizeBlockUrl(obj.secondaryHref, { allowMailto: true }),
				imageUrl: sanitizeBlockUrl(obj.imageUrl),
				imageAlt: str(obj.imageAlt, 160)
			};
		case 'rich_text':
			return {
				id,
				type: 'rich_text',
				hidden,
				spacing,
				heading: str(obj.heading, 160),
				body: str(obj.body, 20000),
				maxWidth: oneOf(obj.maxWidth, ['narrow', 'normal', 'wide'] as const, 'normal')
			};
		case 'features': {
			const rawItems = Array.isArray(obj.items) ? obj.items.slice(0, MAX_ITEMS_PER_BLOCK) : [];
			const cols = obj.columns === 2 || obj.columns === 4 ? obj.columns : 3;
			return {
				id,
				type: 'features',
				hidden,
				spacing,
				eyebrow: str(obj.eyebrow, 80),
				heading: str(obj.heading, 160),
				subtitle: str(obj.subtitle, 320),
				columns: cols,
				items: rawItems
					.filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
					.map((it) => ({
						id: str(it.id, 64).trim() || makeBlockId('feat'),
						icon: oneOf(it.icon, FEATURE_ICON_NAMES, 'sparkles'),
						title: str(it.title, 100),
						description: str(it.description, 320)
					}))
			};
		}
		case 'cards': {
			const rawItems = Array.isArray(obj.items) ? obj.items.slice(0, MAX_ITEMS_PER_BLOCK) : [];
			const cols = obj.columns === 2 ? 2 : 3;
			return {
				id,
				type: 'cards',
				hidden,
				spacing,
				eyebrow: str(obj.eyebrow, 80),
				heading: str(obj.heading, 160),
				subtitle: str(obj.subtitle, 320),
				columns: cols,
				items: rawItems
					.filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
					.map((it) => ({
						id: str(it.id, 64).trim() || makeBlockId('card'),
						badge: str(it.badge, 40),
						title: str(it.title, 120),
						description: str(it.description, 320),
						href: sanitizeBlockUrl(it.href, { allowMailto: true }),
						linkLabel: str(it.linkLabel, 48)
					}))
			};
		}
		case 'split':
			return {
				id,
				type: 'split',
				hidden,
				spacing,
				mediaPosition: oneOf(obj.mediaPosition, ['left', 'right'] as const, 'right'),
				eyebrow: str(obj.eyebrow, 80),
				heading: str(obj.heading, 180),
				body: str(obj.body, 2000),
				ctaLabel: str(obj.ctaLabel, 60),
				ctaHref: sanitizeBlockUrl(obj.ctaHref, { allowMailto: true }),
				imageUrl: sanitizeBlockUrl(obj.imageUrl),
				imageAlt: str(obj.imageAlt, 160)
			};
		case 'cta':
			return {
				id,
				type: 'cta',
				hidden,
				spacing,
				style: oneOf(obj.style, ['surface', 'accent', 'outline'] as const, 'surface'),
				eyebrow: str(obj.eyebrow, 80),
				heading: str(obj.heading, 180),
				body: str(obj.body, 400),
				primaryLabel: str(obj.primaryLabel, 60),
				primaryHref: sanitizeBlockUrl(obj.primaryHref, { allowMailto: true }),
				secondaryLabel: str(obj.secondaryLabel, 60),
				secondaryHref: sanitizeBlockUrl(obj.secondaryHref, { allowMailto: true })
			};
		case 'stats': {
			const rawItems = Array.isArray(obj.items) ? obj.items.slice(0, 8) : [];
			return {
				id,
				type: 'stats',
				hidden,
				spacing,
				heading: str(obj.heading, 120),
				items: rawItems
					.filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
					.map((it) => ({
						id: str(it.id, 64).trim() || makeBlockId('stat'),
						value: str(it.value, 32),
						label: str(it.label, 64),
						detail: str(it.detail, 120)
					}))
			};
		}
		case 'quote':
			return {
				id,
				type: 'quote',
				hidden,
				spacing,
				style: oneOf(obj.style, ['editorial', 'card'] as const, 'editorial'),
				text: str(obj.text, 800),
				author: str(obj.author, 100),
				role: str(obj.role, 120)
			};
		case 'faq': {
			const rawItems = Array.isArray(obj.items) ? obj.items.slice(0, MAX_ITEMS_PER_BLOCK) : [];
			return {
				id,
				type: 'faq',
				hidden,
				spacing,
				eyebrow: str(obj.eyebrow, 80),
				heading: str(obj.heading, 160),
				items: rawItems
					.filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
					.map((it) => ({
						id: str(it.id, 64).trim() || makeBlockId('faq'),
						question: str(it.question, 220),
						answer: str(it.answer, 2000)
					}))
			};
		}
		case 'media':
			return {
				id,
				type: 'media',
				hidden,
				spacing,
				imageUrl: sanitizeBlockUrl(obj.imageUrl),
				alt: str(obj.alt, 200),
				caption: str(obj.caption, 240),
				aspect: oneOf(obj.aspect, ['16/9', '4/3', 'auto'] as const, '16/9'),
				width: oneOf(obj.width, ['normal', 'wide', 'full'] as const, 'wide')
			};
		case 'embed': {
			const url = str(obj.youtubeUrl, 300);
			const idFromUrl = extractYouTubeId(url) || extractYouTubeId(str(obj.youtubeId, 32));
			return {
				id,
				type: 'embed',
				hidden,
				spacing,
				youtubeUrl: url,
				youtubeId: idFromUrl,
				title: str(obj.title, 160),
				caption: str(obj.caption, 240)
			};
		}
		case 'spacer':
			return {
				id,
				type: 'spacer',
				hidden,
				spacing: 'none',
				size: oneOf(obj.size, ['sm', 'md', 'lg'] as const, 'md'),
				showDivider: Boolean(obj.showDivider)
			};
	}
}

export function sanitizePageBlocks(raw: unknown): PageBlock[] {
	if (!Array.isArray(raw)) return [];
	const out: PageBlock[] = [];
	for (const entry of raw.slice(0, MAX_BLOCKS_PER_PAGE)) {
		const block = sanitizePageBlock(entry);
		if (block) out.push(block);
	}
	return out;
}

export function createDefaultBlock(type: BlockType): PageBlock {
	const id = makeBlockId(type.slice(0, 4));
	switch (type) {
		case 'hero':
			return {
				id,
				type: 'hero',
				hidden: false,
				spacing: 'md',
				variant: 'centered',
				eyebrow: 'New page',
				headline: 'Craft a clear, compelling headline',
				subtitle: 'Compose fast, metadata-driven pages directly from your CMS using structured blocks.',
				primaryLabel: 'Get started',
				primaryHref: '/lab',
				secondaryLabel: 'Learn more',
				secondaryHref: '/about',
				imageUrl: '',
				imageAlt: ''
			};
		case 'rich_text':
			return {
				id,
				type: 'rich_text',
				hidden: false,
				spacing: 'md',
				heading: 'Section heading',
				body: 'Write clean Markdown here. Supports **bold**, *italic*, `inline code`, [links](/lab), headings, and bullet lists.\n\n- Fast, static-safe rendering\n- Strict CSP compliance with zero untrusted HTML\n- Styled automatically by your active theme and template',
				maxWidth: 'normal'
			};
		case 'features':
			return {
				id,
				type: 'features',
				hidden: false,
				spacing: 'md',
				eyebrow: 'Highlights',
				heading: 'Built for clarity and speed',
				subtitle: 'Three principles that guide every page you publish.',
				columns: 3,
				items: [
					{ id: makeBlockId('feat'), icon: 'zap', title: 'Edge-fast', description: 'Cached metadata payloads served with ETags and stale-while-revalidate.' },
					{ id: makeBlockId('feat'), icon: 'shield', title: 'Secure by default', description: 'Strict schema validation, safe URLs, and zero raw HTML injection.' },
					{ id: makeBlockId('feat'), icon: 'sparkles', title: 'Theme-aware', description: 'Automatically adapts to your template, accent color, and dark mode.' }
				]
			};
		case 'cards':
			return {
				id,
				type: 'cards',
				hidden: false,
				spacing: 'md',
				eyebrow: 'Explore',
				heading: 'Featured links',
				subtitle: '',
				columns: 3,
				items: [
					{ id: makeBlockId('card'), badge: 'Guide', title: 'Getting started', description: 'Read the latest walkthroughs and documentation.', href: '/lab', linkLabel: 'Explore' },
					{ id: makeBlockId('card'), badge: 'Video', title: 'Watch sessions', description: 'Browse recent videos and deep dives.', href: '/videos', linkLabel: 'Watch' },
					{ id: makeBlockId('card'), badge: 'About', title: 'Meet the studio', description: 'Learn about the work and how to get in touch.', href: '/about', linkLabel: 'Read more' }
				]
			};
		case 'split':
			return {
				id,
				type: 'split',
				hidden: false,
				spacing: 'md',
				mediaPosition: 'right',
				eyebrow: 'Spotlight',
				heading: 'Pair narrative copy with visuals',
				body: 'Use split feature sections to explain products, milestones, or case studies with clean editorial balance.',
				ctaLabel: 'Explore more',
				ctaHref: '/lab',
				imageUrl: '',
				imageAlt: ''
			};
		case 'cta':
			return {
				id,
				type: 'cta',
				hidden: false,
				spacing: 'md',
				style: 'surface',
				eyebrow: 'Next step',
				heading: 'Ready to build something thoughtful?',
				body: 'Reach out or explore the latest work published from the workspace.',
				primaryLabel: 'Get in touch',
				primaryHref: '/about',
				secondaryLabel: 'Browse work',
				secondaryHref: '/lab'
			};
		case 'stats':
			return {
				id,
				type: 'stats',
				hidden: false,
				spacing: 'md',
				heading: '',
				items: [
					{ id: makeBlockId('stat'), value: '100%', label: 'Metadata-driven', detail: 'Edited in CMS' },
					{ id: makeBlockId('stat'), value: '< 50ms', label: 'Edge cached', detail: 'SWR + ETag' },
					{ id: makeBlockId('stat'), value: '6', label: 'Templates', detail: 'Instant switch' }
				]
			};
		case 'quote':
			return {
				id,
				type: 'quote',
				hidden: false,
				spacing: 'md',
				style: 'editorial',
				text: 'Good tools disappear into the work — leaving clarity, speed, and room to think.',
				author: 'Editorial Team',
				role: 'Studio Note'
			};
		case 'faq':
			return {
				id,
				type: 'faq',
				hidden: false,
				spacing: 'md',
				eyebrow: 'FAQ',
				heading: 'Frequently asked questions',
				items: [
					{
						id: makeBlockId('faq'),
						question: 'Are changes live immediately?',
						answer: 'Draft saves stay private in the CMS. Publishing updates the public API immediately with edge cache revalidation.'
					},
					{
						id: makeBlockId('faq'),
						question: 'Is this SEO friendly?',
						answer: 'Every page supports custom titles, descriptions, canonical URLs, Open Graph images, sitemap inclusion, and automatic FAQPage JSON-LD.'
					}
				]
			};
		case 'media':
			return {
				id,
				type: 'media',
				hidden: false,
				spacing: 'md',
				imageUrl: '',
				alt: 'Descriptive image text',
				caption: '',
				aspect: '16/9',
				width: 'wide'
			};
		case 'embed':
			return {
				id,
				type: 'embed',
				hidden: false,
				spacing: 'md',
				youtubeUrl: '',
				youtubeId: '',
				title: 'Featured video',
				caption: ''
			};
		case 'spacer':
			return {
				id,
				type: 'spacer',
				hidden: false,
				spacing: 'none',
				size: 'md',
				showDivider: true
			};
	}
}

export function buildFaqJsonLd(blocks: PageBlock[]): Record<string, unknown> | null {
	const qa: Array<{ '@type': 'Question'; name: string; acceptedAnswer: { '@type': 'Answer'; text: string } }> = [];
	for (const block of blocks) {
		if (block.type !== 'faq' || block.hidden) continue;
		for (const item of block.items) {
			const q = item.question.trim();
			const a = item.answer.trim();
			if (!q || !a) continue;
			qa.push({
				'@type': 'Question',
				name: q,
				acceptedAnswer: { '@type': 'Answer', text: a }
			});
		}
	}
	if (qa.length === 0) return null;
	return {
		'@context': 'https://schema.org',
		'@type': 'FAQPage',
		mainEntity: qa
	};
}
