import type { ComponentItem } from "#lib/shared/schemas";

export interface LabEntrySummary {
	id: string;
	slug: string;
	category: string;
	title: string;
	summary: string;
	coverUrl: string;
	costInr: number;
	featured: boolean;
	publishedAt: Date;
}

export interface LabEntryView extends LabEntrySummary {
	problem: string;
	components: ComponentItem[];
	youtubeUrl: string;
	repoUrl: string;
	bodyMd: string;
	results: string;
	status: "draft" | "published";
}
