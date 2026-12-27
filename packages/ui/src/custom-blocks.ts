import type { YouTubeChannelStats, YouTubePlaylist, YouTubeVideo } from './youtube.js';

export type CustomNodeType =
	| 'section'
	| 'stack'
	| 'grid'
	| 'card'
	| 'divider'
	| 'spacer'
	| 'heading'
	| 'text'
	| 'eyebrow'
	| 'badge'
	| 'button'
	| 'link'
	| 'list'
	| 'image'
	| 'icon'
	| 'embed'
	| 'quote'
	| 'brand'
	| 'nav'
	| 'theme_toggle'
	| 'search_link'
	| 'social_links'
	| 'videos_feed'
	| 'entries_feed';

export type CustomSpace = 'none' | 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type CustomSurface = 'none' | 'default' | 'muted' | 'elevated' | 'accent' | 'outline';
export type CustomRadius = 'none' | 'sm' | 'md' | 'lg' | 'full';
export type CustomAlign = 'start' | 'center' | 'end' | 'stretch';
export type CustomJustify = 'start' | 'center' | 'end' | 'between' | 'around';
export type CustomMaxWidth = 'none' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'full';
export type CustomColor = 'default' | 'muted' | 'accent' | 'inverse';
export type CustomFontFamily = 'sans' | 'serif' | 'mono';
export type CustomFontSize = 'xs' | 'sm' | 'base' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | 'display';
export type CustomTextAlign = 'left' | 'center' | 'right';
export type CustomButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost';

export interface CustomNodeStyle {
	direction?: 'row' | 'col';
	wrap?: boolean;
	columns?: 1 | 2 | 3 | 4 | 5 | 6;
	gap?: CustomSpace;
	padding?: CustomSpace;
	paddingX?: CustomSpace;
	paddingY?: CustomSpace;
	align?: CustomAlign;
	justify?: CustomJustify;
	surface?: CustomSurface;
	radius?: CustomRadius;
	border?: boolean;
	maxWidth?: CustomMaxWidth;
	textAlign?: CustomTextAlign;
	fontSize?: CustomFontSize;
	fontWeight?: 'normal' | 'medium' | 'semibold' | 'bold';
	fontFamily?: CustomFontFamily;
	color?: CustomColor;
	aspect?: 'auto' | '16/9' | '4/3' | '1/1' | '3/4';
	fit?: 'cover' | 'contain';
	fullWidth?: boolean;
	grow?: boolean;
	sticky?: boolean;
	hideOnMobile?: boolean;
	hideOnDesktop?: boolean;
}

export interface CustomNavItem {
	label: string;
	href: string;
}

export interface CustomNodeProps {
	// Text / Content
	text?: string;
	level?: 1 | 2 | 3 | 4;
	eyebrow?: string;
	attribution?: string;
	items?: string[];
	ordered?: boolean;
	// Links / Buttons / Images / Embeds
	href?: string;
	target?: '_self' | '_blank';
	variant?: CustomButtonVariant;
	icon?: string;
	iconSize?: number;
	src?: string;
	alt?: string;
	caption?: string;
	youtubeId?: string;
	youtubeUrl?: string;
	title?: string;
	// Chrome primitives
	showName?: boolean;
	showLogo?: boolean;
	links?: CustomNavItem[];
	orientation?: 'row' | 'col';
	useSiteNav?: boolean;
	showLabels?: boolean;
	// Live CMS data bindings
	source?: 'videos' | 'shorts' | 'playlists' | 'all';
	sort?: 'latest' | 'popular';
	limit?: number;
	columns?: 1 | 2 | 3 | 4;
	layout?: 'grid' | 'list' | 'compact';
	route?: string;
	category?: string;
	featuredOnly?: boolean;
	showStats?: boolean;
	showSearch?: boolean;
	showSummary?: boolean;
	showDate?: boolean;
	showCategory?: boolean;
	emptyText?: string;
	// Layout / Semantic
	id?: string;
	ariaLabel?: string;
	tag?: 'div' | 'section' | 'header' | 'footer' | 'article' | 'aside' | 'nav';
}

