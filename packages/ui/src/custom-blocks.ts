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
	| 'accordion'
	| 'stat'
	| 'code_block'
	| 'table'
	| 'timeline_tree'
	| 'brand'
	| 'nav'
	| 'theme_toggle'
	| 'search_link'
	| 'social_links'
	| 'videos_feed'
	| 'entries_feed'
	| 'form';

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
export type CustomShadow = 'none' | 'sm' | 'md' | 'lg';
export type CustomHoverEffect = 'none' | 'lift' | 'border' | 'glow';

export interface CustomAccordionItem {
	title: string;
	body: string;
}

export interface CustomTimelineChild {
	title: string;
	period?: string;
	location?: string;
	description?: string;
	bullets?: string[];
}

export interface CustomTimelineItem {
	company: string;
	role?: string;
	period?: string;
	location?: string;
	badge?: string;
	description?: string;
	bullets?: string[];
	children?: CustomTimelineChild[];
}

export interface CustomNodeStyle {
	direction?: 'row' | 'col';
	wrap?: boolean;
	stackOnMobile?: boolean;
	columns?: 1 | 2 | 3 | 4 | 5 | 6;
	columnsTablet?: 1 | 2 | 3 | 4;
	columnsMobile?: 1 | 2;
	colSpan?: 1 | 2 | 3 | 4 | 5 | 6;
	rowSpan?: 1 | 2 | 3 | 4;
	gap?: CustomSpace;
	padding?: CustomSpace;
	paddingX?: CustomSpace;
	paddingY?: CustomSpace;
	paddingTop?: CustomSpace;
	paddingBottom?: CustomSpace;
	marginTop?: CustomSpace;
	marginBottom?: CustomSpace;
	align?: CustomAlign;
	justify?: CustomJustify;
	surface?: CustomSurface;
	radius?: CustomRadius;
	border?: boolean;
	shadow?: CustomShadow;
	opacity?: number;
	hoverEffect?: CustomHoverEffect;
	bgColor?: string;
	bgGradient?: string;
	textColor?: string;
	borderColor?: string;
	maxWidth?: CustomMaxWidth;
	width?: 'auto' | 'full' | 'fit';
	minHeight?: string;
	textAlign?: CustomTextAlign;
	fontSize?: CustomFontSize;
	fontWeight?: 'normal' | 'medium' | 'semibold' | 'bold';
	fontFamily?: CustomFontFamily;
	color?: CustomColor;
	aspect?: 'auto' | '16/9' | '4/3' | '1/1' | '3/4' | '21/9' | '9/16';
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
	// Accordion / Stat / Code / Table
	accordionItems?: CustomAccordionItem[];
	value?: string;
	label?: string;
	detail?: string;
	code?: string;
	language?: string;
	headers?: string[];
	rows?: string[][];
	timelineItems?: CustomTimelineItem[];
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
	forms?: Record<string, import('./forms.js').PublicFormDefinition>;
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
	'accordion',
	'stat',
	'code_block',
	'table',
	'timeline_tree',
	'brand',
	'nav',
	'theme_toggle',
	'search_link',
	'social_links',
	'videos_feed',
	'entries_feed',
	'form'
] as const;

