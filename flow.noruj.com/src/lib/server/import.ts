import { error, type RequestEvent } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { importMarkdown } from '#lib/markdown.js';
import { COLORS, LIMITS, type CellValue, type Color } from '#lib/db/types.js';
import { databaseSchemaSchema, defaultDatabaseSchema, type DatabaseSchema, type Property } from '#lib/schemas.js';
import { getPageSettings } from './page-settings.js';
import { textToDoc } from '#lib/text-import.js';
import { fold, rowSearchText } from '#lib/search-text.js';
import { coerceCell, CSV_MAX_COLS, CsvError, IMPORT_TYPES, IMPORTABLE_PROPERTY_TYPES, inferColumnType, parseCsv, previewCsv, unguardFormula, type ColumnType, type ImportType } from './csv.js';
import { byteLength } from './http.js';
import { createPage, deletePermanently, getPage, MAX_DOC_BYTES, trashPage, updatePage } from './workspace.js';

/** Largest file accepted by either importer. */
export const MAX_IMPORT_BYTES = 2_000_000;
const MULTIPART_OVERHEAD = 20_000;
const MAX_TITLE = 300;
const ROWS_PER_BATCH = 100;

const fieldsSchema = z.object({
	parent_id: z.string().uuid().nullable().optional(),
	filename: z.string().max(1000).optional()
});

/** What the importer was told about the columns (CSV only): `mapping` for an existing database, `types` for a new one. Validated by the CSV importers. */
export type ImportRequest = { text: string; filename: string; parentId: string | null; mapping?: unknown; types?: unknown };

const MAX_OPTIONS_FIELD = 4000;
/** An optional JSON field (multipart field or query parameter): undefined when absent, a 400 when it is not JSON or too long. */
function jsonField(raw: unknown, name: string): unknown {
	if (typeof raw !== 'string' || raw === '') return undefined;
	if (raw.length > MAX_OPTIONS_FIELD) error(400, `${name} is too long`);
	try {
		return JSON.parse(raw);
	} catch {
		return error(400, `${name} must be JSON`);
	}
}

// ---------------------------------------------------------------------------------------------------- reading

/**
 * Reads one uploaded text file from either
 *  - multipart/form-data: field `file` (and optionally `parent_id`), or
 *  - a raw body (text/markdown, text/csv, text/plain, ...) with `?filename=` and optionally `?parent_id=`.
 * The size is capped before and while reading. CSRF (Origin) is already enforced by hooks.server.ts.
 */