export interface CustomNode {
	id: string;
	type: CustomNodeType;
	props?: CustomNodeProps;
	style?: CustomNodeStyle;
	children?: CustomNode[];
}

export interface CustomSiteEntry {
	id?: string;
	slug: string;
	title: string;
	summary?: string;
	category?: string;
	route?: string;
	featured?: boolean;
	publishedAt?: string | number | Date | null;
	updatedAt?: string | number | Date | null;
	coverImageUrl?: string;
	href?: string;
}

export interface CustomSiteSocialItem {
	label: string;
	href: string;
	external?: boolean;
}

export interface CustomSiteBrand {
	name: string;
	tagline?: string;
	logoUrl?: string;
	logoDarkUrl?: string;
	logoAlt?: string;
	logoMode?: 'monogram' | 'image' | 'both';
	logoVariant?: string;
	logoTone?: string;
}

export interface CustomSiteDataContext {
	brand?: CustomSiteBrand;
	navLinks?: CustomNavItem[];
	socialItems?: CustomSiteSocialItem[];
	currentPath?: string;
	youtubeUrl?: string;
	videos?: YouTubeVideo[];
	shorts?: YouTubeVideo[];
	playlists?: YouTubePlaylist[];
	videoStats?: YouTubeChannelStats | null;
	entries?: CustomSiteEntry[];
	onToggleTheme?: () => void;
	logoComponent?: unknown;
}

export const CUSTOM_NODE_TYPES: readonly CustomNodeType[] = [
	'section',
	'stack',
	'grid',
	'card',
	'divider',
	'spacer',
	'heading',
	'text',
	'eyebrow',
	'badge',
	'button',
	'link',
	'list',
	'image',
	'icon',
	'embed',
	'quote',
	'brand',
	'nav',
	'theme_toggle',
	'search_link',
	'social_links',
	'videos_feed',
	'entries_feed'
] as const;

export const CUSTOM_CHROME_SLUGS = new Set(['_header', '_footer', '_videos', '_blog']);
export const CUSTOM_MAX_DEPTH = 6;
export const CUSTOM_MAX_NODES = 120;

const VALID_NODE_TYPES = new Set<string>(CUSTOM_NODE_TYPES);
const VALID_SPACES = new Set<CustomSpace>(['none', 'xs', 'sm', 'md', 'lg', 'xl']);
const VALID_SURFACES = new Set<CustomSurface>(['none', 'default', 'muted', 'elevated', 'accent', 'outline']);
const VALID_RADII = new Set<CustomRadius>(['none', 'sm', 'md', 'lg', 'full']);
const VALID_ALIGNS = new Set<CustomAlign>(['start', 'center', 'end', 'stretch']);
const VALID_JUSTIFY = new Set<CustomJustify>(['start', 'center', 'end', 'between', 'around']);
const VALID_MAX_WIDTHS = new Set<CustomMaxWidth>(['none', 'sm', 'md', 'lg', 'xl', '2xl', 'full']);
const VALID_COLORS = new Set<CustomColor>(['default', 'muted', 'accent', 'inverse']);
const VALID_FONT_FAMILIES = new Set<CustomFontFamily>(['sans', 'serif', 'mono']);
const VALID_FONT_SIZES = new Set<CustomFontSize>(['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', 'display']);
const VALID_TEXT_ALIGNS = new Set<CustomTextAlign>(['left', 'center', 'right']);
const VALID_BTN_VARIANTS = new Set<CustomButtonVariant>(['primary', 'secondary', 'outline', 'ghost']);
const VALID_TAGS = new Set(['div', 'section', 'header', 'footer', 'article', 'aside', 'nav'] as const);
const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

