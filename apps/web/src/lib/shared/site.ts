export const SITE = {
	name: "Noruj CMS",
	tagline: "Build. Track. Publish.",
	title: "Noruj CMS — Open-Source Workspace & Public Site",
	description:
		"A fast, edge-native personal workspace, project tracker, and public publishing site built on Cloudflare Workers and SvelteKit.",
	author: "Your Name",
	url: "https://example.com",
} as const;

export const YOUTUBE_CHANNEL_HANDLE = "@your-channel";

export const SOCIAL = {
	github: "https://github.com/your-username",
	linkedin: "https://www.linkedin.com/in/your-username/",
	youtube: `https://www.youtube.com/${YOUTUBE_CHANNEL_HANDLE}`,
} as const;

export const DIARY_START = "2026-01-01";

export const VIDEO_ERAS = [
	{
		from: DIARY_START,
		title: "Recent videos",
		note: "Experiments, tutorials, and build logs.",
	},
	{
		from: "2020-01-01",
		title: "Earlier archive",
		note: "Older walkthroughs and foundational notes.",
	},
] as const;

export const START_HERE = {
	title: "Welcome — start here",
	href: "https://www.youtube.com/",
	note: "Replace this link in src/lib/shared/site.ts",
} as const;

export interface CategoryItem {
	id: string;
	label: string;
	short: string;
	icon: string;
	sortOrder: number;
}

export interface TaxonomyLabels {
	singular: string;
	plural: string;
}

export const DEFAULT_TAXONOMY_LABELS: TaxonomyLabels = {
	singular: "Category",
	plural: "Categories",
};

export type LabCategory = string;

export const NAV_LINKS = [
	{ href: "/", label: "Home" },
	{ href: "/lab", label: "Lab" },
	{ href: "/videos", label: "Videos" },
	{ href: "/about", label: "About" },
] as const;

export type BrandLogoVariant = "f" | "n";
export type BrandLogoTone = "dark" | "accent";
export type BrandLogoMode = "monogram" | "image" | "both";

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

export interface SiteContentHeader {
	showSearch: boolean;
	ctaLabel: string;
	ctaHref: string;
	announcementEnabled: boolean;
	announcementText: string;
	announcementHref: string;
}

export interface SiteContentFooter {
	tagline: string;
	copyright: string;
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
		name: SITE.name,
		shortName: "Noruj",
		tagline: SITE.tagline,
		logoUrl: "",
		logoDarkUrl: "",
		logoAlt: "",
		logoVariant: "n",
		logoTone: "accent",
		logoMode: "monogram",
		faviconUrl: "/favicon.svg",
		ogImageUrl: "",
	},
	seo: {
		title: SITE.title,
		titleTemplate: "{title} · {name}",
		description: SITE.description,
		author: SITE.author,
		siteUrl: SITE.url,
		securityEmail: "",
		robotsAllow: true,
	},
	social: {
		github: "",
		linkedin: "",
		youtube: "",
		x: "",
		email: "",
		website: "",
		rssEnabled: true,
	},
	header: {
		showSearch: false,
		ctaLabel: "",
		ctaHref: "",
		announcementEnabled: false,
		announcementText: "",
		announcementHref: "",
	},
	footer: {
		tagline: SITE.tagline,
		copyright: "",
		links: [],
	},
	home: {
		eyebrow: "Independent workspace & lab",
		headline: SITE.tagline,
		subtitle: "Documenting projects, experiments, and practical discoveries in public.",
		primaryCtaLabel: "Explore the lab",
		primaryCtaHref: "/lab",
		secondaryCtaLabel: "Watch videos",
		secondaryCtaHref: "/videos",
		startHereTitle: START_HERE.title,
		startHereHref: START_HERE.href,
		startHereNote: START_HERE.note,
		featuredHeading: "Featured",
		latestHeading: "From the lab",
		videosHeading: "Latest videos",
	},
	about: {
		eyebrow: "About",
		headline: "Builder & curious mind.",
		intro: "Sharing notes, experiments, and ongoing work in public.",
		paragraphs: [],
		role: "",
		location: "",
		availability: "",
		highlights: [],
		contactHeading: "Get in Touch",
		contactText: "Have a question about an experiment or collaboration? Reach out via the links below.",
	},
	videos: {
		eyebrow: "YouTube",
		headline: "Videos.",
		subtitle: "Builds, walkthroughs, and notes published on YouTube.",
		diaryStart: DIARY_START,
		eras: VIDEO_ERAS.map((era) => ({ ...era })),
	},
	lab: {
		eyebrow: "Lab",
		headline: "Builds & field notes.",
		subtitle: "Experiments, teardowns, and practical notes along the way.",
		emptyText: "No published entries yet.",
	},
};

const LOGO_VARIANTS = new Set<BrandLogoVariant>(["f", "n"]);
const LOGO_TONES = new Set<BrandLogoTone>(["dark", "accent"]);
const LOGO_MODES = new Set<BrandLogoMode>(["monogram", "image", "both"]);
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sanitizeText(value: unknown, fallback: string, maxLen: number): string {
	if (typeof value !== "string") return fallback;
	return value
		.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
		.trim()
		.slice(0, maxLen);
}

function sanitizeBool(value: unknown, fallback: boolean): boolean {
	return typeof value === "boolean" ? value : fallback;
}

function sanitizeEnum<T extends string>(value: unknown, allowed: Set<T>, fallback: T): T {
	return typeof value === "string" && allowed.has(value as T) ? (value as T) : fallback;
}