export async function readImportRequest(event: RequestEvent): Promise<ImportRequest> {
	const { request } = event;
	const type = (request.headers.get('content-type') ?? '').toLowerCase();
	const declared = request.headers.get('content-length');
	const length = declared === null ? null : Number(declared);
	if (length !== null && (!Number.isFinite(length) || length < 0)) error(400, 'invalid content-length');
	if (length !== null && length > MAX_IMPORT_BYTES + MULTIPART_OVERHEAD) tooLarge();

	let raw: { text: string; filename: string; parent: unknown; mapping?: unknown; types?: unknown };
	if (type.startsWith('multipart/form-data')) {
		if (length === null) error(411, 'content-length required');
		const form = await request.formData().catch(() => error(400, 'invalid form data'));
		const file = form.get('file');
		if (!(file instanceof File)) error(400, 'missing "file" field');
		if (file.size > MAX_IMPORT_BYTES) tooLarge();
		const parent = form.get('parent_id');
		raw = {
			text: await file.text(),
			filename: file.name,
			parent: typeof parent === 'string' && parent !== '' ? parent : null,
			mapping: jsonField(form.get('mapping'), 'mapping'),
			types: jsonField(form.get('types'), 'types')
		};
	} else {
		if (type.startsWith('application/json') || type.startsWith('application/x-www-form-urlencoded')) error(415, 'send the file as multipart/form-data or as a plain text body');
		const bytes = await readCapped(request, MAX_IMPORT_BYTES);
		const parent = event.url.searchParams.get('parent_id');
		raw = {
			text: new TextDecoder('utf-8').decode(bytes),
			filename: event.url.searchParams.get('filename') ?? '',
			parent: parent === '' ? null : parent,
			mapping: jsonField(event.url.searchParams.get('mapping'), 'mapping'),
			types: jsonField(event.url.searchParams.get('types'), 'types')
		};
	}
	if (byteLength(raw.text) > MAX_IMPORT_BYTES) tooLarge();
	// A text file never has NUL bytes; refusing early gives a clear message for an image, zip, spreadsheet, ...
	if (raw.text.slice(0, 8192).includes('\u0000')) error(415, 'this looks like a binary file, not text');

	const fields = fieldsSchema.safeParse({ parent_id: raw.parent ?? null, filename: raw.filename });
	if (!fields.success) error(400, fields.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '));
	return { text: raw.text, filename: fields.data.filename ?? '', parentId: fields.data.parent_id ?? null, mapping: raw.mapping, types: raw.types };
}

const tooLarge = (): never => error(413, `file too large (max ${(MAX_IMPORT_BYTES / 1_000_000).toFixed(0)} MB)`);

/** Reads a request body, giving up as soon as it exceeds `max` bytes (works without a Content-Length). */
async function readCapped(request: Request, max: number): Promise<Uint8Array> {
	if (!request.body) return new Uint8Array();
	const reader = request.body.getReader();
	const parts: Uint8Array[] = [];
	let total = 0;
	for (;;) {
		const { value, done } = await reader.read();
		if (done) break;
		total += value.byteLength;
		if (total > max) {
			await reader.cancel().catch(() => {});
			tooLarge();
		}
		parts.push(value);
	}
	const out = new Uint8Array(total);
	let at = 0;
	for (const p of parts) {
		out.set(p, at);
		at += p.byteLength;
	}
	return out;
}

/** A page title from a file name: no path, no extension, no control characters. */
export function titleFromFilename(filename: string, fallback: string): string {
	const base = (filename.split(/[\\/]/).pop() ?? '').replace(/\.(md|markdown|txt|csv|tsv)$/i, '');
	let out = '';
	for (const ch of base.normalize('NFC')) out += ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? ' ' : ch;
	out = out.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE);
	return out || fallback;
}

/** Deletes a page that was created for an import that then failed (best effort; rows cascade). */
async function discard(userId: string, id: string): Promise<void> {
	try {
		await trashPage(userId, id);
		await deletePermanently(userId, id);
	} catch {
		/* the page stays in the trash, where the user can remove it */
	}
}

// ---------------------------------------------------------------------------------------------------- Markdown

export type ImportedPage = { id: string; title: string; kind: 'doc' | 'database'; url: string; warnings: string[] };

export async function importMarkdownPage(userId: string, req: ImportRequest): Promise<ImportedPage & { dropped_images: number }> {
	const parsed = importMarkdown(req.text);
	const title = (parsed.title ?? titleFromFilename(req.filename, 'Imported document')).slice(0, MAX_TITLE);
	if (byteLength(JSON.stringify(parsed.doc)) > MAX_DOC_BYTES) error(413, 'The converted document is larger than a page can hold (1.5 MB).');

	const warnings: string[] = [];
	if (parsed.droppedImages > 0) {
		warnings.push(`${parsed.droppedImages} ${parsed.droppedImages === 1 ? 'image was' : 'images were'} skipped: only images stored in this workspace can be imported.`);
	}
	const page = await createPage(userId, { kind: 'doc', parent_id: req.parentId, title }); // validates the parent
	try {
		await updatePage(userId, page.id, { content: parsed.doc });
	} catch (e) {
		await discard(userId, page.id);
		throw e;
	}
	return { id: page.id, title, kind: 'doc', url: `/p/${page.id}`, warnings, dropped_images: parsed.droppedImages };
}

// ---------------------------------------------------------------------------------------------------- plain text

