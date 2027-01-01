import { z } from 'zod';
import type { PageBlock, SitePageSeo } from '#ui/blocks.js';

export const labCategoryIdSchema = z
	.string()
	.trim()
	.min(1, 'Category is required')
	.max(50)
	.regex(/^[a-z0-9-]+$/, 'Category ID must use lowercase letters, numbers, and hyphens');

export const categoryInputSchema = z.object({
	id: labCategoryIdSchema,
	label: z.string().trim().min(1, 'Label is required').max(80),
	short: z.string().trim().min(1, 'Short label is required').max(30),
	icon: z.string().trim().max(30).default('tag'),
	sortOrder: z.number().int().min(0).default(0)
});

export type CategoryInput = z.infer<typeof categoryInputSchema>;

export const labStatusSchema = z.enum(['draft', 'published']);

export const componentItemSchema = z.object({
	name: z.string().trim().min(1).max(120),
	costInr: z.number().int().min(0).default(0),
	note: z.string().trim().max(200).optional()
});

const safeHttpUrlSchema = z
	.string()
	.trim()
	.url('Enter a valid URL')
	.refine((v) => /^https?:\/\//i.test(v), 'URL must start with http:// or https://')
	.or(z.literal(''));

const safeCoverUrlSchema = z
	.string()
	.trim()
	.max(500)
	.refine(
		(v) => v === '' || v.startsWith('/') || /^https?:\/\//i.test(v),
		'Cover URL must be a relative path or start with http:// or https://'
	);

export const RESERVED_SITE_SLUGS = new Set([
	'api',
	'admin',
	'auth',
	'login',
	'sitemap',
	'robots',
	'security',
	'well-known',
	'static',
	'assets',
	'search',
	'home'
]);

export const siteRouteSlugSchema = z
	.string()
	.trim()
	.toLowerCase()
	.min(1, 'Route slug is required')
	.max(50)
	.regex(/^[a-z0-9-]+$/, 'Slug must use lowercase letters, numbers, and hyphens')
	.refine((v) => !RESERVED_SITE_SLUGS.has(v), 'That slug is reserved');

export const siteRouteKindSchema = z.enum(['collection', 'page', 'builtin']);
export const siteRouteLayoutSchema = z.enum(['grid', 'list']);

export const siteRouteInputSchema = z.object({
	id: z.string().trim().min(1).max(60).optional(),
	slug: siteRouteSlugSchema,
	label: z.string().trim().min(1, 'Label is required').max(60),
	description: z.string().trim().max(300).default(''),
	kind: siteRouteKindSchema.default('collection'),
	icon: z.string().trim().max(30).default('globe'),
	sortOrder: z.number().int().min(0).default(0),
	visibleInNav: z.boolean().default(true),
	layout: siteRouteLayoutSchema.optional(),
	showCategoryFilters: z.boolean().optional(),
	previousSlugs: z.array(siteRouteSlugSchema).max(20).optional()
});

export type SiteRouteInput = z.infer<typeof siteRouteInputSchema>;
export type SiteRouteKind = z.infer<typeof siteRouteKindSchema>;
export type SiteRouteLayout = z.infer<typeof siteRouteLayoutSchema>;

export interface SiteRouteView {
	id: string;
	slug: string;
	label: string;
	description: string;
	kind: SiteRouteKind;
	icon: string;
	sortOrder: number;
	visibleInNav: boolean;
	layout?: SiteRouteLayout;
	showCategoryFilters?: boolean;
	previousSlugs?: string[];
	postCount?: number;
}

export const labPublishInputSchema = z.object({
	expectedUpdatedAt: z.number().int().nonnegative().optional(),
	sourcePageId: z.string().trim().min(1).optional(),
	sourceRowId: z.string().trim().min(1).optional(),
	routeId: z.string().trim().min(1).max(60).default('studio'),
	id: z.string().trim().min(1).optional(),
	slug: z
		.string()
		.trim()
		.max(120)
		.regex(/^[a-z0-9-]*$/, 'Slug must use lowercase letters, numbers, and hyphens')
		.optional()
		.default(''),
	category: labCategoryIdSchema,
	title: z.string().trim().min(3, 'Title must be at least 3 characters').max(160),
	summary: z.string().trim().max(500).default(''),
	problem: z.string().max(2000).default(''),
	components: z.array(componentItemSchema).default([]),
	costInr: z.number().int().min(0).default(0),
	youtubeUrl: safeHttpUrlSchema.default(''),
	repoUrl: safeHttpUrlSchema.default(''),
	coverUrl: safeCoverUrlSchema.default(''),
	bodyMd: z.string().max(50_000).default(''),
	results: z.string().max(5_000).default(''),
	layoutMode: z.enum(['markdown', 'blocks', 'hybrid']).optional().default('markdown'),
	blocks: z.array(z.unknown()).optional(),
	seo: z.record(z.string(), z.unknown()).optional(),
	status: labStatusSchema.default('draft'),
	featured: z.boolean().default(false)
});

export type LabPublishInput = z.infer<typeof labPublishInputSchema>;
export type LabComponentItem = z.infer<typeof componentItemSchema>;

export interface LabCategory {
	id: string;
	label: string;
	short: string;
	icon: string;
	sortOrder: number;
	postCount?: number;
}

export const taxonomyLabelsSchema = z.object({
	singular: z.string().trim().min(1, 'Singular label is required').max(32),
	plural: z.string().trim().min(1, 'Plural label is required').max(32)
});

export type TaxonomyLabels = z.infer<typeof taxonomyLabelsSchema>;

export const DEFAULT_TAXONOMY_LABELS: TaxonomyLabels = {
	singular: 'Category',
	plural: 'Categories'
};

export interface LabEntryView {
	liveSlug?: string;
	liveRouteSlug?: string;
	id: string;
	sourcePageId: string | null;
	sourceRowId: string | null;
	routeId: string;
	routeSlug?: string;
	slug: string;
	category: string;
	title: string;
	summary: string;
	problem: string;
	components: LabComponentItem[];
	costInr: number;
	youtubeUrl: string;
	repoUrl: string;
	coverUrl: string;
	bodyMd: string;
	results: string;
	layoutMode?: 'markdown' | 'blocks' | 'hybrid';
	blocks?: PageBlock[];
	seo?: SitePageSeo;
	status: 'draft' | 'published';
	featured: boolean;
	createdAt: number;
	updatedAt: number;
	publishedAt: number | null;
}

export interface LabEntryRevision {
	revision: number;
	live: boolean;
	title: string;
	slug: string;
	routeId: string;
	routeSlug?: string;
	category: string;
	summary: string;
	featured: boolean;
	layoutMode: 'markdown' | 'blocks' | 'hybrid';
	blockCount: number;
	bodyLength: number;
}

export interface LabFieldChange {
	field: string;
	label: string;
	live: string;
	draft: string;
}

export interface LabDraftDiff {
	hasDraft: boolean;
	liveUpdatedAt: number;
	draftUpdatedAt: number | null;
	changes: LabFieldChange[];
}

export interface ContactMessageView {
	id: string;
	name: string;
	email: string;
	topic: string;
	message: string;
	createdAt: number;
}

export function slugifyLabTitle(value: string): string {
	return value
		.toLowerCase()
		.trim()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 100);
}

export function resolveLabCostInr(costInr: number, components: LabComponentItem[]): number {
	if (costInr > 0) return costInr;
	return components.reduce((sum, item) => sum + Math.max(0, Number(item.costInr) || 0), 0);
}
