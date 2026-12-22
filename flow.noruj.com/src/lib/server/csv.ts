// CSV for databases: an RFC 4180 parser and writer, cell formatting per property type, spreadsheet-formula
// protection and conservative column type inference. Pure (no Workers APIs) so it is unit-tested directly.
import { safeLink, valueToText } from '#lib/db/values.js';
import type { CellValue, Property } from '#lib/db/types.js';

export const CSV_MAX_ROWS = 5000; // data rows, matching the per-database row limit of the app
export const CSV_MAX_COLS = 30;
export const CSV_MAX_CELL_CHARS = 10_000; // rowValueSchema allows 10,000 characters per text value

export class CsvError extends Error {
	constructor(
		message: string,
		public status: 400 | 413 = 400
	) {
		super(message);
	}
}

// ------------------------------------------------------------------------------------------------ parsing

export type CsvLimits = { maxRecords?: number; maxCols?: number; maxCellChars?: number };

/** Picks `,`, `;` or tab from the first line (outside quotes); comma unless another one clearly wins. */
export function detectDelimiter(text: string): ',' | ';' | '\t' {
	const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
	let quoted = false;
	for (let i = 0; i < text.length; i++) {
		const c = text[i]!;
		if (c === '"') quoted = !quoted;
		else if (!quoted) {
			if (c === '\n' || c === '\r') break;
			if (c in counts) counts[c]!++;
		}
	}
	if (counts[',']! >= counts[';']! && counts[',']! >= counts['\t']!) return ',';
	return counts[';']! >= counts['\t']! ? ';' : '\t';
}

/**
 * Parses CSV into records of fields. Handles a BOM, CRLF/LF/CR line ends, quoted fields with commas, newlines and
 * doubled quotes, and skips blank lines. Linear time; throws CsvError (never loops or recurses) on malformed or
 * oversized input.
 */
export function parseCsv(input: string, limits: CsvLimits = {}): string[][] {
	const maxRecords = limits.maxRecords ?? CSV_MAX_ROWS + 1;
	const maxCols = limits.maxCols ?? CSV_MAX_COLS;
	const maxCell = limits.maxCellChars ?? CSV_MAX_CELL_CHARS;
	const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
	const delim = detectDelimiter(text);
	const d = delim.charCodeAt(0);
	const n = text.length;

	const records: string[][] = [];
	let record: string[] = [];
	let i = 0;

	const tooMany = () => new CsvError(`The file has more than ${maxRecords - 1} rows (the limit is ${maxRecords - 1}).`, 413);
	const endRecord = () => {
		// a line with nothing on it is not a record
		if (!(record.length === 1 && record[0] === '')) {
			if (records.length >= maxRecords) throw tooMany();
			records.push(record);
		}
		record = [];
	};
	const addField = (value: string) => {
		if (value.length > maxCell) throw new CsvError(`A cell is longer than ${maxCell.toLocaleString('en-US')} characters (row ${records.length + 1}).`, 413);
		if (record.length >= maxCols) throw new CsvError(`The file has more than ${maxCols} columns (the limit is ${maxCols}).`, 413);
		record.push(value);
	};

	while (i < n) {
		// start of a field
		if (text.charCodeAt(i) === 34) {
			let value = '';
			i++;
			for (;;) {
				const q = text.indexOf('"', i);
				if (q === -1) throw new CsvError(`A quoted value is never closed (row ${records.length + 1}).`);
				value += text.slice(i, q);
				if (text.charCodeAt(q + 1) === 34) {
					value += '"';
					i = q + 2;
					continue;
				}
				i = q + 1;
				break;
			}
			// text between the closing quote and the delimiter is kept as is (lenient)
			let j = i;
			while (j < n && text.charCodeAt(j) !== d && text.charCodeAt(j) !== 10 && text.charCodeAt(j) !== 13) j++;
			value += text.slice(i, j);
			i = j;
			addField(value);
		} else {
			let j = i;
			while (j < n) {
				const c = text.charCodeAt(j);
				if (c === d || c === 10 || c === 13) break;
				j++;
			}
			addField(text.slice(i, j));
			i = j;
		}
		// after a field: delimiter (another field follows), line end, or end of input
		const c = text.charCodeAt(i);
		if (c === d) {
			i++;
			if (i >= n) {
				addField(''); // trailing delimiter at the very end: one more, empty, field
				endRecord();
			}
		} else if (c === 10 || c === 13) {
			i += c === 13 && text.charCodeAt(i + 1) === 10 ? 2 : 1;
			endRecord();
		} else endRecord(); // end of input
	}
	return records;
}

