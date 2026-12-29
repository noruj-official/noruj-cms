export type BrandLogoVariant = 'f' | 'n';
export type BrandLogoTone = 'dark' | 'accent';
export type BrandLogoMode = 'monogram' | 'image' | 'both';

export interface SiteContentLink {
	label: string;
	href: string;
}

export interface SiteContentHighlight {
	title: string;
	detail: string;
}

export interface SiteContentVideoEra {
	from: string;
	title: string;
	note: string;
}

export interface SiteContentBrand {
	name: string;
	shortName: string;
	tagline: string;
	logoUrl: string;
	logoDarkUrl: string;
	logoAlt: string;
	logoVariant: BrandLogoVariant;
	logoTone: BrandLogoTone;
	logoMode: BrandLogoMode;
	faviconUrl: string;
	ogImageUrl: string;
}

export interface SiteContentSeo {
	title: string;
	titleTemplate: string;
	description: string;
	author: string;
	siteUrl: string;
	securityEmail: string;
	robotsAllow: boolean;
	locale: string;
	language: string;
	currency: string;
	currencySymbol: string;
	securityExpires: string;
	preferredLanguages: string;
	agentBridgeEnabled: boolean;
}

export interface SiteContentSocial {
	github: string;
	linkedin: string;
	youtube: string;
	x: string;
	email: string;
	website: string;
	rssEnabled: boolean;
}

export type HeaderVariant =
	| 'classic'
	| 'glass-pill'
	| 'rounded-bar'
	| 'overlay-fluted'
	| 'floating-island'
	| 'minimal-split';

export interface HeaderVariantMeta {
	id: HeaderVariant;
	name: string;
	reference: string;
	description: string;
}

export const HEADER_VARIANTS: HeaderVariantMeta[] = [
	{
		id: 'classic',
		name: 'Classic',
		reference: 'Default',
		description: 'Clean full-width sticky bar with brand left, centered links, CTA, and theme toggle.'
	},
	{
		id: 'glass-pill',
		name: 'Glass Pill',
		reference: 'Frosted',
		description: 'Translucent frosted glass nav capsule with actions and segmented light/dark toggle.'
	},
	{
		id: 'rounded-bar',
		name: 'Rounded Bar',
		reference: 'Elevated',
		description: 'Full-width elevated bar with rounded bottom corners, right-aligned links, and solid pill CTA.'
	},
	{
		id: 'overlay-fluted',
		name: 'Overlay Bar',
		reference: 'Transparent',
		description: 'Clean transparent overlay layout with right-aligned links and rounded pill CTA.'
	},
	{
		id: 'floating-island',
		name: 'Floating Island',
		reference: 'Capsule',
		description: 'Compact centered floating capsule with dual outlined and solid action buttons.'
	},
	{
		id: 'minimal-split',
		name: 'Minimal Split',
		reference: '3-Zone',
		description: 'Spacious three-zone minimal bar with centered muted links, quiet link, and solid CTA.'
	}
];

export const VALID_HEADER_VARIANTS = new Set<HeaderVariant>(HEADER_VARIANTS.map((v) => v.id));

export interface SiteContentHeader {
	variant: HeaderVariant;
	showSearch: boolean;
	showThemeToggle: boolean;
	showBorder: boolean;
	sticky: boolean;
	ctaLabel: string;
	ctaHref: string;
	secondaryLabel: string;
	secondaryHref: string;
	announcementEnabled: boolean;
	announcementText: string;
	announcementHref: string;
}

export type FooterVariant =
	| 'classic'
	| 'brand-3col'
	| 'editorial-watermark'
	| 'sitemap-6col'
	| 'brand-4col'
	| 'brand-4col-boxed'
	| 'minimal-split-grid';

export interface FooterVariantMeta {
	id: FooterVariant;
	name: string;
	reference: string;
	description: string;
}

