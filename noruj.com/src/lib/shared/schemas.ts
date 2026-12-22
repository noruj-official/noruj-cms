import { z } from "zod";

export const labCategorySchema = z
	.string()
	.trim()
	.min(1, "Category is required")
	.max(50)
	.regex(/^[a-z0-9-]+$/, "Category ID must use lowercase letters, numbers, and hyphens");

export const categoryInputSchema = z.object({
	id: labCategorySchema,
	label: z.string().trim().min(1, "Label is required").max(80),
	short: z.string().trim().min(1, "Short label is required").max(30),
	icon: z.string().trim().max(30).default("tag"),
	sortOrder: z.number().int().min(0).default(0),
});

export const categoryUpdateSchema = categoryInputSchema.partial().extend({
	id: labCategorySchema,
});

export type CategoryInput = z.infer<typeof categoryInputSchema>;
export const labStatusSchema = z.enum(["draft", "published"]);

export const componentItemSchema = z.object({
	name: z.string().min(1).max(120),
	costInr: z.number().int().min(0).default(0),
	note: z.string().max(200).optional(),
});

const safeHttpUrlSchema = z
	.string()
	.trim()
	.url("Enter a valid URL")
	.refine((v) => /^https?:\/\//i.test(v), "URL must start with http:// or https://")
	.or(z.literal(""));

const safeCoverUrlSchema = z
	.string()
	.trim()
	.max(500)
	.refine(
		(v) => v === "" || v.startsWith("/") || /^https?:\/\//i.test(v),
		"Cover URL must be a relative path or start with http:// or https://",
	);

export const labEntryInputSchema = z.object({
	id: z.string().optional(),
	slug: z
		.string()
		.max(120)
		.regex(/^[a-z0-9-]*$/, "Slug must use lowercase letters, numbers, and hyphens")
		.optional()
		.default(""),
	category: labCategorySchema,
	title: z.string().trim().min(3).max(160),
	summary: z.string().trim().max(500).default(""),
	problem: z.string().max(2000).default(""),
	components: z.array(componentItemSchema).default([]),
	costInr: z.number().int().min(0).default(0),
	youtubeUrl: safeHttpUrlSchema.default(""),
	repoUrl: safeHttpUrlSchema.default(""),
	coverUrl: safeCoverUrlSchema.default(""),
	bodyMd: z.string().max(50000).default(""),
	results: z.string().max(5000).default(""),
	status: labStatusSchema.default("draft"),
	featured: z.boolean().default(false),
});

export type LabEntryInput = z.infer<typeof labEntryInputSchema>;
export type ComponentItem = z.infer<typeof componentItemSchema>;

export const contactInputSchema = z.object({
	name: z.string().trim().min(1),
	email: z.string().trim().email("Please enter a valid email"),
	topic: z.enum(["general", "collaboration", "project", "youtube"]).default("general"),
	message: z.string().trim().min(10, "Message must be at least 10 characters").max(3000),
});

export type ContactInput = z.infer<typeof contactInputSchema>;