function safeStr(raw: unknown, max: number): string {
	if (typeof raw !== 'string') return '';
	return raw.slice(0, max);
}

function safeEnum<T extends string>(raw: unknown, allowed: Set<T>): T | undefined {
	return typeof raw === 'string' && allowed.has(raw as T) ? (raw as T) : undefined;
}

function safeUrl(raw: unknown, allowMailto = true): string {
	if (typeof raw !== 'string') return '';
	const value = raw.trim();
	if (!value) return '';
	if (/[\u0000-\u001f\u007f]/.test(value)) return '';
	if (value.startsWith('//')) return '';
	if (value.startsWith('/') || value.startsWith('#')) return value;
	if (allowMailto && value.toLowerCase().startsWith('mailto:')) {
		return /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(value) ? value : '';
	}
	try {
		const parsed = new URL(value);
		if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
		return '';
	} catch {
		return '';
	}
}

function makeNodeId(prefix = 'node'): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
	}
	return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function extractYoutubeId(raw: unknown): string {
	if (typeof raw !== 'string') return '';
	const trimmed = raw.trim();
	if (YOUTUBE_ID_RE.test(trimmed)) return trimmed;
	try {
		const u = new URL(trimmed);
		const v = u.searchParams.get('v');
		if (v && YOUTUBE_ID_RE.test(v)) return v;
		const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{11})/);
		if (m?.[1]) return m[1];
		if (u.hostname.replace(/^www\./, '') === 'youtu.be') {
			const seg = u.pathname.replace(/^\//, '').split('/')[0];
			if (seg && YOUTUBE_ID_RE.test(seg)) return seg;
		}
	} catch {}
	return '';
}