export const FOOTER_VARIANTS: FooterVariantMeta[] = [
	{
		id: 'classic',
		name: 'Classic',
		reference: 'Default',
		description: 'Compact single-row footer with copyright, tagline, social links, and custom links.'
	},
	{
		id: 'brand-3col',
		name: 'Brand + 3 Columns',
		reference: '3-Col',
		description: 'Left brand mark, tagline, and soft icon buttons paired with three clean link columns.'
	},
	{
		id: 'editorial-watermark',
		name: 'Editorial Watermark',
		reference: 'Serif',
		description: 'Four serif link columns with divider, monogram, copyright, and oversized subtle wordmark.'
	},
	{
		id: 'sitemap-6col',
		name: 'Sitemap Grid',
		reference: '6-Col',
		description: 'Full-width brand row, six-column organized sitemap, and bottom bar with social icons.'
	},
	{
		id: 'brand-4col',
		name: 'Brand + 4 Columns',
		reference: '4-Col',
		description: 'Split brand column with inline icons, four link columns, and bottom split bar.'
	},
	{
		id: 'brand-4col-boxed',
		name: 'Boxed Social Grid',
		reference: 'Boxed',
		description: 'Brand bio with bordered square social buttons, four link columns, and bottom bar.'
	},
	{
		id: 'minimal-split-grid',
		name: 'High-Contrast Split',
		reference: 'Split',
		description: 'Bold brand column with solid social tiles, four uppercase columns, and quiet copyright.'
	}
];

export const VALID_FOOTER_VARIANTS = new Set<FooterVariant>(FOOTER_VARIANTS.map((v) => v.id));

export interface SiteContentFooter {
	variant: FooterVariant;
	tagline: string;
	copyright: string;
	rightNote: string;
	showSocial: boolean;
	showTopBorder: boolean;
	links: SiteContentLink[];
}

export interface SiteContentHome {
	eyebrow: string;
	headline: string;
	subtitle: string;
	primaryCtaLabel: string;
	primaryCtaHref: string;
	secondaryCtaLabel: string;
	secondaryCtaHref: string;
	startHereTitle: string;
	startHereHref: string;
	startHereNote: string;
	featuredHeading: string;
	latestHeading: string;
	videosHeading: string;
}

export interface SiteContentAbout {
	eyebrow: string;
	headline: string;
	intro: string;
	paragraphs: string[];
	role: string;
	location: string;
	availability: string;
	highlights: SiteContentHighlight[];
	contactHeading: string;
	contactText: string;
}

export interface SiteContentVideos {
	eyebrow: string;
	headline: string;
	subtitle: string;
	diaryStart: string;
	eras: SiteContentVideoEra[];
}

export interface SiteContentLab {
	eyebrow: string;
	headline: string;
	subtitle: string;
	emptyText: string;
}

export interface SiteContent {
	brand: SiteContentBrand;
	seo: SiteContentSeo;
	social: SiteContentSocial;
	header: SiteContentHeader;
	footer: SiteContentFooter;
	home: SiteContentHome;
	about: SiteContentAbout;
	videos: SiteContentVideos;
	lab: SiteContentLab;
}

