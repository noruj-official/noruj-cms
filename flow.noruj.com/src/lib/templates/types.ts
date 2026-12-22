import type { DatabaseSchema } from '#lib/schemas.js';
import type { DocJson } from './blocks.js';

export type TemplateKind = 'doc' | 'database';

/** One database row of a template. Option ids and property ids refer to the template's own schema. */
export type TemplateRow = {
	props: Record<string, unknown>;
	content?: DocJson | null;
	icon?: string | null;
	cover?: string | null;
};

/** What a template creates, and what a user template stores in its `payload` column. */
export type DocPayload = { title: string; icon: string | null; content: DocJson };
export type DatabasePayload = { title: string; icon: string | null; schema: DatabaseSchema; rows: TemplateRow[] };
export type TemplatePayload = DocPayload | DatabasePayload;

export const isDatabasePayload = (p: TemplatePayload): p is DatabasePayload => 'schema' in p;

export const BUILTIN_PREFIX = 'builtin-';
export const CATEGORIES = ['Work', 'Planning', 'Personal', 'Learning'] as const;
export type Category = (typeof CATEGORIES)[number];

type Meta = { id: string; name: string; description: string; category: Category };
export type BuiltinTemplate = Meta & (({ kind: 'doc' } & DocPayload) | ({ kind: 'database' } & DatabasePayload));

/** What the gallery lists (no content). */
export type TemplateSummary = {
	id: string;
	name: string;
	description: string;
	kind: TemplateKind;
	icon: string | null;
	builtin: boolean;
	/** unix ms; built-in templates have none */
	created_at: number | null;
	category?: Category;
};
