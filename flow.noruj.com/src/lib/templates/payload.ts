import { z } from 'zod';
import { databaseSchemaSchema, docContentSchema, iconSchema, rowCoverSchema, rowPropsSchema } from '#lib/schemas.js';
import type { DatabasePayload, DocPayload, TemplateKind, TemplatePayload, TemplateRow } from './types.js';

// What a template may hold. Shared by the server (snapshots and stored payloads are both checked against it) and by
// the unit tests of the built-in templates.

export const MAX_TEMPLATE_BYTES = 1_500_000;
export const MAX_TEMPLATE_ROWS = 500;
export const MAX_USER_TEMPLATES = 50;
export const MAX_TEMPLATE_NAME = 100;
export const MAX_TEMPLATE_DESCRIPTION = 300;

const title = z.string().max(300);
const icon = z.string().max(16).nullable();

export const docPayloadSchema = z.object({ title, icon, content: docContentSchema }).strict();
export const databasePayloadSchema = z
	.object({
		title,
		icon,
		schema: databaseSchemaSchema,
		rows: z
			.array(
				z
					.object({
						props: rowPropsSchema,
						content: docContentSchema.nullable().optional(),
						icon: iconSchema.nullable().optional(),
						cover: rowCoverSchema.nullable().optional()
					})
					.strict()
			)
			.max(MAX_TEMPLATE_ROWS)
	})
	.strict()
	.superRefine((p, ctx) => {
		// every row value must belong to a property of the schema
		const known = new Set(p.schema.properties.map((x) => x.id));
		p.rows.forEach((r, i) => {
			for (const k of Object.keys(r.props)) if (!known.has(k)) ctx.addIssue({ code: 'custom', path: ['rows', i, 'props', k], message: `unknown property: ${k}` });
		});
	});

/** Parses a stored payload for its kind; null when it is not valid (a damaged row is skipped, never trusted). */
export function parsePayload(kind: TemplateKind, json: string): TemplatePayload | null {
	let raw: unknown;
	try {
		raw = JSON.parse(json);
	} catch {
		return null;
	}
	const r = (kind === 'doc' ? docPayloadSchema : databasePayloadSchema).safeParse(raw);
	return r.success ? (r.data as DocPayload | DatabasePayload) : null;
}

// ------------------------------------------------------------------------------------------------ relative dates

const TOKEN = /^\+(\d{1,3})d$/;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Built-in templates cannot hold real dates (they would be in the past on the day they are used), so a date cell may
 * be written as `+3d` = "three days from today". Replaces those tokens in date properties; everything else is kept.
 */
export function resolveRelativeDates(payload: DatabasePayload, today: Date): TemplateRow[] {
	const dateIds = new Set(payload.schema.properties.filter((p) => p.type === 'date').map((p) => p.id));
	return payload.rows.map((r) => {
		const props: TemplateRow['props'] = { ...r.props };
		for (const id of dateIds) {
			const v = props[id];
			const m = typeof v === 'string' ? TOKEN.exec(v) : null;
			if (m) props[id] = isoDay(new Date(today.getTime() + Number(m[1]) * 86_400_000));
		}
		return { ...r, props };
	});
}