export const DEFAULT_SITE_CONTENT: SiteContent = {
	brand: {
		name: 'Noruj CMS',
		shortName: 'Noruj',
		tagline: 'Build. Track. Publish.',
		logoUrl: '',
		logoDarkUrl: '',
		logoAlt: '',
		logoVariant: 'n',
		logoTone: 'accent',
		logoMode: 'monogram',
		faviconUrl: '/favicon.svg',
		ogImageUrl: ''
	},
	seo: {
		title: 'Noruj CMS - Open-Source Workspace & Public Site',
		titleTemplate: '{title} · {name}',
		description:
			'A fast, edge-native personal workspace, project tracker, and public publishing site built on Cloudflare Workers and SvelteKit.',
		author: '',
		siteUrl: '',
		securityEmail: '',
		robotsAllow: true,
		locale: 'en-IN',
		language: 'en-in',
		currency: 'INR',
		currencySymbol: '₹',
		securityExpires: '',
		preferredLanguages: 'en',
		agentBridgeEnabled: false
	},
	social: {
		github: '',
		linkedin: '',
		youtube: '',
		x: '',
		email: '',
		website: '',
		rssEnabled: true
	},
	header: {
		variant: 'classic',
		showSearch: false,
		showThemeToggle: true,
		showBorder: true,
		sticky: true,
		ctaLabel: '',
		ctaHref: '',
		secondaryLabel: '',
		secondaryHref: '',
		announcementEnabled: false,
		announcementText: '',
		announcementHref: ''
	},
	footer: {
		variant: 'classic',
		tagline: 'Build. Track. Publish.',
		copyright: '',
		rightNote: '',
		showSocial: true,
		showTopBorder: true,
		links: []
	},
	home: {
		eyebrow: 'Independent workspace & lab',
		headline: 'Build. Track. Publish.',
		subtitle: 'Documenting projects, experiments, and practical discoveries in public.',
		primaryCtaLabel: 'Explore the lab',
		primaryCtaHref: '/lab',
		secondaryCtaLabel: 'Watch videos',
		secondaryCtaHref: '/videos',
		startHereTitle: 'Welcome - start here',
		startHereHref: '',
		startHereNote: 'Configure this link in the CMS under Site settings.',
		featuredHeading: 'Featured',
		latestHeading: 'From the lab',
		videosHeading: 'Latest videos'
	},
	about: {
		eyebrow: 'About',
		headline: 'Builder & curious mind.',
		intro: 'Sharing notes, experiments, and ongoing work in public.',
		paragraphs: [],
		role: '',
		location: '',
		availability: '',
		highlights: [],
		contactHeading: 'Get in Touch',
		contactText: 'Have a question about an experiment or collaboration? Reach out via the links below.'
	},
	videos: {
		eyebrow: 'YouTube',
		headline: 'Videos.',
		subtitle: 'Builds, walkthroughs, and notes published on YouTube.',
		diaryStart: '',
		eras: []
	},
	lab: {
		eyebrow: 'Lab',
		headline: 'Builds & field notes.',
		subtitle: 'Experiments, teardowns, and practical notes along the way.',
		emptyText: 'No published entries yet.'
	}
};

const LOGO_VARIANTS = new Set<BrandLogoVariant>(['f', 'n']);
const LOGO_TONES = new Set<BrandLogoTone>(['dark', 'accent']);
const LOGO_MODES = new Set<BrandLogoMode>(['monogram', 'image', 'both']);
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeText(value: unknown, fallback: string, maxLen: number): string {
	if (typeof value !== 'string') return fallback;
	return value
		.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
		.trim()
		.slice(0, maxLen);
}

function sanitizeBool(value: unknown, fallback: boolean): boolean {
	return typeof value === 'boolean' ? value : fallback;
}

function sanitizeEnum<T extends string>(value: unknown, allowed: Set<T>, fallback: T): T {
	return typeof value === 'string' && allowed.has(value as T) ? (value as T) : fallback;
}

function sanitizeEmail(value: unknown, fallback = ''): string {
	if (typeof value !== 'string') return fallback;
	const cleaned = value.trim().slice(0, 200);
	if (!cleaned) return '';
	return EMAIL_RE.test(cleaned) ? cleaned : '';
}

/**
 * Strictly validates URLs for CMS-managed site content.
 * Allows only `https://`, `http://`, or relative `/` paths (excluding protocol-relative `//`).
 * Rejects `javascript:`, `vbscript:`, `data:`, and malformed URLs.
 */
export function sanitizeSiteUrl(value: unknown, fallback = ''): string {
	if (typeof value !== 'string') return fallback;
	const cleaned = value
		.replace(/[\u0000-\u001f\u007f]/g, '')
		.trim()
		.slice(0, 1000);
	if (!cleaned) return '';
	if (cleaned.startsWith('//') || cleaned.startsWith('\\')) return '';
	if (cleaned.startsWith('/')) return cleaned;
	try {
		const parsed = new URL(cleaned);
		if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
			return cleaned;
		}
		return '';
	} catch {
		return '';
	}
}

