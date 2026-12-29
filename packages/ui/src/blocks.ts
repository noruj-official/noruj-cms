import {
	CUSTOM_BLOCK_SNIPPETS,
	CUSTOM_CHROME_SLUGS,
	sanitizeCustomNodes,
	type CustomNode
} from './custom-blocks.ts';
import {
	FOOTER_VARIANTS,
	HEADER_VARIANTS,
	VALID_FOOTER_VARIANTS,
	VALID_HEADER_VARIANTS,
	type FooterVariant,
	type HeaderVariant
} from './site-content.ts';

export {
	FOOTER_VARIANTS,
	HEADER_VARIANTS,
	VALID_FOOTER_VARIANTS,
	VALID_HEADER_VARIANTS,
	type FooterVariant,
	type HeaderVariant
};

export type BlockType =
	| 'header'
	| 'footer'
	| 'hero'
	| 'rich_text'
	| 'features'
	| 'cards'
	| 'split'
	| 'cta'
	| 'stats'
	| 'quote'
	| 'faq'
	| 'pricing'
	| 'testimonials'
	| 'logo_cloud'
	| 'gallery'
	| 'timeline'
	| 'media'
	| 'embed'
	| 'spacer'
	| 'form'
	| 'custom';

export interface HeaderNavItem {
	id: string;
	label: string;
	href: string;
}

export interface FooterLinkItem {
	id: string;
	label: string;
	href: string;
	badge?: string;
}

export interface FooterColumn {
	id: string;
	heading: string;
	links: FooterLinkItem[];
}

export interface FooterBlock extends BaseBlock {
	type: 'footer';
	variant: FooterVariant;
	brandName: string;
	tagline: string;
	copyright: string;
	rightNote: string;
	showSocial: boolean;
	showTopBorder: boolean;
	showWatermark: boolean;
	columns: FooterColumn[];
}

export interface HeaderBlock extends BaseBlock {
	type: 'header';
	variant: HeaderVariant;
	brandName: string;
	logoUrl: string;
	useSiteNav: boolean;
	navItems: HeaderNavItem[];
	secondaryLabel: string;
	secondaryHref: string;
	primaryLabel: string;
	primaryHref: string;
	showThemeToggle: boolean;
	showSearch: boolean;
	sticky: boolean;
	showBackdrop: boolean;
	showBorder: boolean;
}

export interface FormBlock extends BaseBlock {
	type: 'form';
	formSlug: string;
	heading: string;
	subheading: string;
	layout: 'card' | 'stacked' | 'split';
	submitLabel: string;
}

export interface CustomBlock extends BaseBlock {
	type: 'custom';
	label: string;
	nodes: CustomNode[];
	source?: 'manual' | 'mcp';
}

export type BlockSpacing = 'compact' | 'none' | 'sm' | 'md' | 'lg';
export type BlockSurface = 'default' | 'muted' | 'elevated' | 'accent' | 'transparent';
export type BlockCategory = 'Sections' | 'Content' | 'Media' | 'Layout';
export type PageStatus = 'draft' | 'published';
export type PageSchemaType = 'WebPage' | 'AboutPage' | 'ContactPage' | 'FAQPage' | 'CollectionPage';

export type BuilderDragPayload =
	| { kind: 'block'; type: BlockType }
	| { kind: 'preset'; presetId: string }
	| { kind: 'move'; fromIndex: number };

