import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { extractDocText, fold, rowIndexText } from '#lib/search-text.js';
import { BUILTIN_TEMPLATES, builtinById } from '#lib/templates/builtin.js';
import { MAX_TEMPLATE_BYTES, MAX_TEMPLATE_DESCRIPTION, MAX_TEMPLATE_NAME, MAX_TEMPLATE_ROWS, MAX_USER_TEMPLATES, databasePayloadSchema, docPayloadSchema, parsePayload, resolveRelativeDates } from '#lib/templates/payload.js';
import { BUILTIN_PREFIX, isDatabasePayload, type DatabasePayload, type DocPayload, type TemplateKind, type TemplatePayload, type TemplateRow, type TemplateSummary } from '#lib/templates/types.js';
import { byteLength } from './http.js';
import { listRowsFull } from './rows.js';
import { createPage, deletePermanently, getPage, trashPage, updatePage } from './workspace.js';

// Templates: the built-in gallery (src/lib/templates/builtin.ts, never modified) and the user's own, which are snapshots
// of their pages stored in the `templates` table. Every query on that table filters on user_id.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const BUILTIN_ID = /^builtin-[a-z0-9-]{1,60}$/;
// rows are inserted with one statement per chunk: at most this many rows or this many bytes of JSON, whichever comes first
const ROWS_PER_STATEMENT = 100;
const BYTES_PER_STATEMENT = 800_000;

export const createTemplateSchema = z
	.object({
		page_id: z.string().uuid(),
		name: z.string().trim().min(1).max(MAX_TEMPLATE_NAME).optional(),
		description: z.string().trim().max(MAX_TEMPLATE_DESCRIPTION).optional()
	})
	.strict();
export const useTemplateSchema = z.object({ parent_id: z.string().uuid().nullable().optional() }).strict();

type TemplateDb = { id: string; user_id: string; name: string; description: string; kind: TemplateKind; payload: string; created_at: number };

export type UsedTemplate = { id: string; kind: TemplateKind; title: string; url: string };

// ---------------------------------------------------------------------------------------------------- listing

const builtinSummary = (t: (typeof BUILTIN_TEMPLATES)[number]): TemplateSummary => ({
	id: t.id,
	name: t.name,
	description: t.description,
	kind: t.kind,
	icon: t.icon,
	builtin: true,
	created_at: null,
	category: t.category
});

export const listBuiltinTemplates = (): TemplateSummary[] => BUILTIN_TEMPLATES.map(builtinSummary);

/** The signed-in user's templates, newest first. Payloads are not read (only the icon is looked up inside them). */
export async function listUserTemplates(userId: string): Promise<TemplateSummary[]> {
	const { results } = await env.DB.prepare(
		`SELECT id, name, description, kind, json_extract(payload, '$.icon') AS icon, created_at
		   FROM templates WHERE user_id = ? ORDER BY created_at DESC, id LIMIT ?`
	)
		.bind(userId, MAX_USER_TEMPLATES)
		.all<{ id: string; name: string; description: string; kind: TemplateKind; icon: string | null; created_at: number }>();
	return results.map((r) => ({ ...r, builtin: false }));
}

async function loadUserTemplate(userId: string, id: string): Promise<TemplateDb> {
	if (!UUID.test(id)) error(404, 'template not found');
	const row = await env.DB.prepare('SELECT id, user_id, name, description, kind, payload, created_at FROM templates WHERE id = ? AND user_id = ?').bind(id, userId).first<TemplateDb>();
	if (!row) error(404, 'template not found');
	return row;
}

/** A template with its content, for the preview: a built-in one by id, or one of the user's own. */
export async function getTemplate(userId: string, id: string): Promise<{ summary: TemplateSummary; payload: TemplatePayload }> {
	if (id.startsWith(BUILTIN_PREFIX)) {
		const t = BUILTIN_ID.test(id) ? builtinById(id) : undefined;
		if (!t) error(404, 'template not found');
		return { summary: builtinSummary(t), payload: t.kind === 'doc' ? { title: t.title, icon: t.icon, content: t.content } : { title: t.title, icon: t.icon, schema: t.schema, rows: t.rows } };
	}
	const row = await loadUserTemplate(userId, id);
	const payload = parsePayload(row.kind, row.payload);
	if (!payload) error(422, 'this template is damaged and cannot be opened');
	return { summary: { id: row.id, name: row.name, description: row.description, kind: row.kind, icon: payload.icon, builtin: false, created_at: row.created_at }, payload };
}

// ---------------------------------------------------------------------------------------------------- saving

/**
 * Snapshots one of the user's live pages as a template: a document keeps its content, a database its schema and up to
 * 500 rows (more is refused, never silently cut). Cover, favorite, position and history are not part of a template.
 */