function sanitizeLinks(value: unknown, fallback: SiteContentLink[]): SiteContentLink[] {
	if (!Array.isArray(value)) return fallback.map((item) => ({ ...item }));
	const out: SiteContentLink[] = [];
	for (const raw of value.slice(0, 16)) {
		if (!isRecord(raw)) continue;
		const label = sanitizeText(raw.label, '', 80);
		const href = sanitizeSiteUrl(raw.href, '');
		if (label && href) {
			out.push({ label, href });
		}
	}
	return out;
}

function sanitizeParagraphs(value: unknown, fallback: string[]): string[] {
	if (!Array.isArray(value)) return [...fallback];
	const out: string[] = [];
	for (const raw of value.slice(0, 12)) {
		const text = sanitizeText(raw, '', 1500);
		if (text) out.push(text);
	}
	return out;
}

function sanitizeHighlights(value: unknown, fallback: SiteContentHighlight[]): SiteContentHighlight[] {
	if (!Array.isArray(value)) return fallback.map((item) => ({ ...item }));
	const out: SiteContentHighlight[] = [];
	for (const raw of value.slice(0, 12)) {
		if (!isRecord(raw)) continue;
		const title = sanitizeText(raw.title, '', 120);
		const detail = sanitizeText(raw.detail, '', 600);
		if (title || detail) {
			out.push({ title, detail });
		}
	}
	return out;
}

function sanitizeVideoEras(value: unknown, fallback: SiteContentVideoEra[]): SiteContentVideoEra[] {
	if (!Array.isArray(value)) return fallback.map((item) => ({ ...item }));
	const out: SiteContentVideoEra[] = [];
	for (const raw of value.slice(0, 12)) {
		if (!isRecord(raw)) continue;
		const from = sanitizeText(raw.from, '', 32);
		const title = sanitizeText(raw.title, '', 120);
		const note = sanitizeText(raw.note, '', 400);
		if (title) {
			out.push({ from, title, note });
		}
	}
	return out;
}

/**
 * Merges arbitrary untrusted JSON input with `DEFAULT_SITE_CONTENT` and sanitizes every field.
 */