/** A plain text file becomes a document: one paragraph per block of lines (blank lines separate blocks), no Markdown. */
export async function importTextPage(userId: string, req: ImportRequest): Promise<ImportedPage & { paragraphs: number }> {
	if (req.text.trim() === '') error(400, 'The file is empty.');
	const parsed = textToDoc(req.text);
	const title = titleFromFilename(req.filename, 'Imported text');
	if (byteLength(JSON.stringify(parsed.doc)) > MAX_DOC_BYTES) error(413, 'The converted document is larger than a page can hold (1.5 MB).');

	const warnings: string[] = [];
	if (parsed.truncated) warnings.push('The file has more paragraphs than a page can hold; the rest was left out.');
	const page = await createPage(userId, { kind: 'doc', parent_id: req.parentId, title }); // validates the parent
	try {
		await updatePage(userId, page.id, { content: parsed.doc });
	} catch (e) {
		await discard(userId, page.id);
		throw e;
	}
	return { id: page.id, title, kind: 'doc', url: `/p/${page.id}`, warnings, paragraphs: parsed.blocks };
}

// ---------------------------------------------------------------------------------------------------- CSV

const NEW_DATABASE_TYPES = ['text', 'number', 'checkbox', 'date', 'url'] as const;
const typesSchema = z.array(z.enum(NEW_DATABASE_TYPES).nullable()).max(CSV_MAX_COLS);
const mappingSchema = z
	.array(z.object({ target: z.string().min(1).max(60), type: z.enum(IMPORT_TYPES).optional() }).strict())
	.max(CSV_MAX_COLS);

/** The type overrides of a new-database import ("one entry per column, null = keep the inferred type"), or 400. */
function readTypes(raw: unknown): (ColumnType | null)[] | null {
	if (raw === undefined || raw === null) return null;
	const parsed = typesSchema.safeParse(raw);
	if (!parsed.success) error(400, `types: ${parsed.error.issues.map((i) => i.message).join('; ')}`);
	return parsed.data;
}
/** The column mapping of an import into an existing database, or 400. Each entry: skip, a new column (optionally of a type) or a property id. */
function readMapping(raw: unknown): { target: string; type?: ImportType }[] | null {
	if (raw === undefined || raw === null) return null;
	const parsed = mappingSchema.safeParse(raw);
	if (!parsed.success) error(400, `mapping: ${parsed.error.issues.map((i) => i.message).join('; ')}`);
	return parsed.data;
}

export type CsvPlan = { schema: DatabaseSchema; rows: Record<string, string | number | boolean>[]; types: ColumnType[]; skipped: number };

/** Pure part of the CSV import: records -> schema + rows. Throws CsvError for anything it will not guess about. `overrides[c]` forces the type of column c. */
export function planCsvImport(records: string[][], overrides: (ColumnType | null)[] | null = null): CsvPlan {
	if (records.length === 0) throw new CsvError('The file is empty.');
	const header = records[0]!;
	if (header.length > CSV_MAX_COLS) throw new CsvError(`The file has more than ${CSV_MAX_COLS} columns.`, 413);
	const width = header.length;
	const body = records.slice(1);
	if (overrides && overrides.length !== width) throw new CsvError(`types has ${overrides.length} entries but the file has ${width} columns.`);

	body.forEach((r, i) => {
		for (let c = width; c < r.length; c++) {
			if (r[c]!.trim() !== '') throw new CsvError(`Row ${i + 2} has more values than the header has columns (${width}).`);
		}
	});

	const columns = (c: number) => body.map((r) => unguardFormula(r[c] ?? ''));
	const types: ColumnType[] = header.map((_, c) => {
		if (c === 0) return 'text';
		const forced = overrides?.[c];
		return forced ?? inferColumnType(columns(c));
	});

	const used = new Set<string>();
	const properties: Property[] = header.map((h, c) => {
		let name = unguardFormula(h).replace(/\s+/g, ' ').trim().slice(0, 100) || `Column ${c + 1}`;
		for (let n = 2; used.has(name.toLowerCase()); n++) name = `${name.slice(0, 94)} ${n}`;
		used.add(name.toLowerCase());
		return { id: c === 0 ? 'title' : `c${c}`, name, type: c === 0 ? 'title' : types[c]! === 'text' ? 'text' : types[c]! };
	});
	const schema = databaseSchemaSchema.parse({ properties, views: [{ id: 'table', type: 'table', name: 'Table' }] });

	const rows: CsvPlan['rows'] = [];
	let skipped = 0;
	for (const r of body) {
		const props: Record<string, string | number | boolean> = {};
		for (let c = 0; c < width; c++) {
			const v = unguardFormula(r[c] ?? '');
			if (v.trim() === '') continue;
			const type = properties[c]!.type as 'title' | 'text' | 'number' | 'checkbox' | 'date' | 'url';
			const value = coerceCell(type, v);
			if (value === undefined) skipped++;
			else if (value !== null) props[properties[c]!.id] = value;
		}
		if (Object.keys(props).length > 0) rows.push(props); // a line of empty cells is not a row
	}
	return { schema, rows, types, skipped };
}