function sanitizeStyle(raw: unknown): CustomNodeStyle | undefined {
	if (!raw || typeof raw !== 'object') return undefined;
	const s = raw as Record<string, unknown>;
	const out: CustomNodeStyle = {};
	if (s.direction === 'row' || s.direction === 'col') out.direction = s.direction;
	if (typeof s.wrap === 'boolean') out.wrap = s.wrap;
	if (typeof s.columns === 'number' && Number.isInteger(s.columns) && s.columns >= 1 && s.columns <= 6) {
		out.columns = s.columns as 1 | 2 | 3 | 4 | 5 | 6;
	}
	const gap = safeEnum(s.gap, VALID_SPACES);
	if (gap) out.gap = gap;
	const padding = safeEnum(s.padding, VALID_SPACES);
	if (padding) out.padding = padding;
	const paddingX = safeEnum(s.paddingX, VALID_SPACES);
	if (paddingX) out.paddingX = paddingX;
	const paddingY = safeEnum(s.paddingY, VALID_SPACES);
	if (paddingY) out.paddingY = paddingY;
	const align = safeEnum(s.align, VALID_ALIGNS);
	if (align) out.align = align;
	const justify = safeEnum(s.justify, VALID_JUSTIFY);
	if (justify) out.justify = justify;
	const surface = safeEnum(s.surface, VALID_SURFACES);
	if (surface) out.surface = surface;
	const radius = safeEnum(s.radius, VALID_RADII);
	if (radius) out.radius = radius;
	if (typeof s.border === 'boolean') out.border = s.border;
	const maxWidth = safeEnum(s.maxWidth, VALID_MAX_WIDTHS);
	if (maxWidth) out.maxWidth = maxWidth;
	const textAlign = safeEnum(s.textAlign, VALID_TEXT_ALIGNS);
	if (textAlign) out.textAlign = textAlign;
	const fontSize = safeEnum(s.fontSize, VALID_FONT_SIZES);
	if (fontSize) out.fontSize = fontSize;
	if (s.fontWeight === 'normal' || s.fontWeight === 'medium' || s.fontWeight === 'semibold' || s.fontWeight === 'bold') {
		out.fontWeight = s.fontWeight;
	}
	const fontFamily = safeEnum(s.fontFamily, VALID_FONT_FAMILIES);
	if (fontFamily) out.fontFamily = fontFamily;
	const color = safeEnum(s.color, VALID_COLORS);
	if (color) out.color = color;
	if (s.aspect === 'auto' || s.aspect === '16/9' || s.aspect === '4/3' || s.aspect === '1/1' || s.aspect === '3/4') {
		out.aspect = s.aspect;
	}
	if (s.fit === 'cover' || s.fit === 'contain') out.fit = s.fit;
	if (typeof s.fullWidth === 'boolean') out.fullWidth = s.fullWidth;
	if (typeof s.grow === 'boolean') out.grow = s.grow;
	if (typeof s.sticky === 'boolean') out.sticky = s.sticky;
	if (typeof s.hideOnMobile === 'boolean') out.hideOnMobile = s.hideOnMobile;
	if (typeof s.hideOnDesktop === 'boolean') out.hideOnDesktop = s.hideOnDesktop;
	return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeProps(raw: unknown): CustomNodeProps | undefined {
	if (!raw || typeof raw !== 'object') return undefined;
	const p = raw as Record<string, unknown>;
	const out: CustomNodeProps = {};
	if (typeof p.text === 'string') out.text = safeStr(p.text, 4000);
	if (p.level === 1 || p.level === 2 || p.level === 3 || p.level === 4) out.level = p.level;
	if (typeof p.eyebrow === 'string') out.eyebrow = safeStr(p.eyebrow, 120);
	if (typeof p.attribution === 'string') out.attribution = safeStr(p.attribution, 160);
	if (Array.isArray(p.items)) {
		out.items = p.items.slice(0, 30).map((it) => safeStr(it, 400)).filter(Boolean);
	}
	if (typeof p.ordered === 'boolean') out.ordered = p.ordered;
	if (typeof p.href === 'string') out.href = safeUrl(p.href, true);
	if (p.target === '_self' || p.target === '_blank') out.target = p.target;
	const variant = safeEnum(p.variant, VALID_BTN_VARIANTS);
	if (variant) out.variant = variant;
	if (typeof p.icon === 'string') out.icon = safeStr(p.icon, 40).trim().toLowerCase();
	if (typeof p.iconSize === 'number' && Number.isFinite(p.iconSize)) {
		out.iconSize = Math.min(64, Math.max(12, Math.round(p.iconSize)));
	}
	if (typeof p.src === 'string') out.src = safeUrl(p.src, false);
	if (typeof p.alt === 'string') out.alt = safeStr(p.alt, 240);
	if (typeof p.caption === 'string') out.caption = safeStr(p.caption, 280);
	if (typeof p.youtubeUrl === 'string') out.youtubeUrl = safeUrl(p.youtubeUrl, false);
	const ytId = extractYoutubeId(p.youtubeId) || extractYoutubeId(p.youtubeUrl);
	if (ytId) out.youtubeId = ytId;
	if (typeof p.title === 'string') out.title = safeStr(p.title, 200);
	if (typeof p.showName === 'boolean') out.showName = p.showName;
	if (typeof p.showLogo === 'boolean') out.showLogo = p.showLogo;
	if (Array.isArray(p.links)) {
		out.links = p.links
			.slice(0, 20)
			.filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
			.map((it) => ({
				label: safeStr(it.label, 64).trim(),
				href: safeUrl(it.href, true)
			}))
			.filter((it) => it.label && it.href);
	}
	if (p.orientation === 'row' || p.orientation === 'col') out.orientation = p.orientation;
	if (typeof p.useSiteNav === 'boolean') out.useSiteNav = p.useSiteNav;
	if (typeof p.showLabels === 'boolean') out.showLabels = p.showLabels;
	if (p.source === 'videos' || p.source === 'shorts' || p.source === 'playlists' || p.source === 'all') {
		out.source = p.source;
	}
	if (p.sort === 'latest' || p.sort === 'popular') out.sort = p.sort;
	if (typeof p.limit === 'number' && Number.isInteger(p.limit)) {
		out.limit = Math.min(48, Math.max(1, p.limit));
	}
	if (p.columns === 1 || p.columns === 2 || p.columns === 3 || p.columns === 4) {
		out.columns = p.columns;
	}
	if (p.layout === 'grid' || p.layout === 'list' || p.layout === 'compact') out.layout = p.layout;
	if (typeof p.route === 'string') out.route = safeStr(p.route, 64).trim().toLowerCase();
	if (typeof p.category === 'string') out.category = safeStr(p.category, 64).trim().toLowerCase();
	if (typeof p.featuredOnly === 'boolean') out.featuredOnly = p.featuredOnly;
	if (typeof p.showStats === 'boolean') out.showStats = p.showStats;
	if (typeof p.showSearch === 'boolean') out.showSearch = p.showSearch;
	if (typeof p.showSummary === 'boolean') out.showSummary = p.showSummary;
	if (typeof p.showDate === 'boolean') out.showDate = p.showDate;
	if (typeof p.showCategory === 'boolean') out.showCategory = p.showCategory;
	if (typeof p.emptyText === 'string') out.emptyText = safeStr(p.emptyText, 240);
	if (typeof p.id === 'string') {
		const cleaned = p.id.toLowerCase().trim().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
		if (cleaned) out.id = cleaned;
	}
	if (typeof p.ariaLabel === 'string') out.ariaLabel = safeStr(p.ariaLabel, 120);
	const tag = safeEnum(p.tag, VALID_TAGS);
	if (tag) out.tag = tag;
	return Object.keys(out).length > 0 ? out : undefined;
}

export interface CustomTreeValidationResult {
	nodes: CustomNode[];
	nodeCount: number;
	maxDepth: number;
	warnings: string[];
	usesVideos: boolean;
	usesEntries: boolean;
}

export function validateCustomNodes(raw: unknown): CustomTreeValidationResult {
	const warnings: string[] = [];
	let nodeCount = 0;
	let maxDepth = 0;
	let usesVideos = false;
	let usesEntries = false;

	function walk(input: unknown, depth: number): CustomNode[] {
		if (!Array.isArray(input)) return [];
		if (depth > CUSTOM_MAX_DEPTH) {
			warnings.push(`Max nesting depth (${CUSTOM_MAX_DEPTH}) exceeded; deeper children were skipped.`);
			return [];
		}
		const result: CustomNode[] = [];
		for (const item of input) {
			if (nodeCount >= CUSTOM_MAX_NODES) {
				warnings.push(`Max node count (${CUSTOM_MAX_NODES}) reached; remaining nodes were skipped.`);
				break;
			}
			if (!item || typeof item !== 'object') continue;
			const obj = item as Record<string, unknown>;
			if (typeof obj.type !== 'string' || !VALID_NODE_TYPES.has(obj.type)) {
				warnings.push(`Unknown node type "${String(obj.type ?? '')}" was skipped.`);
				continue;
			}
			nodeCount++;
			if (depth > maxDepth) maxDepth = depth;
			const type = obj.type as CustomNodeType;
			if (type === 'videos_feed') usesVideos = true;
			if (type === 'entries_feed') usesEntries = true;
			const node: CustomNode = {
				id: safeStr(obj.id, 64).trim() || makeNodeId('node'),
				type
			};
			const props = sanitizeProps(obj.props);
			if (props) node.props = props;
			const style = sanitizeStyle(obj.style);
			if (style) node.style = style;
			if (Array.isArray(obj.children) && obj.children.length > 0) {
				const kids = walk(obj.children, depth + 1);
				if (kids.length > 0) node.children = kids;
			}
			result.push(node);
		}
		return result;
	}

	const nodes = walk(raw, 1);
	return { nodes, nodeCount, maxDepth, warnings, usesVideos, usesEntries };
}

export function sanitizeCustomNodes(raw: unknown): CustomNode[] {
	return validateCustomNodes(raw).nodes;
}

export function countCustomNodes(nodes: CustomNode[] | undefined): number {
	if (!Array.isArray(nodes)) return 0;
	let total = 0;
	for (const node of nodes) {
		total += 1 + countCustomNodes(node.children);
	}
	return total;
}

export function treeUsesLiveData(nodes: CustomNode[] | undefined): { videos: boolean; entries: boolean } {
	let videos = false;
	let entries = false;
	function walk(list: CustomNode[] | undefined) {
		if (!Array.isArray(list)) return;
		for (const node of list) {
			if (node.type === 'videos_feed') videos = true;
			if (node.type === 'entries_feed') entries = true;
			if (node.children) walk(node.children);
		}
	}
	walk(nodes);
	return { videos, entries };
}

export interface CustomBlockSnippet {
	id: string;
	label: string;
	description: string;
	nodes: CustomNode[];
}

export const CUSTOM_BLOCK_SNIPPETS: CustomBlockSnippet[] = [
	{
		id: 'bento-hero',
		label: 'Bento Hero',
		description: 'Two-column editorial hero with badges, CTAs, and feature card stack.',
		nodes: [
			{
				id: 'bento_root',
				type: 'grid',
				style: { columns: 2, gap: 'lg', align: 'center' },
				children: [
					{
						id: 'bento_left',
						type: 'stack',
						style: { direction: 'col', gap: 'md', align: 'start' },
						children: [
							{ id: 'bento_badge', type: 'badge', props: { text: 'New release' }, style: { color: 'accent' } },
							{ id: 'bento_h1', type: 'heading', props: { level: 1, text: 'Build every corner of your site.' }, style: { fontFamily: 'serif', fontSize: 'display' } },
							{ id: 'bento_p', type: 'text', props: { text: 'Compose custom headers, footers, video hubs, blog grids, and landing sections safely from MCP or the visual builder.' }, style: { color: 'muted', fontSize: 'lg' } },
							{
								id: 'bento_actions',
								type: 'stack',
								style: { direction: 'row', gap: 'sm', wrap: true },
								children: [
									{ id: 'bento_btn1', type: 'button', props: { text: 'Explore Videos', href: '/videos', variant: 'primary' } },
									{ id: 'bento_btn2', type: 'button', props: { text: 'Read Blogs', href: '/lab', variant: 'outline' } }
								]
							}
						]
					},
					{
						id: 'bento_right',
						type: 'grid',
						style: { columns: 2, gap: 'sm' },
						children: [
							{
								id: 'bento_c1',
								type: 'card',
								style: { surface: 'muted', padding: 'md', radius: 'lg', border: true },
								children: [
									{ id: 'bento_c1_i', type: 'icon', props: { icon: 'sparkles', iconSize: 20 }, style: { color: 'accent' } },
									{ id: 'bento_c1_h', type: 'heading', props: { level: 3, text: 'MCP-first' }, style: { fontSize: 'lg' } },
									{ id: 'bento_c1_t', type: 'text', props: { text: 'Design full custom trees directly from your LLM.' }, style: { color: 'muted', fontSize: 'sm' } }
								]
							},
							{
								id: 'bento_c2',
								type: 'card',
								style: { surface: 'muted', padding: 'md', radius: 'lg', border: true },
								children: [
									{ id: 'bento_c2_i', type: 'icon', props: { icon: 'shield', iconSize: 20 }, style: { color: 'accent' } },
									{ id: 'bento_c2_h', type: 'heading', props: { level: 3, text: 'CSP-safe' }, style: { fontSize: 'lg' } },
									{ id: 'bento_c2_t', type: 'text', props: { text: 'Zero raw HTML injection, 100% theme token aware.' }, style: { color: 'muted', fontSize: 'sm' } }
								]
							}
						]
					}
				]
			}
		]
	},
	{
		id: 'videos-showcase',
		label: 'Live Videos Feed',
		description: 'Custom heading with live YouTube videos bound directly from CMS.',
		nodes: [
			{
				id: 'vid_sec',
				type: 'stack',
				style: { direction: 'col', gap: 'md' },
				children: [
					{
						id: 'vid_hdr',
						type: 'stack',
						style: { direction: 'row', justify: 'between', align: 'end', wrap: true, gap: 'sm' },
						children: [
							{
								id: 'vid_titles',
								type: 'stack',
								style: { direction: 'col', gap: 'xs' },
								children: [
									{ id: 'vid_eye', type: 'eyebrow', props: { text: 'YouTube' } },
									{ id: 'vid_h', type: 'heading', props: { level: 2, text: 'Latest videos' }, style: { fontFamily: 'serif', fontSize: '3xl' } }
								]
							},
							{ id: 'vid_cta', type: 'button', props: { text: 'View all videos', href: '/videos', variant: 'outline' } }
						]
					},
					{ id: 'vid_feed', type: 'videos_feed', props: { source: 'videos', sort: 'latest', limit: 6, columns: 3, showStats: true } }
				]
			}
		]
	},
	{
		id: 'blog-showcase',
		label: 'Live Blog / Entries',
		description: 'Dynamic feed of published blog/lab articles with category and date.',
		nodes: [
			{
				id: 'blog_sec',
				type: 'stack',
				style: { direction: 'col', gap: 'md' },
				children: [
					{
						id: 'blog_hdr',
						type: 'stack',
						style: { direction: 'row', justify: 'between', align: 'end', wrap: true, gap: 'sm' },
						children: [
							{
								id: 'blog_titles',
								type: 'stack',
								style: { direction: 'col', gap: 'xs' },
								children: [
									{ id: 'blog_eye', type: 'eyebrow', props: { text: 'Writing' } },
									{ id: 'blog_h', type: 'heading', props: { level: 2, text: 'Recent posts' }, style: { fontFamily: 'serif', fontSize: '3xl' } }
								]
							},
							{ id: 'blog_cta', type: 'button', props: { text: 'All posts', href: '/lab', variant: 'ghost' } }
						]
					},
					{ id: 'blog_feed', type: 'entries_feed', props: { layout: 'grid', columns: 3, limit: 6, showCategory: true, showSummary: true, showDate: true } }
				]
			}
		]
	},
	{
		id: 'custom-header',
		label: 'Custom Header',
		description: 'Full site header with brand, navigation links, search, CTA, and theme toggle.',
		nodes: [
			{
				id: 'hdr_row',
				type: 'stack',
				props: { tag: 'nav', ariaLabel: 'Primary' },
				style: { direction: 'row', justify: 'between', align: 'center', gap: 'md', paddingY: 'sm', wrap: true },
				children: [
					{ id: 'hdr_brand', type: 'brand', props: { showLogo: true, showName: true } },
					{ id: 'hdr_nav', type: 'nav', props: { useSiteNav: true, orientation: 'row' } },
					{
						id: 'hdr_actions',
						type: 'stack',
						style: { direction: 'row', align: 'center', gap: 'xs' },
						children: [
							{ id: 'hdr_cta', type: 'button', props: { text: 'Get started', href: '/about#contact', variant: 'primary' }, style: { hideOnMobile: true } },
							{ id: 'hdr_search', type: 'search_link' },
							{ id: 'hdr_theme', type: 'theme_toggle' }
						]
					}
				]
			}
		]
	},
	{
		id: 'custom-footer',
		label: 'Custom Footer',
		description: 'Multi-column footer with brand bio, links, and live social connections.',
		nodes: [
			{
				id: 'ftr_wrap',
				type: 'stack',
				style: { direction: 'col', gap: 'lg', paddingY: 'lg' },
				children: [
					{
						id: 'ftr_grid',
						type: 'grid',
						style: { columns: 3, gap: 'lg' },
						children: [
							{
								id: 'ftr_brand_col',
								type: 'stack',
								style: { direction: 'col', gap: 'sm' },
								children: [
									{ id: 'ftr_brand', type: 'brand', props: { showLogo: true, showName: true } },
									{ id: 'ftr_bio', type: 'text', props: { text: 'Builds, writing, and experiments published to the edge.' }, style: { color: 'muted', fontSize: 'sm' } }
								]
							},
							{
								id: 'ftr_links_col',
								type: 'stack',
								style: { direction: 'col', gap: 'xs' },
								children: [
									{ id: 'ftr_links_eye', type: 'eyebrow', props: { text: 'Explore' } },
									{ id: 'ftr_nav', type: 'nav', props: { useSiteNav: true, orientation: 'col' } }
								]
							},
							{
								id: 'ftr_social_col',
								type: 'stack',
								style: { direction: 'col', gap: 'xs' },
								children: [
									{ id: 'ftr_social_eye', type: 'eyebrow', props: { text: 'Connect' } },
									{ id: 'ftr_social', type: 'social_links', props: { orientation: 'col', showLabels: true } }
								]
							}
						]
					},
					{ id: 'ftr_div', type: 'divider' },
					{ id: 'ftr_copy', type: 'text', props: { text: 'Built with Noruj CMS.' }, style: { color: 'muted', fontSize: 'xs', textAlign: 'center' } }
				]
			}
		]
	}
];

export const CUSTOM_BLOCK_SPEC = {
	description:
		'A CSP-safe, recursive declarative layout AST rendered with native Svelte 5 components and design tokens. Zero raw HTML/JS/CSS injection.',
	limits: {
		maxDepth: CUSTOM_MAX_DEPTH,
		maxNodes: CUSTOM_MAX_NODES
	},
	nodeTypes: {
		layout: ['section', 'stack', 'grid', 'card', 'divider', 'spacer'],
		content: ['heading', 'text', 'eyebrow', 'badge', 'button', 'link', 'list', 'image', 'icon', 'embed', 'quote'],
		chrome: ['brand', 'nav', 'theme_toggle', 'search_link', 'social_links'],
		liveData: ['videos_feed', 'entries_feed']
	},
	styleTokens: {
		direction: ['row', 'col'],
		wrap: 'boolean',
		columns: '1..6',
		gap: ['none', 'xs', 'sm', 'md', 'lg', 'xl'],
		padding: ['none', 'xs', 'sm', 'md', 'lg', 'xl'],
		paddingX: ['none', 'xs', 'sm', 'md', 'lg', 'xl'],
		paddingY: ['none', 'xs', 'sm', 'md', 'lg', 'xl'],
		align: ['start', 'center', 'end', 'stretch'],
		justify: ['start', 'center', 'end', 'between', 'around'],
		surface: ['none', 'default', 'muted', 'elevated', 'accent', 'outline'],
		radius: ['none', 'sm', 'md', 'lg', 'full'],
		border: 'boolean',
		maxWidth: ['none', 'sm', 'md', 'lg', 'xl', '2xl', 'full'],
		textAlign: ['left', 'center', 'right'],
		fontSize: ['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', 'display'],
		fontWeight: ['normal', 'medium', 'semibold', 'bold'],
		fontFamily: ['sans', 'serif', 'mono'],
		color: ['default', 'muted', 'accent', 'inverse'],
		aspect: ['auto', '16/9', '4/3', '1/1', '3/4'],
		fit: ['cover', 'contain'],
		fullWidth: 'boolean',
		grow: 'boolean',
		sticky: 'boolean',
		hideOnMobile: 'boolean',
		hideOnDesktop: 'boolean'
	},
	chromeSlots: ['_header', '_footer', '_videos', '_blog'],
	snippets: CUSTOM_BLOCK_SNIPPETS
};
