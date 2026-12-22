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

export const DEFAULT_CATEGORIES: readonly CategoryItem[] = [
	{ id: "ai", label: "Artificial Intelligence", short: "AI", icon: "sparkles", sortOrder: 1 },
	{ id: "robotics", label: "Robotics", short: "Robotics", icon: "bot", sortOrder: 2 },
	{ id: "electronics", label: "Electronics", short: "Electronics", icon: "cpu", sortOrder: 3 },
	{ id: "automotive", label: "Automobiles", short: "Automotive", icon: "car", sortOrder: 4 },
	{ id: "energy", label: "Electricity & Energy", short: "Energy", icon: "zap", sortOrder: 5 },
	{ id: "software", label: "Software", short: "Software", icon: "code", sortOrder: 6 },
	{ id: "engineering", label: "Engineering", short: "Engineering", icon: "wrench", sortOrder: 7 },
];

export type LabCategory = string;

export const NAV_LINKS = [
	{ href: "/", label: "Home" },
	{ href: "/lab", label: "Lab" },
	{ href: "/videos", label: "Videos" },
	{ href: "/about", label: "About" },
] as const;