const skippedWarning = (n: number) => `${n} ${n === 1 ? 'value did' : 'values did'} not fit the type of ${n === 1 ? 'its' : 'their'} column and ${n === 1 ? 'was' : 'were'} left empty.`;

function recordsOf(text: string): string[][] {
	try {
		return parseCsv(text);
	} catch (e) {
		if (e instanceof CsvError) error(e.status, e.message);
		throw e;
	}
}

export async function importCsvDatabase(userId: string, req: ImportRequest): Promise<ImportedPage & { rows: number; columns: number; skipped: number }> {
	let plan: CsvPlan;
	try {
		plan = planCsvImport(parseCsv(req.text), readTypes(req.types));
	} catch (e) {
		if (e instanceof CsvError) error(e.status, e.message);
		throw e;
	}
	const title = titleFromFilename(req.filename, 'Imported table');
	const page = await createPage(userId, { kind: 'database', parent_id: req.parentId, title }); // validates the parent
	try {
		await updatePage(userId, page.id, { schema: plan.schema });
		// One batch per ROWS_PER_BATCH rows (a batch is a single D1 round trip and one transaction), so 5,000 rows stay far
		// below the per-request query limit. The search text is written exactly as createRow does, so imported rows are found.
		const insert = env.DB.prepare(
			`INSERT INTO db_rows (id, user_id, page_id, props, search_text, position, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)`
		);
		const now = Date.now();
		for (let at = 0; at < plan.rows.length; at += ROWS_PER_BATCH) {
			await env.DB.batch(
				plan.rows.slice(at, at + ROWS_PER_BATCH).map((props, i) =>
					insert.bind(crypto.randomUUID(), userId, page.id, JSON.stringify(props), fold(rowSearchText(plan.schema.properties, props)), at + i + 1, now)
				)
			);
		}
	} catch (e) {
		await discard(userId, page.id);
		throw e;
	}
	const warnings: string[] = [];
	const typed = plan.schema.properties.filter((p) => p.type !== 'title' && p.type !== 'text').length;
	if (typed === 0 && plan.schema.properties.length > 1) warnings.push('All columns were imported as text.');
	if (plan.skipped > 0) warnings.push(skippedWarning(plan.skipped));
	return { id: page.id, title, kind: 'database', url: `/p/${page.id}`, warnings, rows: plan.rows.length, columns: plan.schema.properties.length, skipped: plan.skipped };
}

export type CsvPreview = {
	rows: number;
	/** how many rows the target database has now and the most it can hold (existing database only) */
	existing_rows?: number;
	row_limit: number;
	columns: { index: number; name: string; inferred: ColumnType; samples: string[]; match: { id: string; name: string; type: string } | null }[];
};

/**
 * What an import into an existing database would do, without writing anything: per CSV column its inferred type and the
 * property with the same name (if any). `pageId` null = a new database (no matches).
 */