function sanitizeEmail(value: unknown, fallback = ""): string {
	if (typeof value !== "string") return fallback;
	const cleaned = value.trim().slice(0, 200);
	if (!cleaned) return "";
	return EMAIL_RE.test(cleaned) ? cleaned : "";
}

export function sanitizeSiteUrl(value: unknown, fallback = ""): string {
	if (typeof value !== "string") return fallback;
	const cleaned = value
		.replace(/[\u0000-\u001f\u007f]/g, "")
		.trim()
		.slice(0, 1000);
	if (!cleaned) return "";
	if (cleaned.startsWith("//") || cleaned.startsWith("\\")) return "";
	if (cleaned.startsWith("/")) return cleaned;
	try {
		const parsed = new URL(cleaned);
		if (parsed.protocol === "https:" || parsed.protocol === "http:") {
			return cleaned;
		}
		return "";
	} catch {
		return "";
	}
}

function sanitizeLinks(value: unknown, fallback: SiteContentLink[]): SiteContentLink[] {
	if (!Array.isArray(value)) return fallback.map((item) => ({ ...item }));
	const out: SiteContentLink[] = [];
	for (const raw of value.slice(0, 16)) {
		if (!isRecord(raw)) continue;
		const label = sanitizeText(raw.label, "", 80);
		const href = sanitizeSiteUrl(raw.href, "");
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
		const text = sanitizeText(raw, "", 1500);
		if (text) out.push(text);
	}
	return out;
}

function sanitizeHighlights(value: unknown, fallback: SiteContentHighlight[]): SiteContentHighlight[] {
	if (!Array.isArray(value)) return fallback.map((item) => ({ ...item }));
	const out: SiteContentHighlight[] = [];
	for (const raw of value.slice(0, 12)) {
		if (!isRecord(raw)) continue;
		const title = sanitizeText(raw.title, "", 120);
		const detail = sanitizeText(raw.detail, "", 600);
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
		const from = sanitizeText(raw.from, "", 32);
		const title = sanitizeText(raw.title, "", 120);
		const note = sanitizeText(raw.note, "", 400);
		if (title) {
			out.push({ from, title, note });
		}
	}
	return out;
}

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
			ogImageUrl: sanitizeSiteUrl(brandSrc.ogImageUrl, d.brand.ogImageUrl),
		},
		seo: {
			title: sanitizeText(seoSrc.title, d.seo.title, 160),
			titleTemplate: sanitizeText(seoSrc.titleTemplate, d.seo.titleTemplate, 80),
			description: sanitizeText(seoSrc.description, d.seo.description, 320),
			author: sanitizeText(seoSrc.author, d.seo.author, 100),
			siteUrl: sanitizeSiteUrl(seoSrc.siteUrl, d.seo.siteUrl),
			securityEmail: sanitizeEmail(seoSrc.securityEmail, d.seo.securityEmail),
			robotsAllow: sanitizeBool(seoSrc.robotsAllow, d.seo.robotsAllow),
		},
		social: {
			github: sanitizeSiteUrl(socialSrc.github, d.social.github),
			linkedin: sanitizeSiteUrl(socialSrc.linkedin, d.social.linkedin),
			youtube: sanitizeSiteUrl(socialSrc.youtube, d.social.youtube),
			x: sanitizeSiteUrl(socialSrc.x, d.social.x),
			email: sanitizeEmail(socialSrc.email, d.social.email),
			website: sanitizeSiteUrl(socialSrc.website, d.social.website),
			rssEnabled: sanitizeBool(socialSrc.rssEnabled, d.social.rssEnabled),
		},
		header: {
			showSearch: sanitizeBool(headerSrc.showSearch, d.header.showSearch),
			ctaLabel: sanitizeText(headerSrc.ctaLabel, d.header.ctaLabel, 60),
			ctaHref: sanitizeSiteUrl(headerSrc.ctaHref, d.header.ctaHref),
			announcementEnabled: sanitizeBool(headerSrc.announcementEnabled, d.header.announcementEnabled),
			announcementText: sanitizeText(headerSrc.announcementText, d.header.announcementText, 240),
			announcementHref: sanitizeSiteUrl(headerSrc.announcementHref, d.header.announcementHref),
		},
		footer: {
			tagline: sanitizeText(footerSrc.tagline, d.footer.tagline, 200),
			copyright: sanitizeText(footerSrc.copyright, d.footer.copyright, 200),
			links: sanitizeLinks(footerSrc.links, d.footer.links),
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
			videosHeading: sanitizeText(homeSrc.videosHeading, d.home.videosHeading, 80),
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
			contactText: sanitizeText(aboutSrc.contactText, d.about.contactText, 400),
		},
		videos: {
			eyebrow: sanitizeText(videosSrc.eyebrow, d.videos.eyebrow, 100),
			headline: sanitizeText(videosSrc.headline, d.videos.headline, 160),
			subtitle: sanitizeText(videosSrc.subtitle, d.videos.subtitle, 400),
			diaryStart: sanitizeText(videosSrc.diaryStart, d.videos.diaryStart, 32),
			eras: sanitizeVideoEras(videosSrc.eras, d.videos.eras),
		},
		lab: {
			eyebrow: sanitizeText(labSrc.eyebrow, d.lab.eyebrow, 100),
			headline: sanitizeText(labSrc.headline, d.lab.headline, 160),
			subtitle: sanitizeText(labSrc.subtitle, d.lab.subtitle, 400),
			emptyText: sanitizeText(labSrc.emptyText, d.lab.emptyText, 200),
		},
	};
}

export function cloneDefaultSiteContent(): SiteContent {
	return sanitizeSiteContent({});
}
