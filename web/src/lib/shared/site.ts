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