export async function previewCsvImport(userId: string, pageId: string | null, req: ImportRequest): Promise<CsvPreview> {
	const records = recordsOf(req.text);
	if (records.length === 0) error(400, 'The file is empty.');
	if (records[0]!.length > CSV_MAX_COLS) error(413, `The file has more than ${CSV_MAX_COLS} columns.`);
	const preview = previewCsv(records);
	let properties: Property[] = [];
	let existingRows: number | undefined;
	if (pageId) {
		const page = await getPage(userId, pageId);
		if (page.kind !== 'database') error(400, 'target page is not a database');
		properties = (page.schema ?? defaultDatabaseSchema()).properties;
		const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM db_rows WHERE page_id = ?1 AND user_id = ?2').bind(pageId, userId).first<{ n: number }>();
		existingRows = count?.n ?? 0;
	}
	const byName = new Map(properties.map((p) => [p.name.trim().toLowerCase(), p]));
	return {
		rows: preview.rows,
		...(existingRows !== undefined ? { existing_rows: existingRows } : {}),
		row_limit: LIMITS.rows,
		columns: preview.columns.map((c) => {
			const p = byName.get(c.name.toLowerCase());
			return { ...c, match: p && IMPORTABLE_PROPERTY_TYPES.includes(p.type) ? { id: p.id, name: p.name, type: p.type } : null };
		})
	};
}

/**
 * Imports CSV rows into an EXISTING database. Without a mapping, columns are matched to properties by name (case-insensitive)
 * and unmatched columns become new properties of the inferred type (up to the property limit). With a mapping (one entry per
 * column) each column goes to a property id, becomes a new property (optionally of a chosen type) or is skipped.
 */