// ------------------------------------------------------------------------------------------------ writing

/** RFC 4180 quoting: wrap in quotes (doubling any quote) when the value has a comma, quote, CR or LF. */
export function csvEscape(value: string): string {
	return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * Spreadsheet applications run cells that start with = + - @ (or tab / CR) as formulas, which lets a hostile cell read
 * or exfiltrate data from the sheet it is opened in. A leading apostrophe makes them plain text (OWASP's advice).
 */
export function guardFormula(value: string): string {
	return startsLikeFormula(value) ? `'${value}` : value;
}
/** Inverse of guardFormula, used on import so a round trip restores the original text. */
export function unguardFormula(value: string): string {
	return value.charCodeAt(0) === 39 && startsLikeFormula(value.slice(1)) ? value.slice(1) : value;
}
/** Starts (after any leading apostrophes, which would otherwise be mistaken for a guard) with = + - @ tab or CR. */
function startsLikeFormula(value: string): boolean {
	let i = 0;
	while (value.charCodeAt(i) === 39) i++;
	const c = value.charCodeAt(i);
	return c === 61 || c === 43 || c === 45 || c === 64 || c === 9 || c === 13;
}

export type Cell = { text: string; /** a real number: safe from formula injection and left unquoted */ numeric?: boolean };

/** One record, without a line terminator. */
export function csvLine(cells: (Cell | string)[]): string {
	return cells
		.map((c) => {
			const cell = typeof c === 'string' ? { text: c } : c;
			return csvEscape(cell.numeric ? cell.text : guardFormula(cell.text));
		})
		.join(',');
}

export type CsvProperty = { id: string; name: string; type: string; options?: { id: string; name: string }[] };
/** What a cell needs besides its own value: the row's timestamps (created / last edited are not stored in `props`) and linked-row titles. */
export type CsvRowMeta = { created_at?: number; updated_at?: number; relationTitle?: (rowId: string) => string | undefined };

/** How one stored value appears in a CSV cell. */
export function exportCell(prop: CsvProperty, value: unknown, meta: CsvRowMeta = {}): Cell {
	switch (prop.type) {
		case 'created_time':
		case 'last_edited_time': {
			const at = prop.type === 'created_time' ? meta.created_at : meta.updated_at;
			return { text: typeof at === 'number' && Number.isFinite(at) ? new Date(at).toISOString() : '' };
		}
		case 'relation':
			return { text: valueToText(prop as Property, value as CellValue, { relationTitle: meta.relationTitle }) };
		case 'number':
			return typeof value === 'number' && Number.isFinite(value) ? { text: String(value), numeric: true } : { text: '' };
		case 'checkbox':
			return { text: value === true ? 'true' : 'false' };
		case 'select': {
			if (typeof value !== 'string') return { text: '' };
			return { text: prop.options?.find((o) => o.id === value)?.name ?? value };
		}
		case 'multi_select': {
			if (!Array.isArray(value)) return { text: '' };
			const names = value.filter((v): v is string => typeof v === 'string').map((id) => prop.options?.find((o) => o.id === id)?.name ?? id);
			return { text: names.join('; ') };
		}
		case 'checklist':
		case 'date':
		case 'url':
			return { text: valueToText(prop as Property, value as CellValue, { checklistMarks: true }) };
		default:
			return { text: typeof value === 'string' ? value : typeof value === 'number' && Number.isFinite(value) ? String(value) : '' };
	}
}

export const csvHeader = (props: CsvProperty[]): string => csvLine(props.map((p) => p.name));
export const csvRow = (props: CsvProperty[], values: Record<string, unknown>, meta?: CsvRowMeta): string => csvLine(props.map((p) => exportCell(p, values[p.id], meta)));

/** A whole table as CSV text (CRLF line ends, one terminator after the last row). */
export function toCsv(header: string[], rows: (Cell | string)[][]): string {
	let out = `${csvLine(header)}\r\n`;
	for (const r of rows) out += `${csvLine(r)}\r\n`;
	return out;
}

// ------------------------------------------------------------------------------------------------ type inference

export type ColumnType = 'number' | 'checkbox' | 'date' | 'url' | 'text';

const NUMBER = /^-?(0|[1-9][0-9]{0,14})(\.[0-9]{1,15})?$/; // no leading zeros (ids, zip codes), exponent or thousands separators
const DATE = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/;

export function isIsoDate(v: string): boolean {
	const m = DATE.exec(v);
	if (!m) return false;
	const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
	const t = new Date(Date.UTC(y, mo - 1, d));
	return mo >= 1 && mo <= 12 && t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

/** Conservative: a column is only typed when EVERY non-empty value fits; otherwise it stays text. */
export function inferColumnType(values: string[]): ColumnType {
	let seen = 0;
	let number = true;
	let checkbox = true;
	let date = true;
	let url = true;
	for (const raw of values) {
		const v = raw.trim();
		if (v === '') continue;
		seen++;
		if (number && !NUMBER.test(v)) number = false;
		if (checkbox && v.toLowerCase() !== 'true' && v.toLowerCase() !== 'false') checkbox = false;
		if (date && !isIsoDate(v)) date = false;
		if (url && !safeLink(v)) url = false;
		if (!number && !checkbox && !date && !url) return 'text';
	}
	if (seen === 0) return 'text';
	return number ? 'number' : checkbox ? 'checkbox' : date ? 'date' : url ? 'url' : 'text';
}

// ------------------------------------------------------------------------------------------------ import helpers

/** Column types an imported CSV column can have (select / multi-select columns get their options from the cell texts). */
export const IMPORT_TYPES = ['text', 'number', 'checkbox', 'date', 'url', 'select', 'multi_select'] as const;
export type ImportType = (typeof IMPORT_TYPES)[number];
/** Property types a CSV column can be imported INTO (the others - checklist, relation, media, computed - have no text form). */
export const IMPORTABLE_PROPERTY_TYPES: readonly string[] = ['title', ...IMPORT_TYPES];

const LOOSE_NUMBER = /^-?[0-9]+(\.[0-9]+)?$/;

/**
 * One cell text as the value a column of `type` stores. `undefined` = the text does not fit the type (the importer leaves the
 * cell empty and counts it); `null` = it fits but there is nothing to store (an unchecked box). Select types are not handled here.
 */
export function coerceCell(type: 'title' | 'text' | 'number' | 'checkbox' | 'date' | 'url', raw: string, maxChars = CSV_MAX_CELL_CHARS): string | number | true | null | undefined {
	switch (type) {
		case 'title':
		case 'text':
			return raw.slice(0, maxChars);
		case 'number': {
			const t = raw.trim();
			const n = LOOSE_NUMBER.test(t) ? Number(t) : NaN;
			return Number.isFinite(n) ? n : undefined;
		}
		case 'checkbox': {
			const t = raw.trim().toLowerCase();
			return t === 'true' ? true : t === 'false' ? null : undefined;
		}
		case 'date': {
			const t = raw.trim();
			return isIsoDate(t) ? t : undefined;
		}
		case 'url': {
			const t = raw.trim();
			return t.length <= 2000 ? t : undefined;
		}
	}
}

export type CsvPreviewColumn = { index: number; name: string; inferred: ColumnType; samples: string[] };

/** What an import dialog shows before anything is written: per column its (cleaned) name, the inferred type and a few sample values. */
export function previewCsv(records: string[][]): { rows: number; columns: CsvPreviewColumn[] } {
	if (records.length === 0) throw new CsvError('The file is empty.');
	const header = records[0]!;
	const body = records.slice(1);
	const columns = header.map((h, c): CsvPreviewColumn => {
		const values = body.map((r) => unguardFormula(r[c] ?? ''));
		return {
			index: c,
			name: unguardFormula(h).replace(/\s+/g, ' ').trim().slice(0, 100) || `Column ${c + 1}`,
			inferred: inferColumnType(values),
			samples: values
				.filter((v) => v.trim() !== '')
				.slice(0, 3)
				.map((v) => v.slice(0, 60))
		};
	});
	return { rows: body.filter((r) => r.some((v) => v.trim() !== '')).length, columns };
}
