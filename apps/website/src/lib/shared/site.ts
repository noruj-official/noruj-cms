export {
	DEFAULT_SITE_CONTENT,
	cloneDefaultSiteContent,
	sanitizeSiteContent,
	sanitizeSiteUrl,
	type BrandLogoMode,
	type BrandLogoTone,
	type BrandLogoVariant,
	type SiteContent,
	type SiteContentAbout,
	type SiteContentBrand,
	type SiteContentFooter,
	type SiteContentHeader,
	type SiteContentHighlight,
	type SiteContentHome,
	type SiteContentLab,
	type SiteContentLink,
	type SiteContentSeo,
	type SiteContentSocial,
	type SiteContentVideoEra,
	type SiteContentVideos,
} from "../../../../../packages/ui/src/site-content.ts";

export const SITE = {
	name: "Noruj CMS",
	tagline: "Build. Track. Publish.",
	title: "Noruj CMS - Open-Source Workspace & Public Site",
	description:
		"A fast, edge-native personal workspace, project tracker, and public publishing site built on Cloudflare Workers and SvelteKit.",
	author: "Your Name",
	url: "https://example.com",
} as const;

export const YOUTUBE_CHANNEL_HANDLE = "YouTube";

export const SOCIAL = {
	github: "https://github.com/your-username",
	linkedin: "https://www.linkedin.com/in/your-username/",
	youtube: "https://www.youtube.com/",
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
	title: "Welcome - start here",
	href: "https://www.youtube.com/",
	note: "",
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
	{ href: "/studio", label: "Studio" },
	{ href: "/videos", label: "Videos" },
	{ href: "/about", label: "About" },
] as const;
