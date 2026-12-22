export const SITE = {
	name: "Noruj",
	tagline: "Explore. Experiment. Engineer.",
	title: "Noruj - Independent Technology Lab by Shaik Noor",
	description:
		"An independent technology lab exploring artificial intelligence, robotics, electronics, automobiles, energy, and software engineering.",
	author: "Shaik Noor",
	url: "https://www.noruj.com",
} as const;

export const YOUTUBE_CHANNEL_HANDLE = "@noruj-official";

export const SOCIAL = {
	github: "https://github.com/shaik-noor",
	linkedin: "https://www.linkedin.com/in/shaik-noor/",
	youtube: `https://www.youtube.com/${YOUTUBE_CHANNEL_HANDLE}`,
} as const;

export const DIARY_START = "2026-01-01";

export const VIDEO_ERAS = [
	{
		from: DIARY_START,
		title: "Recent years",
		note: "Support night shifts, honest AI tool tests, and engineering experiments.",
	},
	{
		from: "2017-01-01",
		title: "Repair-bench years",
		note: "Where the channel started: phone, battery, gadget, and PC fixes filmed at the workbench.",
	},
] as const;

export const START_HERE = {
	title: "My IT Career is in Danger: The Reality of 6 Years in Support",
	href: "https://www.youtube.com/watch?v=GGVKcAL6mmQ",
	note: "15-min video · the honest story behind this site",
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
