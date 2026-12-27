import type { ComponentItem } from "#lib/shared/schemas";

export interface LabEntrySummary {
	id: string;
	routeId?: string;
	routeSlug?: string;
	slug: string;
	category: string;
	title: string;
	summary: string;
	coverUrl: string;
	costInr: number;
	featured: boolean;
	publishedAt: Date;
	createdAt?: Date;
	updatedAt?: Date;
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

export interface SitemapEntry {
	slug: string;
	routeId: string;
	routeSlug: string;
	title: string;
	summary: string;
	category: string;
	coverUrl: string;
	updatedAt: Date;
	publishedAt: Date;
}
