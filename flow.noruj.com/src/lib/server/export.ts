import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { toIsoDate } from '#lib/db/dates.js';
import { queryRows } from '#lib/db/query.js';
import type { CellValue, DatabaseSchema, RowSummary, View } from '#lib/db/types.js';
import { defaultDatabaseSchema } from '#lib/schemas.js';
import { pageToHtml } from '#lib/html-export.js';
import { pageToMarkdown } from '#lib/markdown.js';
import { pageToText } from '#lib/text-export.js';
import { csvHeader, csvRow, type CsvProperty, type CsvRowMeta } from './csv.js';
import { downloadHeaders, safeFilename } from './filename.js';
import { getPage } from './workspace.js';

// Exports read from D1 in small pages and stream the result out, so even a large workspace never sits in memory at
// once. Every query is scoped by user_id.

export type ExportFormat = 'md' | 'html' | 'txt' | 'csv';

const ROW_PAGE = 500;
const BACKUP_PAGES_PER_READ = 10; // documents can be 1.5 MB each
const BACKUP_ROWS_PER_READ = 200;
const BACKUP_FILES_PER_READ = 500;

/** Async generator of text chunks -> a byte stream that pulls (and therefore reads D1) only as fast as it is consumed. */
function streamOf(chunks: AsyncGenerator<string>): ReadableStream<Uint8Array> {
	const encoder = new TextEncoder();
	return new ReadableStream<Uint8Array>({
		async pull(controller) {
			try {
				const { value, done } = await chunks.next();
				if (done) controller.close();
				else controller.enqueue(encoder.encode(value));
			} catch (e) {
				controller.error(e);
			}
		},
		async cancel() {
			await chunks.return(undefined);
		}
	});
}

/** A stored JSON text as a value, `null` when it is empty or (should never happen) unreadable. */
function parseStored(json: string | null): unknown {
	if (!json) return null;
	try {
		return JSON.parse(json);
	} catch {
		return null;
	}
}

// ---------------------------------------------------------------------------------------------------- one page

/** Titles of the rows a page of rows links to (relation cells export the linked rows' titles, not their ids). Only the user's own rows are read. */
async function relationTitles(userId: string, properties: CsvProperty[], rows: { props: Record<string, unknown> }[]): Promise<(id: string) => string | undefined> {
	const relationProps = properties.filter((p) => p.type === 'relation');
	const ids = new Set<string>();
	if (relationProps.length > 0) {
		for (const r of rows) {
			for (const p of relationProps) {
				const v = r.props[p.id];
				if (Array.isArray(v)) for (const id of v) if (typeof id === 'string' && UUID.test(id)) ids.add(id);
			}
		}
	}
	const titles = new Map<string, string>();
	const list = [...ids];
	for (let i = 0; i < list.length; i += 50) {
		const chunk = list.slice(i, i + 50);
		const { results } = await env.DB.prepare(
			`SELECT id, json_extract(props, '$.title') AS title FROM db_rows WHERE user_id = ?1 AND id IN (${chunk.map((_, k) => `?${k + 2}`).join(',')})`
		)
			.bind(userId, ...chunk)
			.all<{ id: string; title: string | null }>();
		for (const r of results) titles.set(r.id, typeof r.title === 'string' && r.title !== '' ? r.title : 'Untitled');
	}
	return (id) => titles.get(id);
}

type CsvDbRow = { props: string; created_at: number; updated_at: number };

/**
 * The rows of a database as CSV text, in chunks: the header first, then up to ROW_PAGE records per read. Used by the
 * single-page export and by the ZIP. `properties` are the columns (the schema's).
 */
export async function* csvChunks(userId: string, pageId: string, properties: CsvProperty[]): AsyncGenerator<string> {
	yield `${csvHeader(properties)}\r\n`;
	for (let offset = 0; ; offset += ROW_PAGE) {
		const { results } = await env.DB.prepare(
			`SELECT props, created_at, updated_at FROM db_rows WHERE page_id = ?1 AND user_id = ?2 ORDER BY position, created_at, id LIMIT ?3 OFFSET ?4`
		)
			.bind(pageId, userId, ROW_PAGE, offset)
			.all<CsvDbRow>();
		if (results.length === 0) return;
		const parsed = results.map((r) => ({ values: (parseStored(r.props) as Record<string, unknown> | null) ?? {}, created_at: r.created_at, updated_at: r.updated_at }));
		const relationTitle = await relationTitles(userId, properties, parsed.map((r) => ({ props: r.values })));
		let out = '';
		for (const r of parsed) out += `${csvRow(properties, r.values, { created_at: r.created_at, updated_at: r.updated_at, relationTitle } satisfies CsvRowMeta)}\r\n`;
		yield out;
		if (results.length < ROW_PAGE) return;
	}
}

/**
 * The rows and columns of ONE view as CSV: what the view shows, as it shows it (its filter, sorts and hidden / ordered
 * properties), instead of every row and every property.
 */