export interface BaseBlock {
	id: string;
	type: BlockType;
	hidden: boolean;
	spacing: BlockSpacing;
	surface?: BlockSurface;
	anchorId?: string;
	hideOnMobile?: boolean;
	hideOnDesktop?: boolean;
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

export interface PricingTier {
	id: string;
	badge: string;
	name: string;
	price: string;
	period: string;
	description: string;
	features: string[];
	ctaLabel: string;
	ctaHref: string;
	highlighted: boolean;
}

export interface PricingBlock extends BaseBlock {
	type: 'pricing';
	eyebrow: string;
	heading: string;
	subtitle: string;
	columns: 2 | 3;
	items: PricingTier[];
}

export interface TestimonialItem {
	id: string;
	quote: string;
	author: string;
	role: string;
	avatarUrl: string;
}

export interface TestimonialsBlock extends BaseBlock {
	type: 'testimonials';
	eyebrow: string;
	heading: string;
	columns: 2 | 3;
	items: TestimonialItem[];
}

export interface LogoCloudItem {
	id: string;
	name: string;
	imageUrl: string;
	href: string;
}

export interface LogoCloudBlock extends BaseBlock {
	type: 'logo_cloud';
	label: string;
	items: LogoCloudItem[];
}

export interface GalleryItem {
	id: string;
	imageUrl: string;
	alt: string;
	caption: string;
}

export interface GalleryBlock extends BaseBlock {
	type: 'gallery';
	eyebrow: string;
	heading: string;
	columns: 2 | 3 | 4;
	aspect: '16/9' | '4/3' | '1/1';
	items: GalleryItem[];
}

export interface TimelineItem {
	id: string;
	label: string;
	title: string;
	description: string;
}

export interface TimelineBlock extends BaseBlock {
	type: 'timeline';
	eyebrow: string;
	heading: string;
	subtitle: string;
	items: TimelineItem[];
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
	| HeaderBlock
	| FooterBlock
	| HeroBlock
	| RichTextBlock
	| FeaturesBlock
	| CardsBlock
	| SplitBlock
	| CtaBlock
	| StatsBlock
	| QuoteBlock
	| FaqBlock
	| PricingBlock
	| TestimonialsBlock
	| LogoCloudBlock
	| GalleryBlock
	| TimelineBlock
	| MediaBlock
	| EmbedBlock
	| SpacerBlock
	| FormBlock
	| CustomBlock;

export interface SitePageSeo {
	title: string;
	description: string;
	canonical: string;
	ogImageUrl: string;
	noindex: boolean;
	schemaType: PageSchemaType;
}

export interface SitePageRevision {
	revision: number;
	title: string;
	slug: string;
	blockCount: number;
	live: boolean;
}

export interface SitePageSummary {
	liveSlug?: string | null;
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
	{ type: 'header', label: 'Header', description: 'Pre-built website & page header with 6 switchable designs.', category: 'Sections' },
	{ type: 'footer', label: 'Footer', description: 'Pre-built global site footer with 7 switchable designs.', category: 'Sections' },
	{ type: 'hero', label: 'Hero', description: 'Headline, subtitle, CTAs, and optional image.', category: 'Sections' },
	{ type: 'split', label: 'Split Feature', description: 'Side-by-side media and editorial copy.', category: 'Sections' },
	{ type: 'features', label: 'Feature Grid', description: 'Highlight pillars, services, or principles.', category: 'Sections' },
	{ type: 'cards', label: 'Link Cards', description: 'Curated cards with badges and outbound links.', category: 'Sections' },
	{ type: 'pricing', label: 'Pricing Table', description: 'Tiered plans with feature lists and highlighted tier.', category: 'Sections' },
	{ type: 'testimonials', label: 'Testimonials', description: 'Multi-column customer quotes with attribution.', category: 'Sections' },
	{ type: 'logo_cloud', label: 'Logo Cloud', description: 'Partner, client, or tech stack logo strip.', category: 'Sections' },
	{ type: 'timeline', label: 'Timeline', description: 'Numbered steps, roadmap phases, or process flow.', category: 'Sections' },
	{ type: 'cta', label: 'Call to Action', description: 'Focused banner with primary and secondary actions.', category: 'Sections' },
	{ type: 'stats', label: 'Stats Strip', description: 'Key metrics in tabular display numerals.', category: 'Sections' },
	{ type: 'rich_text', label: 'Rich Text', description: 'Long-form Markdown paragraphs, lists, and code.', category: 'Content' },
	{ type: 'quote', label: 'Pull Quote', description: 'Editorial serif quote with attribution.', category: 'Content' },
	{ type: 'faq', label: 'FAQ Accordion', description: 'Expandable Q&A with automatic FAQPage SEO schema.', category: 'Content' },
	{ type: 'gallery', label: 'Image Gallery', description: 'Responsive multi-column photo grid with captions.', category: 'Media' },
	{ type: 'media', label: 'Image / Media', description: 'Responsive image with aspect ratio and caption.', category: 'Media' },
	{ type: 'embed', label: 'YouTube Video', description: 'Privacy-enhanced youtube-nocookie.com embed.', category: 'Media' },
	{ type: 'form', label: 'Form', description: 'Embed any custom form created in Forms (contact, waitlist, quote, survey).', category: 'Sections' },
	{ type: 'spacer', label: 'Spacer / Divider', description: 'Vertical rhythm or subtle hairline divider.', category: 'Layout' },
	{ type: 'custom', label: 'Custom Layout', description: 'CSP-safe recursive layout tree with live feeds and chrome.', category: 'Layout' }
];

export interface BlockPreset {
	id: string;
	label: string;
	description: string;
	badge: string;
	build: () => PageBlock[];
}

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
const VALID_SPACING = new Set<BlockSpacing>(['compact', 'none', 'sm', 'md', 'lg']);
const VALID_SURFACE = new Set<BlockSurface>(['default', 'muted', 'elevated', 'accent', 'transparent']);
const VALID_SCHEMA_TYPES = new Set<PageSchemaType>(PAGE_SCHEMA_TYPES);
const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

export function sanitizeAnchorId(raw: unknown): string {
	if (typeof raw !== 'string') return '';
	return raw
		.toLowerCase()
		.trim()
		.replace(/[^a-z0-9-]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 48);
}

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
	if (opts.allowSystem && CUSTOM_CHROME_SLUGS.has(slug)) return true;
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

function safeSurface(val: unknown): BlockSurface {
	return typeof val === 'string' && VALID_SURFACE.has(val as BlockSurface)
		? (val as BlockSurface)
		: 'default';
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
	const surface = safeSurface(obj.surface);
	const anchorId = sanitizeAnchorId(obj.anchorId);
	const hideOnMobile = Boolean(obj.hideOnMobile);
	const hideOnDesktop = Boolean(obj.hideOnDesktop);
	const base = {
		id,
		hidden,
		spacing,
		...(surface !== 'default' ? { surface } : {}),
		...(anchorId ? { anchorId } : {}),
		...(hideOnMobile ? { hideOnMobile: true } : {}),
		...(hideOnDesktop ? { hideOnDesktop: true } : {})
	};

	switch (type as BlockType) {
		case 'header': {
			const rawNav = Array.isArray(obj.navItems) ? obj.navItems.slice(0, 10) : [];
			const variant =
				typeof obj.variant === 'string' && VALID_HEADER_VARIANTS.has(obj.variant as HeaderVariant)
					? (obj.variant as HeaderVariant)
					: 'glass-pill';
			return {
				...base,
				type: 'header',
				spacing: 'none',
				variant,
				brandName: str(obj.brandName, 80),
				logoUrl: sanitizeBlockUrl(obj.logoUrl),
				useSiteNav: obj.useSiteNav !== false,
				navItems: rawNav
					.filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
					.map((it) => ({
						id: str(it.id, 64).trim() || makeBlockId('nav'),
						label: str(it.label, 48),
						href: sanitizeBlockUrl(it.href, { allowMailto: true })
					}))
					.filter((it) => Boolean(it.label)),
				secondaryLabel: str(obj.secondaryLabel, 48),
				secondaryHref: sanitizeBlockUrl(obj.secondaryHref, { allowMailto: true }),
				primaryLabel: str(obj.primaryLabel, 48),
				primaryHref: sanitizeBlockUrl(obj.primaryHref, { allowMailto: true }),
				showThemeToggle: obj.showThemeToggle !== false,
				showSearch: Boolean(obj.showSearch),
				sticky: Boolean(obj.sticky),
				showBackdrop: obj.showBackdrop !== false,
				showBorder: obj.showBorder !== false
			};
		}
		case 'footer': {
			const rawCols = Array.isArray(obj.columns) ? obj.columns.slice(0, 6) : [];
			const variant =
				typeof obj.variant === 'string' && VALID_FOOTER_VARIANTS.has(obj.variant as FooterVariant)
					? (obj.variant as FooterVariant)
					: 'brand-4col';
			return {
				...base,
				type: 'footer',
				spacing: 'none',
				variant,
				brandName: str(obj.brandName, 80),
				tagline: str(obj.tagline, 200),
				copyright: str(obj.copyright, 200),
				rightNote: str(obj.rightNote, 120),
				showSocial: obj.showSocial !== false,
				showTopBorder: obj.showTopBorder !== false,
				showWatermark: obj.showWatermark !== false,
				columns: rawCols
					.filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
					.map((c) => ({
						id: str(c.id, 64).trim() || makeBlockId('col'),
						heading: str(c.heading, 48),
						links: (Array.isArray(c.links) ? c.links.slice(0, 10) : [])
							.filter((l): l is Record<string, unknown> => Boolean(l && typeof l === 'object'))
							.map((l) => ({
								id: str(l.id, 64).trim() || makeBlockId('lnk'),
								label: str(l.label, 48),
								href: sanitizeBlockUrl(l.href, { allowMailto: true }),
								...(typeof l.badge === 'string' && l.badge.trim() ? { badge: str(l.badge, 24).trim() } : {})
							}))
							.filter((l) => Boolean(l.label))
					}))
			};
		}
		case 'hero':
			return {
				...base,
				type: 'hero',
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
				...base,
				type: 'rich_text',
				heading: str(obj.heading, 160),
				body: str(obj.body, 20000),
				maxWidth: oneOf(obj.maxWidth, ['narrow', 'normal', 'wide'] as const, 'normal')
			};
		case 'features': {
			const rawItems = Array.isArray(obj.items) ? obj.items.slice(0, MAX_ITEMS_PER_BLOCK) : [];
			const cols = obj.columns === 2 || obj.columns === 4 ? obj.columns : 3;
			return {
				...base,
				type: 'features',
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
				...base,
				type: 'cards',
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
				...base,
				type: 'split',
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
				...base,
				type: 'cta',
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
				...base,
				type: 'stats',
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
				...base,
				type: 'quote',
				style: oneOf(obj.style, ['editorial', 'card'] as const, 'editorial'),
				text: str(obj.text, 800),
				author: str(obj.author, 100),
				role: str(obj.role, 120)
			};
		case 'faq': {
			const rawItems = Array.isArray(obj.items) ? obj.items.slice(0, MAX_ITEMS_PER_BLOCK) : [];
			return {
				...base,
				type: 'faq',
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
		case 'pricing': {
			const rawItems = Array.isArray(obj.items) ? obj.items.slice(0, 6) : [];
			const cols = obj.columns === 2 ? 2 : 3;
			return {
				...base,
				type: 'pricing',
				eyebrow: str(obj.eyebrow, 80),
				heading: str(obj.heading, 160),
				subtitle: str(obj.subtitle, 320),
				columns: cols,
				items: rawItems
					.filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
					.map((it) => ({
						id: str(it.id, 64).trim() || makeBlockId('tier'),
						badge: str(it.badge, 40),
						name: str(it.name, 80),
						price: str(it.price, 32),
						period: str(it.period, 32),
						description: str(it.description, 220),
						features: Array.isArray(it.features)
							? it.features.slice(0, 16).map((f) => str(f, 120)).filter(Boolean)
							: [],
						ctaLabel: str(it.ctaLabel, 48),
						ctaHref: sanitizeBlockUrl(it.ctaHref, { allowMailto: true }),
						highlighted: Boolean(it.highlighted)
					}))
			};
		}
		case 'testimonials': {
			const rawItems = Array.isArray(obj.items) ? obj.items.slice(0, MAX_ITEMS_PER_BLOCK) : [];
			const cols = obj.columns === 2 ? 2 : 3;
			return {
				...base,
				type: 'testimonials',
				eyebrow: str(obj.eyebrow, 80),
				heading: str(obj.heading, 160),
				columns: cols,
				items: rawItems
					.filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
					.map((it) => ({
						id: str(it.id, 64).trim() || makeBlockId('test'),
						quote: str(it.quote, 600),
						author: str(it.author, 100),
						role: str(it.role, 120),
						avatarUrl: sanitizeBlockUrl(it.avatarUrl)
					}))
			};
		}
		case 'logo_cloud': {
			const rawItems = Array.isArray(obj.items) ? obj.items.slice(0, 16) : [];
			return {
				...base,
				type: 'logo_cloud',
				label: str(obj.label, 120),
				items: rawItems
					.filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
					.map((it) => ({
						id: str(it.id, 64).trim() || makeBlockId('logo'),
						name: str(it.name, 80),
						imageUrl: sanitizeBlockUrl(it.imageUrl),
						href: sanitizeBlockUrl(it.href, { allowMailto: false })
					}))
			};
		}
		case 'gallery': {
			const rawItems = Array.isArray(obj.items) ? obj.items.slice(0, MAX_ITEMS_PER_BLOCK) : [];
			const cols = obj.columns === 2 || obj.columns === 4 ? obj.columns : 3;
			return {
				...base,
				type: 'gallery',
				eyebrow: str(obj.eyebrow, 80),
				heading: str(obj.heading, 160),
				columns: cols,
				aspect: oneOf(obj.aspect, ['16/9', '4/3', '1/1'] as const, '4/3'),
				items: rawItems
					.filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
					.map((it) => ({
						id: str(it.id, 64).trim() || makeBlockId('gal'),
						imageUrl: sanitizeBlockUrl(it.imageUrl),
						alt: str(it.alt, 200),
						caption: str(it.caption, 200)
					}))
			};
		}
		case 'timeline': {
			const rawItems = Array.isArray(obj.items) ? obj.items.slice(0, MAX_ITEMS_PER_BLOCK) : [];
			return {
				...base,
				type: 'timeline',
				eyebrow: str(obj.eyebrow, 80),
				heading: str(obj.heading, 160),
				subtitle: str(obj.subtitle, 320),
				items: rawItems
					.filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
					.map((it) => ({
						id: str(it.id, 64).trim() || makeBlockId('step'),
						label: str(it.label, 48),
						title: str(it.title, 120),
						description: str(it.description, 400)
					}))
			};
		}
		case 'media':
			return {
				...base,
				type: 'media',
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
				...base,
				type: 'embed',
				youtubeUrl: url,
				youtubeId: idFromUrl,
				title: str(obj.title, 160),
				caption: str(obj.caption, 240)
			};
		}
		case 'spacer':
			return {
				...base,
				type: 'spacer',
				spacing: 'none',
				size: oneOf(obj.size, ['sm', 'md', 'lg'] as const, 'md'),
				showDivider: Boolean(obj.showDivider)
			};
		case 'form':
			return {
				...base,
				type: 'form',
				formSlug: str(obj.formSlug, 64)
					.toLowerCase()
					.trim()
					.replace(/[^a-z0-9-]+/g, '-')
					.replace(/^-+|-+$/g, ''),
				heading: str(obj.heading, 160),
				subheading: str(obj.subheading, 400),
				layout: oneOf(obj.layout, ['card', 'stacked', 'split'] as const, 'card'),
				submitLabel: str(obj.submitLabel, 60)
			};
		case 'custom':
			return {
				...base,
				type: 'custom',
				label: str(obj.label, 120).trim() || 'Custom layout',
				nodes: sanitizeCustomNodes(obj.nodes),
				source: obj.source === 'mcp' ? 'mcp' : 'manual'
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
		case 'header':
			return {
				id,
				type: 'header',
				hidden: false,
				spacing: 'none',
				variant: 'glass-pill',
				brandName: '',
				logoUrl: '',
				useSiteNav: true,
				navItems: [
					{ id: makeBlockId('nav'), label: 'Products', href: '/lab' },
					{ id: makeBlockId('nav'), label: 'For work', href: '/about' },
					{ id: makeBlockId('nav'), label: 'Resources', href: '/videos' },
					{ id: makeBlockId('nav'), label: 'Pricing', href: '/#pricing' }
				],
				secondaryLabel: 'Log in',
				secondaryHref: '/about',
				primaryLabel: 'Sign up',
				primaryHref: '/about',
				showThemeToggle: true,
				showSearch: false,
				sticky: false,
				showBackdrop: true,
				showBorder: true
			};
		case 'footer':
			return {
				id,
				type: 'footer',
				hidden: false,
				spacing: 'none',
				variant: 'brand-4col',
				brandName: '',
				tagline: 'Short description about your brand or workspace.',
				copyright: '',
				rightNote: '',
				showSocial: true,
				showTopBorder: true,
				showWatermark: true,
				columns: [
					{
						id: makeBlockId('col'),
						heading: 'Product',
						links: [
							{ id: makeBlockId('lnk'), label: 'Home', href: '/' },
							{ id: makeBlockId('lnk'), label: 'Features', href: '/lab' },
							{ id: makeBlockId('lnk'), label: 'Pricing', href: '/#pricing' }
						]
					},
					{
						id: makeBlockId('col'),
						heading: 'Company',
						links: [
							{ id: makeBlockId('lnk'), label: 'About', href: '/about' },
							{ id: makeBlockId('lnk'), label: 'Blog', href: '/lab' },
							{ id: makeBlockId('lnk'), label: 'Contact', href: '/about' }
						]
					},
					{
						id: makeBlockId('col'),
						heading: 'Resources',
						links: [
							{ id: makeBlockId('lnk'), label: 'Videos', href: '/videos' },
							{ id: makeBlockId('lnk'), label: 'Docs', href: '/lab' },
							{ id: makeBlockId('lnk'), label: 'RSS', href: '/rss.xml' }
						]
					},
					{
						id: makeBlockId('col'),
						heading: 'Legal',
						links: [
							{ id: makeBlockId('lnk'), label: 'Privacy', href: '/about' },
							{ id: makeBlockId('lnk'), label: 'Terms', href: '/about' }
						]
					}
				]
			};
		case 'hero':
			return {
				id,
				type: 'hero',
				hidden: false,
				spacing: 'compact',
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
				spacing: 'compact',
				heading: 'Section heading',
				body: 'Write clean Markdown here. Supports **bold**, *italic*, `inline code`, [links](/lab), headings, and bullet lists.\n\n- Fast, static-safe rendering\n- Strict CSP compliance with zero untrusted HTML\n- Styled automatically by your active theme and template',
				maxWidth: 'normal'
			};
		case 'features':
			return {
				id,
				type: 'features',
				hidden: false,
				spacing: 'compact',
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
				spacing: 'compact',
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
				spacing: 'compact',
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
				spacing: 'compact',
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
				spacing: 'compact',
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
				spacing: 'compact',
				style: 'editorial',
				text: 'Good tools disappear into the work, leaving clarity, speed, and room to think.',
				author: 'Editorial Team',
				role: 'Studio Note'
			};
		case 'faq':
			return {
				id,
				type: 'faq',
				hidden: false,
				spacing: 'compact',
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
		case 'pricing':
			return {
				id,
				type: 'pricing',
				hidden: false,
				spacing: 'compact',
				eyebrow: 'Pricing',
				heading: 'Simple, transparent plans',
				subtitle: 'Start small and scale as your audience grows.',
				columns: 3,
				items: [
					{
						id: makeBlockId('tier'),
						badge: '',
						name: 'Starter',
						price: '$0',
						period: '/mo',
						description: 'For personal sites and early experiments.',
						features: ['Core block builder', 'Responsive previews', 'SEO metadata'],
						ctaLabel: 'Start free',
						ctaHref: '/about',
						highlighted: false
					},
					{
						id: makeBlockId('tier'),
						badge: 'Popular',
						name: 'Pro',
						price: '$19',
						period: '/mo',
						description: 'For creators and growing product studios.',
						features: ['Unlimited pages', 'Custom domains & redirects', 'Priority edge caching', 'Section presets'],
						ctaLabel: 'Get started',
						ctaHref: '/about',
						highlighted: true
					},
					{
						id: makeBlockId('tier'),
						badge: '',
						name: 'Studio',
						price: '$49',
						period: '/mo',
						description: 'For teams managing multi-brand publishing.',
						features: ['Everything in Pro', 'Custom templates', 'Dedicated support'],
						ctaLabel: 'Contact us',
						ctaHref: '/about',
						highlighted: false
					}
				]
			};
		case 'testimonials':
			return {
				id,
				type: 'testimonials',
				hidden: false,
				spacing: 'compact',
				eyebrow: 'Kind words',
				heading: 'Loved by builders and writers',
				columns: 3,
				items: [
					{
						id: makeBlockId('test'),
						quote: 'The fastest publishing workflow we have ever used. Pages look sharp on every screen without fighting CSS.',
						author: 'Maya Lin',
						role: 'Design Director',
						avatarUrl: ''
					},
					{
						id: makeBlockId('test'),
						quote: 'Clean JSON blocks, strict security, and instant theme switching made migrating our site effortless.',
						author: 'Devon Brooks',
						role: 'Principal Engineer',
						avatarUrl: ''
					},
					{
						id: makeBlockId('test'),
						quote: 'Our team goes from rough draft to live landing page in minutes instead of waiting on a sprint.',
						author: 'Samira Patel',
						role: 'Head of Content',
						avatarUrl: ''
					}
				]
			};
		case 'logo_cloud':
			return {
				id,
				type: 'logo_cloud',
				hidden: false,
				spacing: 'compact',
				label: 'Trusted by thoughtful teams',
				items: [
					{ id: makeBlockId('logo'), name: 'Acme Studio', imageUrl: '', href: '' },
					{ id: makeBlockId('logo'), name: 'Northstar', imageUrl: '', href: '' },
					{ id: makeBlockId('logo'), name: 'Loomworks', imageUrl: '', href: '' },
					{ id: makeBlockId('logo'), name: 'Kestrel', imageUrl: '', href: '' },
					{ id: makeBlockId('logo'), name: 'Paperline', imageUrl: '', href: '' }
				]
			};
		case 'gallery':
			return {
				id,
				type: 'gallery',
				hidden: false,
				spacing: 'compact',
				eyebrow: 'Gallery',
				heading: 'Selected frames',
				columns: 3,
				aspect: '4/3',
				items: [
					{ id: makeBlockId('gal'), imageUrl: '', alt: 'Gallery item 1', caption: 'Add an image URL' },
					{ id: makeBlockId('gal'), imageUrl: '', alt: 'Gallery item 2', caption: 'Add an image URL' },
					{ id: makeBlockId('gal'), imageUrl: '', alt: 'Gallery item 3', caption: 'Add an image URL' }
				]
			};
		case 'timeline':
			return {
				id,
				type: 'timeline',
				hidden: false,
				spacing: 'compact',
				eyebrow: 'How it works',
				heading: 'From idea to live site',
				subtitle: 'Three focused steps to ship a polished, fast website.',
				items: [
					{ id: makeBlockId('step'), label: 'Step 01', title: 'Compose with blocks', description: 'Pick sections and presets tailored to your active theme and accent color.' },
					{ id: makeBlockId('step'), label: 'Step 02', title: 'Refine responsively', description: 'Switch between desktop, tablet, and mobile viewports with live chrome preview.' },
					{ id: makeBlockId('step'), label: 'Step 03', title: 'Publish to the edge', description: 'Ship clean, CSP-safe HTML with automatic SEO schema and fast SWR caching.' }
				]
			};
		case 'media':
			return {
				id,
				type: 'media',
				hidden: false,
				spacing: 'compact',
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
				spacing: 'compact',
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
		case 'form':
			return {
				id,
				type: 'form',
				hidden: false,
				spacing: 'compact',
				formSlug: 'contact',
				heading: '',
				subheading: '',
				layout: 'card',
				submitLabel: ''
			};
		case 'custom':
			return {
				id,
				type: 'custom',
				hidden: false,
				spacing: 'compact',
				label: 'Custom Layout',
				source: 'manual',
				nodes: structuredClone(CUSTOM_BLOCK_SNIPPETS[0].nodes)
			};
	}
}

export const BLOCK_PRESETS: BlockPreset[] = [
	{
		id: 'header-glass-pill',
		label: 'Header · Glass Pill',
		description: 'Frosted glass nav capsule with segmented light/dark toggle.',
		badge: 'Header',
		build: () => [
			{
				...(createDefaultBlock('header') as HeaderBlock),
				variant: 'glass-pill',
				showBackdrop: true,
				showThemeToggle: true,
				secondaryLabel: 'Log in',
				primaryLabel: 'Sign up'
			}
		]
	},
	{
		id: 'header-rounded-bar',
		label: 'Header · Rounded Bar',
		description: 'Elevated rounded bar with right-aligned links and solid pill CTA.',
		badge: 'Header',
		build: () => [
			{
				...(createDefaultBlock('header') as HeaderBlock),
				variant: 'rounded-bar',
				showBackdrop: true,
				showThemeToggle: false,
				secondaryLabel: '',
				primaryLabel: 'Get started',
				navItems: [
					{ id: makeBlockId('nav'), label: 'Solutions', href: '/lab' },
					{ id: makeBlockId('nav'), label: 'Features', href: '/about' },
					{ id: makeBlockId('nav'), label: 'Resources', href: '/videos' },
					{ id: makeBlockId('nav'), label: 'About', href: '/about' },
					{ id: makeBlockId('nav'), label: 'Careers', href: '/about' }
				]
			}
		]
	},
	{
		id: 'header-overlay-fluted',
		label: 'Header · Overlay Bar',
		description: 'Minimalist transparent overlay header with right-aligned links and pill CTA.',
		badge: 'Header',
		build: () => [
			{
				...(createDefaultBlock('header') as HeaderBlock),
				variant: 'overlay-fluted',
				showBackdrop: true,
				showThemeToggle: false,
				secondaryLabel: '',
				primaryLabel: 'Contact us',
				navItems: [
					{ id: makeBlockId('nav'), label: 'Company', href: '/about' },
					{ id: makeBlockId('nav'), label: 'Work', href: '/lab' },
					{ id: makeBlockId('nav'), label: 'About', href: '/about' },
					{ id: makeBlockId('nav'), label: 'Blog', href: '/lab' }
				]
			}
		]
	},
	{
		id: 'header-floating-island',
		label: 'Header · Floating Island',
		description: 'Compact centered floating capsule with dual outlined and solid CTAs.',
		badge: 'Header',
		build: () => [
			{
				...(createDefaultBlock('header') as HeaderBlock),
				variant: 'floating-island',
				showBackdrop: true,
				showThemeToggle: false,
				secondaryLabel: 'Sign in',
				primaryLabel: 'Get started',
				navItems: [
					{ id: makeBlockId('nav'), label: 'Product', href: '/lab' },
					{ id: makeBlockId('nav'), label: 'Features', href: '/#features' },
					{ id: makeBlockId('nav'), label: 'Pricing', href: '/#pricing' },
					{ id: makeBlockId('nav'), label: 'Resources', href: '/videos' }
				]
			}
		]
	},
	{
		id: 'header-minimal-split',
		label: 'Header · Minimal Split',
		description: 'Spacious three-zone bar with centered links and solid CTA.',
		badge: 'Header',
		build: () => [
			{
				...(createDefaultBlock('header') as HeaderBlock),
				variant: 'minimal-split',
				showBackdrop: true,
				showThemeToggle: false,
				secondaryLabel: 'Log in',
				primaryLabel: 'Get started',
				navItems: [
					{ id: makeBlockId('nav'), label: 'Product', href: '/lab' },
					{ id: makeBlockId('nav'), label: 'Docs', href: '/videos' },
					{ id: makeBlockId('nav'), label: 'About', href: '/about' },
					{ id: makeBlockId('nav'), label: 'Contact', href: '/about' }
				]
			}
		]
	},
	{
		id: 'footer-brand-3col',
		label: 'Footer · Brand + 3 Columns',
		description: 'Left brand mark, tagline, and social icons with three link columns.',
		badge: 'Footer',
		build: () => [
			{
				...(createDefaultBlock('footer') as FooterBlock),
				variant: 'brand-3col',
				columns: (createDefaultBlock('footer') as FooterBlock).columns.slice(0, 3)
			}
		]
	},
	{
		id: 'footer-editorial-watermark',
		label: 'Footer · Editorial Watermark',
		description: 'Four serif columns, monogram row, and oversized subtle brand wordmark.',
		badge: 'Footer',
		build: () => [
			{
				...(createDefaultBlock('footer') as FooterBlock),
				variant: 'editorial-watermark',
				showWatermark: true
			}
		]
	},
	{
		id: 'footer-sitemap-6col',
		label: 'Footer · Sitemap Grid',
		description: 'Six organized link columns with brand bar and bottom social icon row.',
		badge: 'Footer',
		build: () => [
			{
				...(createDefaultBlock('footer') as FooterBlock),
				variant: 'sitemap-6col',
				columns: [
					...(createDefaultBlock('footer') as FooterBlock).columns,
					{
						id: makeBlockId('col'),
						heading: 'Use Cases',
						links: [
							{ id: makeBlockId('lnk'), label: 'Creators', href: '/lab' },
							{ id: makeBlockId('lnk'), label: 'Teams', href: '/about' }
						]
					},
					{
						id: makeBlockId('col'),
						heading: 'Community',
						links: [
							{ id: makeBlockId('lnk'), label: 'Updates', href: '/lab' },
							{ id: makeBlockId('lnk'), label: 'Newsletter', href: '/about' }
						]
					}
				]
			}
		]
	},
	{
		id: 'footer-brand-4col',
		label: 'Footer · Brand + 4 Columns',
		description: 'Split brand column with inline icons, four columns, and bottom split bar.',
		badge: 'Footer',
		build: () => [{ ...(createDefaultBlock('footer') as FooterBlock), variant: 'brand-4col' }]
	},
	{
		id: 'footer-brand-4col-boxed',
		label: 'Footer · Boxed Social Grid',
		description: 'Brand bio with bordered square social buttons and four link columns.',
		badge: 'Footer',
		build: () => [{ ...(createDefaultBlock('footer') as FooterBlock), variant: 'brand-4col-boxed' }]
	},
	{
		id: 'footer-minimal-split-grid',
		label: 'Footer · High-Contrast Split',
		description: 'Bold brand column with solid social tiles and four uppercase columns.',
		badge: 'Footer',
		build: () => [{ ...(createDefaultBlock('footer') as FooterBlock), variant: 'minimal-split-grid' }]
	},
	{
		id: 'hero-proof',
		label: 'Hero + Logo Cloud',
		description: 'Centered hero headline paired with a subtle trust bar.',
		badge: 'Conversion',
		build: () => [createDefaultBlock('hero'), { ...createDefaultBlock('logo_cloud'), surface: 'muted' }]
	},
	{
		id: 'features-stats',
		label: 'Features + Metrics',
		description: 'Three-column feature grid followed by proof stats.',
		badge: 'Product',
		build: () => [createDefaultBlock('features'), { ...createDefaultBlock('stats'), surface: 'muted' }]
	},
	{
		id: 'pricing-faq',
		label: 'Pricing + FAQ',
		description: 'Tiered pricing table paired with common questions.',
		badge: 'SaaS',
		build: () => [
			{ ...createDefaultBlock('pricing'), anchorId: 'pricing' },
			{ ...createDefaultBlock('faq'), surface: 'muted', anchorId: 'faq' }
		]
	},
	{
		id: 'social-proof',
		label: 'Testimonials + CTA',
		description: 'Customer quote wall leading into a focused call to action.',
		badge: 'Trust',
		build: () => [createDefaultBlock('testimonials'), createDefaultBlock('cta')]
	},
	{
		id: 'process-story',
		label: 'Process Timeline',
		description: 'Split overview followed by a numbered roadmap.',
		badge: 'Editorial',
		build: () => [createDefaultBlock('split'), { ...createDefaultBlock('timeline'), surface: 'muted' }]
	},
	{
		id: 'visual-showcase',
		label: 'Gallery Showcase',
		description: 'Responsive image grid paired with an editorial pull quote.',
		badge: 'Media',
		build: () => [createDefaultBlock('gallery'), createDefaultBlock('quote')]
	}
];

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