export const CUSTOM_CHROME_SLUGS = new Set(['_header', '_footer', '_videos', '_blog']);
export const CUSTOM_MAX_DEPTH = 8;
export const CUSTOM_MAX_NODES = 250;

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
const VALID_SHADOWS = new Set<CustomShadow>(['none', 'sm', 'md', 'lg']);
const VALID_HOVER_EFFECTS = new Set<CustomHoverEffect>(['none', 'lift', 'border', 'glow']);
const VALID_ASPECTS = new Set(['auto', '16/9', '4/3', '1/1', '3/4', '21/9', '9/16'] as const);
const VALID_TAGS = new Set(['div', 'section', 'header', 'footer', 'article', 'aside', 'nav'] as const);
const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const SAFE_COLOR_RE =
	/^(?:#[0-9a-fA-F]{3,8}|(?:rgba?|hsla?)\(\s*[\d.\s,%/-]+\)|var\(--[a-zA-Z0-9-]+\)|transparent|currentColor)$/i;
const SAFE_GRADIENT_RE = /^(?:linear|radial|conic)-gradient\(\s*[a-zA-Z0-9\s,#().%/-]+\)$/i;
const SAFE_LENGTH_RE = /^\d+(?:\.\d+)?(?:px|rem|em|vh|svh|dvh|%|vw)$/i;

const KNOWN_STYLE_KEYS = new Set([
	'direction', 'wrap', 'stackOnMobile', 'columns', 'columnsTablet', 'columnsMobile',
	'colSpan', 'rowSpan', 'gap', 'padding', 'paddingX', 'paddingY', 'paddingTop',
	'paddingBottom', 'marginTop', 'marginBottom', 'align', 'justify', 'surface',
	'radius', 'border', 'shadow', 'opacity', 'hoverEffect', 'bgColor', 'bgGradient',
	'textColor', 'borderColor', 'maxWidth', 'width', 'minHeight', 'textAlign',
	'fontSize', 'fontWeight', 'fontFamily', 'color', 'aspect', 'fit', 'fullWidth',
	'grow', 'sticky', 'hideOnMobile', 'hideOnDesktop'
]);

const KNOWN_PROP_KEYS = new Set([
	'text', 'level', 'eyebrow', 'attribution', 'items', 'ordered',
	'accordionItems', 'value', 'label', 'detail', 'code', 'language', 'headers', 'rows', 'timelineItems',
	'href', 'target', 'variant', 'icon', 'iconSize', 'src', 'alt', 'caption',
	'youtubeId', 'youtubeUrl', 'title', 'showName', 'showLogo', 'links',
	'orientation', 'useSiteNav', 'showLabels', 'source', 'sort', 'limit',
	'columns', 'layout', 'route', 'category', 'featuredOnly', 'showStats',
	'showSearch', 'showSummary', 'showDate', 'showCategory', 'emptyText',
	'formSlug', 'heading', 'subheading', 'submitLabel',
	'id', 'ariaLabel', 'tag'
]);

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

function safeColor(raw: unknown): string | undefined {
	if (typeof raw !== 'string') return undefined;
	const v = raw.trim();
	if (!v || v.length > 80) return undefined;
	if (/[;{}<>\\]|url\(|expression\(/i.test(v)) return undefined;
	return SAFE_COLOR_RE.test(v) ? v : undefined;
}

function safeGradient(raw: unknown): string | undefined {
	if (typeof raw !== 'string') return undefined;
	const v = raw.trim();
	if (!v || v.length > 240) return undefined;
	if (/[;{}<>\\]|url\(|expression\(/i.test(v)) return undefined;
	return SAFE_GRADIENT_RE.test(v) ? v : undefined;
}

function safeLength(raw: unknown): string | undefined {
	if (typeof raw !== 'string') return undefined;
	const v = raw.trim();
	return SAFE_LENGTH_RE.test(v) ? v : undefined;
}

function sanitizeStyle(raw: unknown, warnings?: string[], nodeLabel?: string): CustomNodeStyle | undefined {
	if (!raw || typeof raw !== 'object') return undefined;
	const s = raw as Record<string, unknown>;
	const out: CustomNodeStyle = {};
	if (warnings) {
		for (const key of Object.keys(s)) {
			if (!KNOWN_STYLE_KEYS.has(key)) {
				warnings.push(`Node "${nodeLabel ?? 'node'}": unknown style key "${key}" was stripped.`);
			}
		}
	}
	if (s.direction === 'row' || s.direction === 'col') out.direction = s.direction;
	if (typeof s.wrap === 'boolean') out.wrap = s.wrap;
	if (typeof s.stackOnMobile === 'boolean') out.stackOnMobile = s.stackOnMobile;
	if (typeof s.columns === 'number' && Number.isInteger(s.columns) && s.columns >= 1 && s.columns <= 6) {
		out.columns = s.columns as 1 | 2 | 3 | 4 | 5 | 6;
	}
	if (typeof s.columnsTablet === 'number' && Number.isInteger(s.columnsTablet) && s.columnsTablet >= 1 && s.columnsTablet <= 4) {
		out.columnsTablet = s.columnsTablet as 1 | 2 | 3 | 4;
	}
	if (typeof s.columnsMobile === 'number' && Number.isInteger(s.columnsMobile) && s.columnsMobile >= 1 && s.columnsMobile <= 2) {
		out.columnsMobile = s.columnsMobile as 1 | 2;
	}
	if (typeof s.colSpan === 'number' && Number.isInteger(s.colSpan) && s.colSpan >= 1 && s.colSpan <= 6) {
		out.colSpan = s.colSpan as 1 | 2 | 3 | 4 | 5 | 6;
	}
	if (typeof s.rowSpan === 'number' && Number.isInteger(s.rowSpan) && s.rowSpan >= 1 && s.rowSpan <= 4) {
		out.rowSpan = s.rowSpan as 1 | 2 | 3 | 4;
	}
	const gap = safeEnum(s.gap, VALID_SPACES);
	if (gap) out.gap = gap;
	const padding = safeEnum(s.padding, VALID_SPACES);
	if (padding) out.padding = padding;
	const paddingX = safeEnum(s.paddingX, VALID_SPACES);
	if (paddingX) out.paddingX = paddingX;
	const paddingY = safeEnum(s.paddingY, VALID_SPACES);
	if (paddingY) out.paddingY = paddingY;
	const paddingTop = safeEnum(s.paddingTop, VALID_SPACES);
	if (paddingTop) out.paddingTop = paddingTop;
	const paddingBottom = safeEnum(s.paddingBottom, VALID_SPACES);
	if (paddingBottom) out.paddingBottom = paddingBottom;
	const marginTop = safeEnum(s.marginTop, VALID_SPACES);
	if (marginTop) out.marginTop = marginTop;
	const marginBottom = safeEnum(s.marginBottom, VALID_SPACES);
	if (marginBottom) out.marginBottom = marginBottom;
	const align = safeEnum(s.align, VALID_ALIGNS);
	if (align) out.align = align;
	const justify = safeEnum(s.justify, VALID_JUSTIFY);
	if (justify) out.justify = justify;
	const surface = safeEnum(s.surface, VALID_SURFACES);
	if (surface) out.surface = surface;
	const radius = safeEnum(s.radius, VALID_RADII);
	if (radius) out.radius = radius;
	if (typeof s.border === 'boolean') out.border = s.border;
	const shadow = safeEnum(s.shadow, VALID_SHADOWS);
	if (shadow) out.shadow = shadow;
	if (typeof s.opacity === 'number' && Number.isFinite(s.opacity)) {
		out.opacity = Math.min(100, Math.max(0, Math.round(s.opacity)));
	}
	const hoverEffect = safeEnum(s.hoverEffect, VALID_HOVER_EFFECTS);
	if (hoverEffect) out.hoverEffect = hoverEffect;
	if (s.bgColor !== undefined) {
		const c = safeColor(s.bgColor);
		if (c) out.bgColor = c;
		else warnings?.push(`Node "${nodeLabel ?? 'node'}": invalid bgColor "${String(s.bgColor)}" was stripped.`);
	}
	if (s.bgGradient !== undefined) {
		const g = safeGradient(s.bgGradient);
		if (g) out.bgGradient = g;
		else warnings?.push(`Node "${nodeLabel ?? 'node'}": invalid bgGradient was stripped.`);
	}
	if (s.textColor !== undefined) {
		const c = safeColor(s.textColor);
		if (c) out.textColor = c;
		else warnings?.push(`Node "${nodeLabel ?? 'node'}": invalid textColor "${String(s.textColor)}" was stripped.`);
	}
	if (s.borderColor !== undefined) {
		const c = safeColor(s.borderColor);
		if (c) out.borderColor = c;
		else warnings?.push(`Node "${nodeLabel ?? 'node'}": invalid borderColor "${String(s.borderColor)}" was stripped.`);
	}
	const maxWidth = safeEnum(s.maxWidth, VALID_MAX_WIDTHS);
	if (maxWidth) out.maxWidth = maxWidth;
	if (s.width === 'auto' || s.width === 'full' || s.width === 'fit') out.width = s.width;
	if (s.minHeight !== undefined) {
		const len = safeLength(s.minHeight);
		if (len) out.minHeight = len;
		else warnings?.push(`Node "${nodeLabel ?? 'node'}": invalid minHeight "${String(s.minHeight)}" was stripped.`);
	}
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
	const aspect = safeEnum(s.aspect, VALID_ASPECTS);
	if (aspect) out.aspect = aspect;
	if (s.fit === 'cover' || s.fit === 'contain') out.fit = s.fit;
	if (typeof s.fullWidth === 'boolean') out.fullWidth = s.fullWidth;
	if (typeof s.grow === 'boolean') out.grow = s.grow;
	if (typeof s.sticky === 'boolean') out.sticky = s.sticky;
	if (typeof s.hideOnMobile === 'boolean') out.hideOnMobile = s.hideOnMobile;
	if (typeof s.hideOnDesktop === 'boolean') out.hideOnDesktop = s.hideOnDesktop;
	return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeProps(
	raw: unknown,
	nodeType: CustomNodeType,
	warnings?: string[],
	nodeLabel?: string
): CustomNodeProps | undefined {
	if (!raw || typeof raw !== 'object') return undefined;
	const p = raw as Record<string, unknown>;
	const out: CustomNodeProps = {};
	if (warnings) {
		for (const key of Object.keys(p)) {
			if (!KNOWN_PROP_KEYS.has(key)) {
				warnings.push(`Node "${nodeLabel ?? nodeType}": unknown prop "${key}" was stripped.`);
			}
		}
	}
	if (typeof p.text === 'string') out.text = safeStr(p.text, 4000);
	if (typeof p.formSlug === 'string') {
		(out as Record<string, unknown>).formSlug = p.formSlug
			.toLowerCase()
			.trim()
			.replace(/[^a-z0-9-]+/g, '-')
			.replace(/^-+|-+$/g, '')
			.slice(0, 64);
	}
	if (typeof p.heading === 'string') (out as Record<string, unknown>).heading = safeStr(p.heading, 160);
	if (typeof p.subheading === 'string') (out as Record<string, unknown>).subheading = safeStr(p.subheading, 400);
	if (typeof p.submitLabel === 'string') (out as Record<string, unknown>).submitLabel = safeStr(p.submitLabel, 60);
	if (p.level === 1 || p.level === 2 || p.level === 3 || p.level === 4) out.level = p.level;
	if (typeof p.eyebrow === 'string') out.eyebrow = safeStr(p.eyebrow, 120);
	if (typeof p.attribution === 'string') out.attribution = safeStr(p.attribution, 160);
	if (Array.isArray(p.items)) {
		out.items = p.items.slice(0, 30).map((it) => safeStr(it, 400)).filter(Boolean);
	}
	if (typeof p.ordered === 'boolean') out.ordered = p.ordered;
	if (Array.isArray(p.accordionItems)) {
		out.accordionItems = p.accordionItems
			.slice(0, 24)
			.filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
			.map((it) => ({
				title: safeStr(it.title, 200).trim(),
				body: safeStr(it.body, 2000).trim()
			}))
			.filter((it) => it.title);
	}
	if (typeof p.value === 'string') out.value = safeStr(p.value, 64);
	if (typeof p.label === 'string') out.label = safeStr(p.label, 120);
	if (typeof p.detail === 'string') out.detail = safeStr(p.detail, 240);
	if (typeof p.code === 'string') out.code = safeStr(p.code, 12000);
	if (typeof p.language === 'string') out.language = safeStr(p.language, 32).trim().toLowerCase();
	if (Array.isArray(p.headers)) {
		out.headers = p.headers.slice(0, 12).map((h) => safeStr(h, 120));
	}
	if (Array.isArray(p.rows)) {
		out.rows = p.rows
			.slice(0, 50)
			.filter((r): r is unknown[] => Array.isArray(r))
			.map((r) => r.slice(0, 12).map((cell) => safeStr(cell, 400)));
	}
	if (Array.isArray(p.timelineItems)) {
		out.timelineItems = p.timelineItems
			.slice(0, 30)
			.filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
			.map((it) => {
				const item: CustomTimelineItem = {
					company: safeStr(it.company, 160).trim()
				};
				if (typeof it.role === 'string' && it.role.trim()) item.role = safeStr(it.role, 160).trim();
				if (typeof it.period === 'string' && it.period.trim()) item.period = safeStr(it.period, 80).trim();
				if (typeof it.location === 'string' && it.location.trim()) item.location = safeStr(it.location, 120).trim();
				if (typeof it.badge === 'string' && it.badge.trim()) item.badge = safeStr(it.badge, 48).trim();
				if (typeof it.description === 'string' && it.description.trim()) item.description = safeStr(it.description, 1000).trim();
				if (Array.isArray(it.bullets)) {
					item.bullets = it.bullets.slice(0, 12).map((b) => safeStr(b, 400).trim()).filter(Boolean);
				}
				if (Array.isArray(it.children)) {
					item.children = it.children
						.slice(0, 15)
						.filter((ch): ch is Record<string, unknown> => Boolean(ch && typeof ch === 'object'))
						.map((ch) => {
							const child: CustomTimelineChild = {
								title: safeStr(ch.title, 160).trim()
							};
							if (typeof ch.period === 'string' && ch.period.trim()) child.period = safeStr(ch.period, 80).trim();
							if (typeof ch.location === 'string' && ch.location.trim()) child.location = safeStr(ch.location, 120).trim();
							if (typeof ch.description === 'string' && ch.description.trim()) child.description = safeStr(ch.description, 800).trim();
							if (Array.isArray(ch.bullets)) {
								child.bullets = ch.bullets.slice(0, 10).map((b) => safeStr(b, 400).trim()).filter(Boolean);
							}
							return child;
						})
						.filter((ch) => ch.title);
				}
				return item;
			})
			.filter((it) => it.company);
	}
	if (typeof p.href === 'string') {
		const cleanedHref = safeUrl(p.href, true);
		if (!cleanedHref && p.href.trim()) {
			warnings?.push(`Node "${nodeLabel ?? nodeType}": invalid href "${p.href.trim().slice(0, 60)}" was stripped (use /, #, https://, http://, or mailto:).`);
		}
		out.href = cleanedHref;
	}
	if (p.target === '_self' || p.target === '_blank') out.target = p.target;
	const variant = safeEnum(p.variant, VALID_BTN_VARIANTS);
	if (variant) out.variant = variant;
	if (typeof p.icon === 'string') out.icon = safeStr(p.icon, 40).trim().toLowerCase();
	if (typeof p.iconSize === 'number' && Number.isFinite(p.iconSize)) {
		out.iconSize = Math.min(64, Math.max(12, Math.round(p.iconSize)));
	}
	if (typeof p.src === 'string') {
		const cleanedSrc = safeUrl(p.src, false);
		if (!cleanedSrc && p.src.trim()) {
			warnings?.push(`Node "${nodeLabel ?? nodeType}": invalid src "${p.src.trim().slice(0, 60)}" was stripped (use / or https://).`);
		}
		out.src = cleanedSrc;
	}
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
			.map((it) => {
				const href = safeUrl(it.href, true);
				if (!href && typeof it.href === 'string' && it.href.trim()) {
					warnings?.push(`Node "${nodeLabel ?? nodeType}": invalid nav link href "${it.href.trim().slice(0, 60)}" was stripped.`);
				}
				return {
					label: safeStr(it.label, 64).trim(),
					href
				};
			})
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
	if ((nodeType === 'button' || nodeType === 'link') && !out.href) {
		warnings?.push(`Node "${nodeLabel ?? nodeType}": missing or invalid href on ${nodeType}.`);
	}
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
			const nodeId = safeStr(obj.id, 64).trim() || makeNodeId('node');
			const node: CustomNode = {
				id: nodeId,
				type
			};
			const props = sanitizeProps(obj.props, type, warnings, nodeId);
			if (props) node.props = props;
			const style = sanitizeStyle(obj.style, warnings, nodeId);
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
		content: ['heading', 'text', 'eyebrow', 'badge', 'button', 'link', 'list', 'image', 'icon', 'embed', 'quote', 'accordion', 'stat', 'code_block', 'table', 'timeline_tree'],
		chrome: ['brand', 'nav', 'theme_toggle', 'search_link', 'social_links'],
		liveData: ['videos_feed', 'entries_feed']
	},
	styleTokens: {
		direction: ['row', 'col'],
		wrap: 'boolean',
		stackOnMobile: 'boolean (default true for rows)',
		columns: '1..6',
		columnsTablet: '1..4',
		columnsMobile: '1..2',
		colSpan: '1..6',
		rowSpan: '1..4',
		gap: ['none', 'xs', 'sm', 'md', 'lg', 'xl'],
		padding: ['none', 'xs', 'sm', 'md', 'lg', 'xl'],
		paddingX: ['none', 'xs', 'sm', 'md', 'lg', 'xl'],
		paddingY: ['none', 'xs', 'sm', 'md', 'lg', 'xl'],
		paddingTop: ['none', 'xs', 'sm', 'md', 'lg', 'xl'],
		paddingBottom: ['none', 'xs', 'sm', 'md', 'lg', 'xl'],
		marginTop: ['none', 'xs', 'sm', 'md', 'lg', 'xl'],
		marginBottom: ['none', 'xs', 'sm', 'md', 'lg', 'xl'],
		align: ['start', 'center', 'end', 'stretch'],
		justify: ['start', 'center', 'end', 'between', 'around'],
		surface: ['none', 'default', 'muted', 'elevated', 'accent', 'outline'],
		radius: ['none', 'sm', 'md', 'lg', 'full'],
		border: 'boolean',
		shadow: ['none', 'sm', 'md', 'lg'],
		opacity: '0..100',
		hoverEffect: ['none', 'lift', 'border', 'glow'],
		bgColor: 'hex / rgb / rgba / hsl / var(--token)',
		bgGradient: 'linear-gradient(...) / radial-gradient(...)',
		textColor: 'hex / rgb / rgba / hsl / var(--token)',
		borderColor: 'hex / rgb / rgba / hsl / var(--token)',
		maxWidth: ['none', 'sm', 'md', 'lg', 'xl', '2xl', 'full'],
		width: ['auto', 'full', 'fit'],
		minHeight: 'CSS length (px, rem, vh, svh, %)',
		textAlign: ['left', 'center', 'right'],
		fontSize: ['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', 'display'],
		fontWeight: ['normal', 'medium', 'semibold', 'bold'],
		fontFamily: ['sans', 'serif', 'mono'],
		color: ['default', 'muted', 'accent', 'inverse'],
		aspect: ['auto', '16/9', '4/3', '1/1', '3/4', '21/9', '9/16'],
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