export async function* viewCsvChunks(userId: string, pageId: string, schema: DatabaseSchema, view: View): AsyncGenerator<string> {
	const { results } = await env.DB.prepare(
		`SELECT id, page_id, props, position, created_at, updated_at FROM db_rows WHERE page_id = ?1 AND user_id = ?2 ORDER BY position, created_at, id LIMIT ?3`
	)
		.bind(pageId, userId, 5000)
		.all<{ id: string; page_id: string; props: string; position: number; created_at: number; updated_at: number }>();
	const rows = results.map(
		(r): Pick<RowSummary, 'id' | 'props' | 'created_at' | 'updated_at'> => ({
			id: r.id,
			props: ((parseStored(r.props) as Record<string, CellValue> | null) ?? {}) as Record<string, CellValue>,
			created_at: r.created_at,
			updated_at: r.updated_at
		})
	);
	const shown = queryRows(schema, view, rows, { today: toIsoDate(new Date()) }).rows;
	const title = schema.properties.find((p) => p.type === 'title');
	const hidden = new Set(view.hidden ?? []);
	const byId = new Map(schema.properties.map((p) => [p.id, p]));
	const ordered: CsvProperty[] = [];
	const seen = new Set<string>();
	const take = (p: CsvProperty | undefined) => {
		if (p && !seen.has(p.id) && (!hidden.has(p.id) || p.id === title?.id)) {
			seen.add(p.id);
			ordered.push(p);
		}
	};
	take(title);
	for (const id of view.order ?? []) take(byId.get(id));
	for (const p of schema.properties) take(p);

	yield `${csvHeader(ordered)}\r\n`;
	for (let at = 0; at < shown.length; at += ROW_PAGE) {
		const slice = shown.slice(at, at + ROW_PAGE);
		const relationTitle = await relationTitles(userId, ordered, slice);
		let out = '';
		for (const r of slice) out += `${csvRow(ordered, r.props, { created_at: r.created_at, updated_at: r.updated_at, relationTitle })}\r\n`;
		yield out;
	}
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_LINKED_PAGES = 200;

/**
 * A document's links to other pages (`pageMention`, `subPage`) hold only an id. HTML and plain text have no way to
 * follow it, so each link gets the title of the page it points at as `attrs.label` (the exporters print that). Only the
 * signed-in user's own pages are looked up, so a link to anything else (or to a deleted page) stays "[page]".
 * Changes `content` in place (it is a private copy that was just read) and never throws on odd documents.
 */
async function labelPageLinks(userId: string, content: unknown): Promise<void> {
	const links: { attrs: Record<string, unknown>; id: string }[] = [];
	const stack: unknown[] = [content];
	for (let seen = 0; stack.length > 0 && seen < 200_000; seen++) {
		const node = stack.pop();
		if (typeof node !== 'object' || node === null) continue;
		const n = node as { type?: unknown; attrs?: unknown; content?: unknown };
		if ((n.type === 'pageMention' || n.type === 'subPage' || n.type === 'databaseView') && typeof n.attrs === 'object' && n.attrs !== null && !Array.isArray(n.attrs)) {
			const attrs = n.attrs as Record<string, unknown>;
			if (typeof attrs.id === 'string' && UUID.test(attrs.id)) links.push({ attrs, id: attrs.id.toLowerCase() });
		}
		if (Array.isArray(n.content)) for (const c of n.content) stack.push(c);
	}
	const ids = [...new Set(links.map((l) => l.id))].slice(0, MAX_LINKED_PAGES);
	if (ids.length === 0) return;
	const titles = new Map<string, string>();
	for (let i = 0; i < ids.length; i += 50) {
		const chunk = ids.slice(i, i + 50);
		const { results } = await env.DB.prepare(`SELECT id, title FROM pages WHERE user_id = ?1 AND id IN (${chunk.map((_, k) => `?${k + 2}`).join(',')})`)
			.bind(userId, ...chunk)
			.all<{ id: string; title: string }>();
		for (const r of results) titles.set(r.id.toLowerCase(), r.title.trim() || 'Untitled');
	}
	for (const l of links) {
		const title = titles.get(l.id);
		if (title !== undefined) l.attrs.label = title;
	}
}

/** GET /api/pages/:id/export. Documents -> Markdown, HTML or plain text; databases -> CSV. */
export async function exportPage(userId: string, id: string, requested: ExportFormat | undefined, viewId?: string): Promise<Response> {
	const page = await getPage(userId, id); // 404 for a missing page or another user's
	if (page.trashed_at !== null) error(404, 'page not found');
	const format: ExportFormat = requested ?? (page.kind === 'doc' ? 'md' : 'csv');
	if (page.kind === 'doc' && format === 'csv') error(400, 'documents export as Markdown, HTML or plain text (format=md, html or txt)');
	if (page.kind === 'database' && format !== 'csv') error(400, 'databases export as CSV (format=csv)');

	if (format === 'md') return new Response(pageToMarkdown(page.title, page.content), { headers: downloadHeaders('text/markdown; charset=utf-8', page.title, 'md') });
	// An exported HTML file is a file, never a page of this app: attachment + `default-src 'none'; sandbox` (downloadHeaders).
	if (format === 'html' || format === 'txt') await labelPageLinks(userId, page.content); // links to pages read as the page's title
	if (format === 'html') return new Response(pageToHtml(page.title, page.content), { headers: downloadHeaders('text/html; charset=utf-8', page.title, 'html') });
	if (format === 'txt') return new Response(pageToText(page.title, page.content), { headers: downloadHeaders('text/plain; charset=utf-8', page.title, 'txt') });

	const schema = page.schema ?? defaultDatabaseSchema();
	if (viewId !== undefined) {
		const view = schema.views.find((v) => v.id === viewId);
		if (!view) error(400, 'unknown view');
		return new Response(streamOf(viewCsvChunks(userId, id, schema, view)), { headers: downloadHeaders('text/csv; charset=utf-8', `${page.title} - ${view.name}`, 'csv') });
	}
	return new Response(streamOf(csvChunks(userId, id, schema.properties)), { headers: downloadHeaders('text/csv; charset=utf-8', page.title, 'csv') });
}

// ---------------------------------------------------------------------------------------------------- full backup

type BackupPage = {
	id: string;
	parent_id: string | null;
	kind: string;
	title: string;
	icon: string | null;
	cover_key: string | null;
	content: string | null;
	schema: string | null;
	position: number;
	favorite: number;
	trashed_at: number | null;
	created_at: number;
	updated_at: number;
	settings: string | null;
};
type BackupRow = { id: string; page_id: string; props: string; content: string | null; position: number; icon: string | null; cover: string | null; created_at: number; updated_at: number };
type BackupFile = { key: string; filename: string; content_type: string; size: number };

export const BACKUP_VERSION = 1;

/**
 * Everything the signed-in user owns, as one JSON document:
 * `{ version, exported_at, pages: [...], rows: [...], files: [{ key, filename, content_type, size }] }`.
 * Trashed pages are included (with `trashed_at`). Image bytes are not: `files` lists them so they can be fetched
 * from /api/files/<key> by a later tool.
 */
export function backupResponse(userId: string): Response {
	const exportedAt = new Date().toISOString();
	async function* chunks() {
		yield `{"version":${BACKUP_VERSION},"exported_at":${JSON.stringify(exportedAt)},"pages":[`;

		let after = '';
		let first = true;
		for (;;) {
			const { results } = await env.DB.prepare(
				`SELECT p.id, p.parent_id, p.kind, p.title, p.icon, p.cover_key, p.content, p.schema, p.position, p.favorite, p.trashed_at, p.created_at, p.updated_at, s.settings
				   FROM pages p LEFT JOIN page_settings s ON s.page_id = p.id AND s.user_id = p.user_id
				  WHERE p.user_id = ?1 AND p.id > ?2 ORDER BY p.id LIMIT ?3`
			)
				.bind(userId, after, BACKUP_PAGES_PER_READ)
				.all<BackupPage>();
			if (results.length === 0) break;
			let out = '';
			for (const p of results) {
				out += `${first ? '' : ','}${JSON.stringify({ ...p, favorite: p.favorite === 1, content: parseStored(p.content), schema: parseStored(p.schema), settings: parseStored(p.settings) })}`;
				first = false;
			}
			yield out;
			after = results[results.length - 1]!.id;
			if (results.length < BACKUP_PAGES_PER_READ) break;
		}

		yield '],"rows":[';
		after = '';
		first = true;
		for (;;) {
			const { results } = await env.DB.prepare(
				`SELECT id, page_id, props, content, position, icon, cover, created_at, updated_at FROM db_rows WHERE user_id = ?1 AND id > ?2 ORDER BY id LIMIT ?3`
			)
				.bind(userId, after, BACKUP_ROWS_PER_READ)
				.all<BackupRow>();
			if (results.length === 0) break;
			let out = '';
			for (const r of results) {
				out += `${first ? '' : ','}${JSON.stringify({ ...r, props: parseStored(r.props) ?? {}, content: parseStored(r.content) })}`;
				first = false;
			}
			yield out;
			after = results[results.length - 1]!.id;
			if (results.length < BACKUP_ROWS_PER_READ) break;
		}

		yield '],"files":[';
		after = '';
		first = true;
		for (;;) {
			const { results } = await env.DB.prepare(`SELECT key, filename, content_type, size FROM files WHERE user_id = ?1 AND key > ?2 ORDER BY key LIMIT ?3`)
				.bind(userId, after, BACKUP_FILES_PER_READ)
				.all<BackupFile>();
			if (results.length === 0) break;
			let out = '';
			for (const f of results) {
				out += `${first ? '' : ','}${JSON.stringify(f)}`;
				first = false;
			}
			yield out;
			after = results[results.length - 1]!.key;
			if (results.length < BACKUP_FILES_PER_READ) break;
		}
		yield ']}';
	}
	const date = exportedAt.slice(0, 10);
	return new Response(streamOf(chunks()), {
		headers: downloadHeaders('application/json; charset=utf-8', `${safeFilename(env.APP_NAME, 'workspace')}-backup-${date}`, 'json', 'backup')
	});
}