export async function importCsvIntoDatabase(
	userId: string,
	pageId: string,
	req: ImportRequest
): Promise<{ id: string; title: string; rows: number; columns: number; added_properties: number; skipped: number; warnings: string[] }> {
	const page = await getPage(userId, pageId);
	if (page.kind !== 'database') error(400, 'target page is not a database');
	if (page.trashed_at !== null) error(409, 'cannot import into a trashed database');
	const settings = await getPageSettings(userId, pageId);
	if (settings.locked) error(423, 'database is locked');

	const records = recordsOf(req.text);
	if (records.length === 0) error(400, 'The file is empty.');
	const header = records[0]!;
	if (header.length > CSV_MAX_COLS) error(413, `The file has more than ${CSV_MAX_COLS} columns.`);
	const body = records.slice(1);
	const width = header.length;
	const mapping = readMapping(req.mapping);
	if (mapping && mapping.length !== width) error(400, `mapping has ${mapping.length} entries but the file has ${width} columns`);
	body.forEach((r, i) => {
		for (let c = width; c < r.length; c++) {
			if (r[c]!.trim() !== '') error(400, `Row ${i + 2} has more values than the header has columns (${width}).`);
		}
	});

	const countRow = await env.DB.prepare('SELECT COUNT(*) AS n, COALESCE(MAX(position), 0) AS max_pos FROM db_rows WHERE page_id = ?1 AND user_id = ?2')
		.bind(pageId, userId)
		.first<{ n: number; max_pos: number }>();
	const existingCount = countRow?.n ?? 0;
	const maxPos = countRow?.max_pos ?? 0;
	if (existingCount + body.length > LIMITS.rows) {
		error(
			413,
			`A database holds at most ${LIMITS.rows.toLocaleString('en-US')} rows: this one has ${existingCount.toLocaleString('en-US')} and the file adds ${body.length.toLocaleString('en-US')}.`
		);
	}

	const baseSchema: DatabaseSchema = structuredClone(page.schema ?? defaultDatabaseSchema());
	const byName = new Map(baseSchema.properties.map((p) => [p.name.trim().toLowerCase(), p]));
	const usedPropIds = new Set(baseSchema.properties.map((p) => p.id));
	const warnings: string[] = [];
	let schemaChanged = false;
	let addedProperties = 0;
	let skipped = 0;
	const mappedTo = new Set<string>();

	const colProps: (Property | null)[] = header.map((rawH, c) => {
		const name = unguardFormula(rawH).replace(/\s+/g, ' ').trim().slice(0, 100) || `Column ${c + 1}`;
		const entry = mapping?.[c];
		if (entry?.target === 'skip') return null;
		let existing: Property | undefined;
		if (entry && entry.target !== 'new') {
			existing = baseSchema.properties.find((p) => p.id === entry.target);
			if (!existing) error(400, `Column ${c + 1} ("${name}"): there is no property "${entry.target}" in this database`);
			if (!IMPORTABLE_PROPERTY_TYPES.includes(existing.type)) error(400, `Column ${c + 1} ("${name}"): a ${existing.type.replace('_', '-')} property cannot be filled from a CSV file`);
			if (mappedTo.has(existing.id)) error(400, `Two columns are mapped to "${existing.name}"`);
		} else if (!entry) {
			existing = byName.get(name.toLowerCase());
			if (existing && !IMPORTABLE_PROPERTY_TYPES.includes(existing.type)) {
				warnings.push(`Skipped column "${name}": a ${existing.type.replace('_', '-')} property cannot be filled from a CSV file.`);
				return null;
			}
		}
		if (existing) {
			mappedTo.add(existing.id);
			return existing;
		}
		if (baseSchema.properties.length >= LIMITS.properties) {
			warnings.push(`Skipped column "${name}" (property limit reached).`);
			return null;
		}
		const colValues = body.map((r) => unguardFormula(r[c] ?? ''));
		const type: ImportType = entry?.type ?? inferColumnType(colValues);
		let unique = name;
		for (let n = 2; byName.has(unique.toLowerCase()); n++) unique = `${name.slice(0, 94)} ${n}`;
		let id = `c_${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`;
		while (usedPropIds.has(id)) id = `c_${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`;
		usedPropIds.add(id);
		const prop: Property = { id, name: unique, type, ...(type === 'select' || type === 'multi_select' ? { options: [] } : {}) };
		baseSchema.properties.push(prop);
		byName.set(unique.toLowerCase(), prop);
		mappedTo.add(id);
		schemaChanged = true;
		addedProperties++;
		return prop;
	});

	const ensureOption = (prop: Property, label: string): string | null => {
		const trimmed = label.trim().slice(0, 60);
		if (!trimmed) return null;
		prop.options ??= [];
		const found = prop.options.find((o) => o.name.trim().toLowerCase() === trimmed.toLowerCase());
		if (found) return found.id;
		if (prop.options.length >= LIMITS.options) return null;
		const opt = {
			id: crypto.randomUUID().replace(/-/g, '').slice(0, 8),
			name: trimmed,
			color: COLORS[prop.options.length % COLORS.length]! as Color
		};
		prop.options.push(opt);
		schemaChanged = true;
		return opt.id;
	};

	const newRows: Record<string, CellValue>[] = [];
	for (const r of body) {
		const props: Record<string, CellValue> = {};
		for (let c = 0; c < width; c++) {
			const prop = colProps[c];
			if (!prop) continue;
			const v = unguardFormula(r[c] ?? '');
			if (v.trim() === '') continue;
			switch (prop.type) {
				case 'select': {
					const oid = ensureOption(prop, v);
					if (oid) props[prop.id] = oid;
					else skipped++;
					break;
				}
				case 'multi_select': {
					const ids = v
						.split(';')
						.map((s) => ensureOption(prop, s))
						.filter((x): x is string => x !== null);
					if (ids.length) props[prop.id] = [...new Set(ids)];
					else skipped++;
					break;
				}
				case 'title':
				case 'text':
				case 'number':
				case 'checkbox':
				case 'date':
				case 'url': {
					const value = coerceCell(prop.type, v, LIMITS.textChars);
					if (value === undefined) skipped++;
					else if (value !== null) props[prop.id] = value;
					break;
				}
			}
		}
		if (Object.keys(props).length > 0) newRows.push(props);
	}
	if (skipped > 0) warnings.push(skippedWarning(skipped));

	if (schemaChanged) await updatePage(userId, pageId, { schema: databaseSchemaSchema.parse(baseSchema) });

	const insert = env.DB.prepare(
		`INSERT INTO db_rows (id, user_id, page_id, props, search_text, position, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)`
	);
	const now = Date.now();
	for (let at = 0; at < newRows.length; at += ROWS_PER_BATCH) {
		await env.DB.batch(
			newRows.slice(at, at + ROWS_PER_BATCH).map((props, i) =>
				insert.bind(crypto.randomUUID(), userId, pageId, JSON.stringify(props), fold(rowSearchText(baseSchema.properties, props)), maxPos + at + i + 1, now)
			)
		);
	}
	return { id: pageId, title: page.title, rows: newRows.length, columns: colProps.filter(Boolean).length, added_properties: addedProperties, skipped, warnings };
}