export async function createTemplateFromPage(userId: string, input: z.infer<typeof createTemplateSchema>): Promise<TemplateSummary> {
	const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM templates WHERE user_id = ?').bind(userId).first<{ n: number }>();
	if ((count?.n ?? 0) >= MAX_USER_TEMPLATES) error(409, `You can keep up to ${MAX_USER_TEMPLATES} templates. Delete one first.`);

	const page = await getPage(userId, input.page_id); // 404 for a missing page or another user's
	if (page.trashed_at !== null) error(404, 'page not found');

	let payload: TemplatePayload;
	if (page.kind === 'doc') {
		const parsed = docPayloadSchema.safeParse({ title: page.title, icon: page.icon, content: page.content ?? { type: 'doc', content: [{ type: 'paragraph' }] } });
		if (!parsed.success) error(422, 'this page cannot be saved as a template');
		payload = parsed.data as DocPayload;
	} else {
		const schema = page.schema;
		if (!schema) error(409, 'this database has no schema');
		const known = new Set(schema.properties.map((p) => p.id));
		const rows = await listRowsFull(userId, page.id);
		if (rows.length > MAX_TEMPLATE_ROWS) error(413, `This database has ${rows.length} rows; a template keeps at most ${MAX_TEMPLATE_ROWS}.`);
		const parsed = databasePayloadSchema.safeParse({
			title: page.title,
			icon: page.icon,
			schema,
			// values of properties that were deleted from the schema are hidden in the app and are not carried over
			rows: rows.map((r) => ({
				props: Object.fromEntries(Object.entries(r.props).filter(([k]) => known.has(k))),
				...(r.content ? { content: r.content } : {}),
				...(r.icon ? { icon: r.icon } : {}),
				...(r.cover ? { cover: r.cover } : {})
			}))
		});
		if (!parsed.success) error(422, 'this database cannot be saved as a template');
		payload = parsed.data as DatabasePayload;
	}
	const json = JSON.stringify(payload);
	if (byteLength(json) > MAX_TEMPLATE_BYTES) error(413, 'This page is too large to save as a template (1.5 MB).');

	const id = crypto.randomUUID();
	const name = input.name ?? (page.title.trim().slice(0, MAX_TEMPLATE_NAME) || 'Untitled');
	const description = input.description ?? '';
	const createdAt = Date.now();
	await env.DB.prepare('INSERT INTO templates (id, user_id, name, description, kind, payload, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
		.bind(id, userId, name, description, page.kind, json, createdAt)
		.run();
	return { id, name, description, kind: page.kind, icon: payload.icon, builtin: false, created_at: createdAt };
}

export async function deleteTemplate(userId: string, id: string): Promise<void> {
	if (id.startsWith(BUILTIN_PREFIX)) error(400, 'the built-in templates cannot be deleted');
	if (!UUID.test(id)) error(404, 'template not found');
	const r = await env.DB.prepare('DELETE FROM templates WHERE id = ? AND user_id = ?').bind(id, userId).run();
	if ((r.meta.changes ?? 0) === 0) error(404, 'template not found');
}

// ---------------------------------------------------------------------------------------------------- using

/** Deletes a page that was created for a template that then failed to fill (best effort; rows cascade). */
async function discard(userId: string, id: string): Promise<void> {
	try {
		await trashPage(userId, id);
		await deletePermanently(userId, id);
	} catch {
		/* it stays in the trash, where the user can remove it */
	}
}

/**
 * Inserts rows into a database page. One statement per chunk of rows (SQLite unpacks a JSON array), all in one atomic
 * batch, with the search text written exactly as `createRow` writes it so the rows are found by search at once.
 */
async function insertRows(userId: string, pageId: string, payload: DatabasePayload, rows: TemplateRow[]): Promise<void> {
	if (rows.length === 0) return;
	const now = Date.now();
	const statement = env.DB.prepare(
		`INSERT INTO db_rows (id, user_id, page_id, props, content, icon, cover, search_text, position, created_at, updated_at)
		 SELECT json_extract(value, '$[0]'), ?1, ?2, json_extract(value, '$[1]'), json_extract(value, '$[2]'), json_extract(value, '$[3]'), json_extract(value, '$[4]'), json_extract(value, '$[5]'), json_extract(value, '$[6]'), ?3, ?3
		   FROM json_each(?4)`
	);
	const statements: D1PreparedStatement[] = [];
	let chunk: unknown[] = [];
	let bytes = 0;
	const flush = () => {
		if (chunk.length) statements.push(statement.bind(userId, pageId, now, JSON.stringify(chunk)));
		chunk = [];
		bytes = 0;
	};
	rows.forEach((r, i) => {
		const bodyText = r.content ? extractDocText(r.content, 100_000) : '';
		const item = [
			crypto.randomUUID(),
			r.props,
			r.content ?? null,
			r.icon ?? null,
			r.cover ?? null,
			fold(rowIndexText(payload.schema.properties, r.props as Record<string, unknown>, bodyText)),
			i + 1
		];
		const size = byteLength(JSON.stringify(item));
		if (chunk.length >= ROWS_PER_STATEMENT || (chunk.length > 0 && bytes + size > BYTES_PER_STATEMENT)) flush();
		chunk.push(item);
		bytes += size;
	});
	flush();
	await env.DB.batch(statements);
}

/** Creates the page(s) of a template (a built-in one or one of the user's own) and returns where to open them. */
export async function useTemplate(userId: string, id: string, parentId: string | null): Promise<UsedTemplate> {
	const { summary, payload } = await getTemplate(userId, id);
	const page = await createPage(userId, { kind: summary.kind, parent_id: parentId, title: payload.title, icon: payload.icon }); // validates the parent
	try {
		if (isDatabasePayload(payload)) {
			await updatePage(userId, page.id, { schema: payload.schema });
			await insertRows(userId, page.id, payload, summary.builtin ? resolveRelativeDates(payload, new Date()) : payload.rows);
		} else {
			await updatePage(userId, page.id, { content: payload.content as { type: 'doc' } });
		}
	} catch (e) {
		await discard(userId, page.id);
		throw e;
	}
	return { id: page.id, kind: summary.kind, title: payload.title, url: `/p/${page.id}` };
}