export function sanitizeSiteContent(input: unknown): SiteContent {
	const src = isRecord(input) ? input : {};
	const brandSrc = isRecord(src.brand) ? src.brand : {};
	const seoSrc = isRecord(src.seo) ? src.seo : {};
	const socialSrc = isRecord(src.social) ? src.social : {};
	const headerSrc = isRecord(src.header) ? src.header : {};
	const footerSrc = isRecord(src.footer) ? src.footer : {};
	const homeSrc = isRecord(src.home) ? src.home : {};
	const aboutSrc = isRecord(src.about) ? src.about : {};
	const videosSrc = isRecord(src.videos) ? src.videos : {};
	const labSrc = isRecord(src.lab) ? src.lab : {};
	const d = DEFAULT_SITE_CONTENT;

	return {
		brand: {
			name: sanitizeText(brandSrc.name, d.brand.name, 80) || d.brand.name,
			shortName: sanitizeText(brandSrc.shortName, d.brand.shortName, 40),
			tagline: sanitizeText(brandSrc.tagline, d.brand.tagline, 160),
			logoUrl: sanitizeSiteUrl(brandSrc.logoUrl, d.brand.logoUrl),
			logoDarkUrl: sanitizeSiteUrl(brandSrc.logoDarkUrl, d.brand.logoDarkUrl),
			logoAlt: sanitizeText(brandSrc.logoAlt, d.brand.logoAlt, 120),
			logoVariant: sanitizeEnum(brandSrc.logoVariant, LOGO_VARIANTS, d.brand.logoVariant),
			logoTone: sanitizeEnum(brandSrc.logoTone, LOGO_TONES, d.brand.logoTone),
			logoMode: sanitizeEnum(brandSrc.logoMode, LOGO_MODES, d.brand.logoMode),
			faviconUrl: sanitizeSiteUrl(brandSrc.faviconUrl, d.brand.faviconUrl),
			ogImageUrl: sanitizeSiteUrl(brandSrc.ogImageUrl, d.brand.ogImageUrl)
		},
		seo: {
			title: sanitizeText(seoSrc.title, d.seo.title, 160),
			titleTemplate: sanitizeText(seoSrc.titleTemplate, d.seo.titleTemplate, 80),
			description: sanitizeText(seoSrc.description, d.seo.description, 320),
			author: sanitizeText(seoSrc.author, d.seo.author, 100),
			siteUrl: sanitizeSiteUrl(seoSrc.siteUrl, d.seo.siteUrl),
			securityEmail: sanitizeEmail(seoSrc.securityEmail, d.seo.securityEmail),
			robotsAllow: sanitizeBool(seoSrc.robotsAllow, d.seo.robotsAllow),
			locale: sanitizeText(seoSrc.locale, d.seo.locale, 32) || d.seo.locale,
			language: sanitizeText(seoSrc.language, d.seo.language, 32) || d.seo.language,
			currency: sanitizeText(seoSrc.currency, d.seo.currency, 8) || d.seo.currency,
			currencySymbol:
				sanitizeText(seoSrc.currencySymbol, d.seo.currencySymbol, 8) || d.seo.currencySymbol,
			securityExpires: sanitizeText(seoSrc.securityExpires, d.seo.securityExpires, 64),
			preferredLanguages:
				sanitizeText(seoSrc.preferredLanguages, d.seo.preferredLanguages, 64) ||
				d.seo.preferredLanguages,
			agentBridgeEnabled: sanitizeBool(seoSrc.agentBridgeEnabled, d.seo.agentBridgeEnabled)
		},
		social: {
			github: sanitizeSiteUrl(socialSrc.github, d.social.github),
			linkedin: sanitizeSiteUrl(socialSrc.linkedin, d.social.linkedin),
			youtube: sanitizeSiteUrl(socialSrc.youtube, d.social.youtube),
			x: sanitizeSiteUrl(socialSrc.x, d.social.x),
			email: sanitizeEmail(socialSrc.email, d.social.email),
			website: sanitizeSiteUrl(socialSrc.website, d.social.website),
			rssEnabled: sanitizeBool(socialSrc.rssEnabled, d.social.rssEnabled)
		},
		header: {
			variant: sanitizeEnum(headerSrc.variant, VALID_HEADER_VARIANTS, d.header.variant),
			showSearch: sanitizeBool(headerSrc.showSearch, d.header.showSearch),
			showThemeToggle: sanitizeBool(headerSrc.showThemeToggle, d.header.showThemeToggle),
			showBorder: sanitizeBool(headerSrc.showBorder, d.header.showBorder),
			sticky: sanitizeBool(headerSrc.sticky, d.header.sticky),
			ctaLabel: sanitizeText(headerSrc.ctaLabel, d.header.ctaLabel, 60),
			ctaHref: sanitizeSiteUrl(headerSrc.ctaHref, d.header.ctaHref),
			secondaryLabel: sanitizeText(headerSrc.secondaryLabel, d.header.secondaryLabel, 60),
			secondaryHref: sanitizeSiteUrl(headerSrc.secondaryHref, d.header.secondaryHref),
			announcementEnabled: sanitizeBool(headerSrc.announcementEnabled, d.header.announcementEnabled),
			announcementText: sanitizeText(headerSrc.announcementText, d.header.announcementText, 240),
			announcementHref: sanitizeSiteUrl(headerSrc.announcementHref, d.header.announcementHref)
		},
		footer: {
			variant: sanitizeEnum(footerSrc.variant, VALID_FOOTER_VARIANTS, d.footer.variant),
			tagline: sanitizeText(footerSrc.tagline, d.footer.tagline, 200),
			copyright: sanitizeText(footerSrc.copyright, d.footer.copyright, 200),
			rightNote: sanitizeText(footerSrc.rightNote, d.footer.rightNote, 120),
			showSocial: sanitizeBool(footerSrc.showSocial, d.footer.showSocial),
			showTopBorder: sanitizeBool(footerSrc.showTopBorder, d.footer.showTopBorder),
			links: sanitizeLinks(footerSrc.links, d.footer.links)
		},
		home: {
			eyebrow: sanitizeText(homeSrc.eyebrow, d.home.eyebrow, 100),
			headline: sanitizeText(homeSrc.headline, d.home.headline, 160),
			subtitle: sanitizeText(homeSrc.subtitle, d.home.subtitle, 400),
			primaryCtaLabel: sanitizeText(homeSrc.primaryCtaLabel, d.home.primaryCtaLabel, 60),
			primaryCtaHref: sanitizeSiteUrl(homeSrc.primaryCtaHref, d.home.primaryCtaHref),
			secondaryCtaLabel: sanitizeText(homeSrc.secondaryCtaLabel, d.home.secondaryCtaLabel, 60),
			secondaryCtaHref: sanitizeSiteUrl(homeSrc.secondaryCtaHref, d.home.secondaryCtaHref),
			startHereTitle: sanitizeText(homeSrc.startHereTitle, d.home.startHereTitle, 140),
			startHereHref: sanitizeSiteUrl(homeSrc.startHereHref, d.home.startHereHref),
			startHereNote: sanitizeText(homeSrc.startHereNote, d.home.startHereNote, 300),
			featuredHeading: sanitizeText(homeSrc.featuredHeading, d.home.featuredHeading, 80),
			latestHeading: sanitizeText(homeSrc.latestHeading, d.home.latestHeading, 80),
			videosHeading: sanitizeText(homeSrc.videosHeading, d.home.videosHeading, 80)
		},
		about: {
			eyebrow: sanitizeText(aboutSrc.eyebrow, d.about.eyebrow, 100),
			headline: sanitizeText(aboutSrc.headline, d.about.headline, 160),
			intro: sanitizeText(aboutSrc.intro, d.about.intro, 400),
			paragraphs: sanitizeParagraphs(aboutSrc.paragraphs, d.about.paragraphs),
			role: sanitizeText(aboutSrc.role, d.about.role, 120),
			location: sanitizeText(aboutSrc.location, d.about.location, 120),
			availability: sanitizeText(aboutSrc.availability, d.about.availability, 120),
			highlights: sanitizeHighlights(aboutSrc.highlights, d.about.highlights),
			contactHeading: sanitizeText(aboutSrc.contactHeading, d.about.contactHeading, 120),
			contactText: sanitizeText(aboutSrc.contactText, d.about.contactText, 400)
		},
		videos: {
			eyebrow: sanitizeText(videosSrc.eyebrow, d.videos.eyebrow, 100),
			headline: sanitizeText(videosSrc.headline, d.videos.headline, 160),
			subtitle: sanitizeText(videosSrc.subtitle, d.videos.subtitle, 400),
			diaryStart: sanitizeText(videosSrc.diaryStart, d.videos.diaryStart, 32),
			eras: sanitizeVideoEras(videosSrc.eras, d.videos.eras)
		},
		lab: {
			eyebrow: sanitizeText(labSrc.eyebrow, d.lab.eyebrow, 100),
			headline: sanitizeText(labSrc.headline, d.lab.headline, 160),
			subtitle: sanitizeText(labSrc.subtitle, d.lab.subtitle, 400),
			emptyText: sanitizeText(labSrc.emptyText, d.lab.emptyText, 200)
		}
	};
}

export function cloneDefaultSiteContent(): SiteContent {
	return sanitizeSiteContent({});
}
