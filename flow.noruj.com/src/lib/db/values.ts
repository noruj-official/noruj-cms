// Cell values for databases: validation, emptiness, plain text, ordering, number formatting. PURE: no DOM, no Svelte, no
// server imports, no clock, no randomness (ids are passed in through `ctx.newId`). Used by the server (validation, search
// text), the client store and every view, in the browser and in workerd.
//
// Rules shared by the whole query layer (filter / sort / group / calc / query):
//   * select / multi_select ids that no longer exist in `property.options` are IGNORED: such a cell counts as empty
//     (or loses just the stale ids). They never throw and never show up as a group of their own.
//   * created_time / last_edited_time are not stored; their "value" is the row timestamp in epoch milliseconds
//     (`rowValue` returns it), so every function here accepts that number for those two types.
//   * error messages of `normalizeValue` never contain the property name: callers prefix it ("Status: unknown option").

import { COLORS, COMPUTED_TYPES, LIMITS } from './types.js';
import type { CellValue, ChecklistItem, Color, Property, PropertyConfig, PropertyType, SelectOption, ValueCheck } from './types.js';
import { dayPart, formatTimestamp, parseDateValue } from './dates.js';
import { iconFileKey } from '../page-icon.js';

export type ValueCtx = {
	/** normalizeValue: makes ids for checklist items that arrive without one. Must return /^[a-zA-Z0-9_-]{1,40}$/ ids. */
	newId?: () => string;
	/** valueToText: prefix checklist items with "[x] " / "[ ] " (CSV export). Default: the plain item texts. */
	checklistMarks?: boolean;
	/** valueToText: titles for relation ids (without it a relation has no text). */
	relationTitle?: (rowId: string) => string | undefined;
	/** valueToText: locale for created/last-edited time text (default: the runtime's). */
	locale?: string;
};

/** The parts of a row the query layer reads (a `RowSummary` fits). */
export type RowLike = { props: Record<string, CellValue>; created_at: number; updated_at: number };

const ITEM_ID_RE = /^[a-zA-Z0-9_-]{1,40}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ok = (value: CellValue): ValueCheck => ({ ok: true, value });
const fail = (error: string): ValueCheck => ({ ok: false, error });
const clip = (s: string): string => (s.length > 40 ? `${s.slice(0, 40)}...` : s);

export const isComputedType = (type: PropertyType): boolean => (COMPUTED_TYPES as readonly string[]).includes(type);

/** Text comparison form: Unicode-compatibility normalised and lower-cased (the same fold search uses). */
export const foldText = (s: string): string => s.normalize('NFKC').toLowerCase();

// ---------------------------------------------------------------------------------------------------- options
/** Position of an option id in `property.options`, or -1. */
export function optionIndex(property: Property, id: string): number {
	const options = property.options;
	if (!options) return -1;
	for (let i = 0; i < options.length; i++) if (options[i].id === id) return i;
	return -1;
}
export const optionById = (property: Property, id: unknown): SelectOption | undefined =>
	typeof id === 'string' ? property.options?.[optionIndex(property, id)] : undefined;

/** The colour for the n-th generated option (colours cycle, skipping gray first so new tags stand out). */
export const cycleColor = (n: number): Color => COLORS[(((n % 7) + 7) % 7) + 1];

/** Ids of a select / multi_select value that still exist in the property, in stored order, without duplicates. */
export function liveIds(property: Property, value: unknown): string[] {
	if (typeof value === 'string') return optionIndex(property, value) >= 0 ? [value] : [];
	if (!Array.isArray(value)) return [];
	const out: string[] = [];
	for (const id of value) if (typeof id === 'string' && optionIndex(property, id) >= 0 && !out.includes(id)) out.push(id);
	return out;
}

// ------------------------------------------------------------------------------------------------ validation
function normText(value: unknown, max: number, emptyIsNull: boolean): ValueCheck {
	if (value === null) return ok(emptyIsNull ? null : '');
	if (typeof value !== 'string') return fail('must be text');
	if (value.length > max) return fail(`is too long (at most ${max.toLocaleString('en-US')} characters)`);
	return ok(value === '' && emptyIsNull ? null : value);
}

function strings(value: unknown, max: number, what: string): string[] | string {
	if (!Array.isArray(value)) return `must be a list of ${what}`;
	if (value.length > Math.max(1000, max * 4)) return `has too many entries (at most ${max})`;
	for (const v of value) if (typeof v !== 'string') return `must be a list of ${what}`;
	return value as string[];
}

function normChecklist(value: unknown, ctx?: ValueCtx): ValueCheck {
	if (!Array.isArray(value)) return fail('must be a list of checklist items');
	if (value.length === 0) return ok(null);
	if (value.length > LIMITS.checklistItems) return fail(`has too many items (at most ${LIMITS.checklistItems})`);
	const used = new Set<string>();
	for (const raw of value) {
		const id = (raw as { id?: unknown } | null)?.id;
		if (typeof id === 'string' && ITEM_ID_RE.test(id)) {
			if (used.has(id)) return fail('has two items with the same id');
			used.add(id);
		}
	}
	let counter = 0;
	const makeId = (): string => {
		const generated = ctx?.newId?.();
		if (typeof generated === 'string' && ITEM_ID_RE.test(generated) && !used.has(generated)) return generated;
		let id: string;
		do id = `i${++counter}`;
		while (used.has(id));
		return id;
	};
	const items: ChecklistItem[] = [];
	for (const raw of value) {
		if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('has an item that is not an object');
		const { id, text, done } = raw as { id?: unknown; text?: unknown; done?: unknown };
		if (typeof text !== 'string') return fail('has an item whose text is not text');
		if (text.length > LIMITS.checklistTextChars) return fail(`has an item longer than ${LIMITS.checklistTextChars} characters`);
		if (done !== undefined && typeof done !== 'boolean') return fail('has an item whose done flag is not true/false');
		if (id !== undefined && id !== null && (typeof id !== 'string' || !ITEM_ID_RE.test(id))) return fail('has an item with an invalid id');
		let itemId: string;
		if (typeof id === 'string') itemId = id;
		else {
			itemId = makeId();
			used.add(itemId);
		}
		items.push({ id: itemId, text, done: done === true });
	}
	return ok(items);
}

/**
 * Strict validation + canonicalisation of one incoming cell value for `property` (exactly the shapes documented in
 * types.ts). `null` / `undefined` clear the cell; canonical empties are `null` (title: ""), so `false`, "", [] and an
 * empty checklist all come back as `null`. Never throws.
 *   title/text/url   string <= limits           number    finite number (-0 -> 0)
 *   select           an existing option id      multi     existing option ids, de-duplicated, <= 50
 *   date             a valid date text; "a/a" -> "a"; start > end, mixed shapes and non-dates are refused
 *   checkbox         true | false | null        checklist items {id?, text, done?}; missing ids come from ctx.newId
 *   relation         uuids, lower-cased, de-duplicated, <= 100       media  "file:<key>", de-duplicated, <= 20
 *   created_time / last_edited_time   always refused (derived from the row)
 */
export function normalizeValue(property: Property, raw: unknown, ctx?: ValueCtx): ValueCheck {
	const value = raw === undefined ? null : raw;
	switch (property.type) {
		case 'title':
			return normText(value, LIMITS.textChars, false);
		case 'text':
			return normText(value, LIMITS.textChars, true);
		case 'url':
			return normText(value, LIMITS.urlChars, true);
		case 'number':
			if (value === null) return ok(null);
			if (typeof value !== 'number' || !Number.isFinite(value)) return fail('must be a finite number');
			return ok(value === 0 ? 0 : value);
		case 'select':
			if (value === null || value === '') return ok(null);
			if (typeof value !== 'string') return fail('must be an option id');
			return optionIndex(property, value) >= 0 ? ok(value) : fail(`has an unknown option "${clip(value)}"`);
		case 'multi_select': {
			if (value === null) return ok(null);
			const list = strings(value, LIMITS.options, 'option ids');
			if (typeof list === 'string') return fail(list);
			const out: string[] = [];
			for (const id of list) {
				if (optionIndex(property, id) < 0) return fail(`has an unknown option "${clip(id)}"`);
				if (!out.includes(id)) out.push(id);
			}
			if (out.length > LIMITS.options) return fail(`has too many options (at most ${LIMITS.options})`);
			return ok(out.length === 0 ? null : out);
		}
		case 'date': {
			if (value === null || value === '') return ok(null);
			const p = parseDateValue(value);
			if (!p) {
				return fail(
					typeof value === 'string' && value.includes('/') && value.length <= 33
						? 'is not a valid date range (both ends need the same shape and the start must not be after the end)'
						: 'is not a valid date (use YYYY-MM-DD or YYYY-MM-DDTHH:mm, or start/end)'
				);
			}
			return ok(p.end === null || p.end === p.start ? p.start : `${p.start}/${p.end}`);
		}
		case 'checkbox':
			if (value === null || value === false) return ok(null);
			return value === true ? ok(true) : fail('must be true or false');
		case 'checklist':
			return value === null ? ok(null) : normChecklist(value, ctx);
		case 'relation': {
			if (value === null) return ok(null);
			const list = strings(value, LIMITS.relationRows, 'row ids');
			if (typeof list === 'string') return fail(list);
			const out: string[] = [];
			for (const id of list) {
				if (!UUID_RE.test(id)) return fail(`has an invalid row id "${clip(id)}"`);
				const lower = id.toLowerCase();
				if (!out.includes(lower)) out.push(lower);
			}
			if (out.length > LIMITS.relationRows) return fail(`has too many rows (at most ${LIMITS.relationRows})`);
			return ok(out.length === 0 ? null : out);
		}
		case 'media': {
			if (value === null) return ok(null);
			const list = strings(value, LIMITS.mediaFiles, 'files');
			if (typeof list === 'string') return fail(list);
			const out: string[] = [];
			for (const f of list) {
				if (!f.startsWith('file:') || iconFileKey(f) === null) return fail(`has an invalid file reference "${clip(f)}"`);
				if (!out.includes(f)) out.push(f);
			}
			if (out.length > LIMITS.mediaFiles) return fail(`has too many files (at most ${LIMITS.mediaFiles})`);
			return ok(out.length === 0 ? null : out);
		}
		case 'created_time':
		case 'last_edited_time':
			return fail('is computed from the row and can not be set');
		default:
			return fail('has an unknown property type');
	}
}

/** The value a new row gets for the property. */
export const defaultValue = (property: Property): CellValue => (property.type === 'title' ? '' : null);

// ----------------------------------------------------------------------------------------------- emptiness
const isItem = (x: unknown): x is ChecklistItem =>
	!!x && typeof x === 'object' && !Array.isArray(x) && typeof (x as ChecklistItem).text === 'string';

/**
 * The value as the query layer sees it: stale option ids dropped, malformed data ignored, canonical empty = null.
 * (title/text/url "" -> null, checkbox only `true`, multi_select [] -> null, invalid dates -> null ...)
 */
export function cleanValue(property: Property, value: unknown): CellValue {
	if (value === null || value === undefined) return null;
	switch (property.type) {
		case 'title':
		case 'text':
		case 'url':
			return typeof value === 'string' && value !== '' ? value : null;
		case 'number':
		case 'created_time':
		case 'last_edited_time':
			return typeof value === 'number' && Number.isFinite(value) ? value : null;
		case 'select':
			return typeof value === 'string' && optionIndex(property, value) >= 0 ? value : null;
		case 'multi_select': {
			const live = liveIds(property, value);
			return live.length === 0 ? null : live;
		}
		case 'date':
			return parseDateValue(value) ? (value as string) : null;
		case 'checkbox':
			return value === true ? true : null;
		case 'checklist': {
			if (!Array.isArray(value)) return null;
			const items = value.filter(isItem).map((i) => ({ id: typeof i.id === 'string' ? i.id : '', text: i.text, done: i.done === true }));
			return items.length === 0 ? null : items;
		}
		case 'relation':
		case 'media': {
			if (!Array.isArray(value)) return null;
			const out = value.filter((v): v is string => typeof v === 'string' && v !== '');
			return out.length === 0 ? null : out;
		}
		default:
			return null;
	}
}

/** Is the cell empty: absent, null, "", [], false, a non-finite number, an invalid date, only stale option ids. */
export const isEmpty = (property: Property, value: unknown): boolean => cleanValue(property, value) === null;

/** The value of a property in a row: the stored cell, or the row timestamp (ms) for created / last-edited time. */
export function rowValue(property: Property, row: RowLike): CellValue {
	if (property.type === 'created_time') return row.created_at;
	if (property.type === 'last_edited_time') return row.updated_at;
	const v = row.props?.[property.id];
	return v === undefined ? null : v;
}

// ------------------------------------------------------------------------------------------------- plain text
/**
 * Plain text of a value, for search, CSV and the text filters: select -> option NAME(s) (", "-joined), date -> the stored
 * ISO text, number -> `String(n)` (locale independent), checkbox -> "true" or "", checklist -> the item texts (one per line;
 * "[x] " / "[ ] " prefixed with `ctx.checklistMarks`), relation -> the target titles from `ctx.relationTitle` (else ""),
 * media -> "", created/last-edited -> local "YYYY-MM-DDTHH:mm" of the timestamp. Stale option ids give "".
 */
export function valueToText(property: Property, value: unknown, ctx?: ValueCtx): string {
	const v = cleanValue(property, value);
	if (v === null) return '';
	switch (property.type) {
		case 'title':
		case 'text':
		case 'url':
		case 'date':
			return v as string;
		case 'number':
			return String(v);
		case 'select':
		case 'multi_select':
			return liveIds(property, v)
				.map((id) => optionById(property, id)?.name ?? '')
				.join(', ');
		case 'checkbox':
			return 'true';
		case 'checklist':
			return (v as ChecklistItem[]).map((i) => (ctx?.checklistMarks ? `${i.done ? '[x]' : '[ ]'} ${i.text}` : i.text)).join('\n');
		case 'relation':
			return ctx?.relationTitle
				? (v as string[])
						.map((id) => ctx.relationTitle?.(id) ?? '')
						.filter(Boolean)
						.join(', ')
				: '';
		case 'media':
			return '';
		case 'created_time':
		case 'last_edited_time':
			return formatTimestamp(v as number, { dateFormat: 'iso', time: true, hour12: false }, ctx?.locale).replace(' ', 'T');
		default:
			return '';
	}
}

// ------------------------------------------------------------------------------------------------- ordering
/** Precomputed sort key of one cell (sort.ts builds them once per row so a sort does no per-compare cleaning). */
export type SortKey = { empty: boolean; kind: 'num' | 'text' | 'str' | 'arr'; k: number | string | number[] };
const EMPTY_KEY: SortKey = { empty: true, kind: 'num', k: 0 };

const norm16 = (half: string): string => (half.length === 10 ? `${half}T00:00` : half);

export function sortKey(property: Property, value: unknown): SortKey {
	const v = cleanValue(property, value);
	if (property.type === 'checkbox') return { empty: false, kind: 'num', k: v === true ? 1 : 0 };
	if (v === null) return EMPTY_KEY;
	switch (property.type) {
		case 'title':
		case 'text':
		case 'url':
			return { empty: false, kind: 'text', k: v as string };
		case 'number':
		case 'created_time':
		case 'last_edited_time':
			return { empty: false, kind: 'num', k: v as number };
		case 'select':
			return { empty: false, kind: 'num', k: optionIndex(property, v as string) };
		case 'multi_select':
			return {
				empty: false,
				kind: 'arr',
				k: (v as string[]).map((id) => optionIndex(property, id)).sort((a, b) => a - b)
			};
		case 'date': {
			const p = parseDateValue(v);
			return p ? { empty: false, kind: 'str', k: norm16(p.start) + norm16(p.end ?? p.start) } : EMPTY_KEY;
		}
		case 'checklist': {
			const items = v as ChecklistItem[];
			return { empty: false, kind: 'num', k: items.filter((i) => i.done).length / items.length };
		}
		case 'relation':
		case 'media':
			return { empty: false, kind: 'num', k: (v as string[]).length };
		default:
			return EMPTY_KEY;
	}
}

let collator: Intl.Collator | undefined;
const collate = (a: string, b: string): number => {
	collator ??= new Intl.Collator(undefined, { numeric: true, sensitivity: 'accent' });
	return collator.compare(a, b);
};

/** Ascending order of two keys; empty keys come LAST. Returns -1, 0 or 1. */
export function compareKeys(a: SortKey, b: SortKey): number {
	if (a.empty || b.empty) return a.empty === b.empty ? 0 : a.empty ? 1 : -1;
	const x = a.k;
	const y = b.k;
	if (typeof x === 'number' && typeof y === 'number') return x < y ? -1 : x > y ? 1 : 0;
	if (typeof x === 'string' && typeof y === 'string') {
		if (a.kind === 'text') {
			const c = collate(x, y);
			return c < 0 ? -1 : c > 0 ? 1 : 0;
		}
		return x < y ? -1 : x > y ? 1 : 0;
	}
	if (Array.isArray(x) && Array.isArray(y)) {
		const n = Math.min(x.length, y.length);
		for (let i = 0; i < n; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
		return x.length === y.length ? 0 : x.length < y.length ? -1 : 1;
	}
	return 0;
}

/**
 * A total order over the values of one property, ASCENDING, empty values last. Text compares naturally (numbers inside
 * text by value, case-insensitive, accent-aware); select by option order; multi_select by the option positions of its
 * choices; date by start then end (all-day = 00:00); checklist by completed share; relation/media by count; checkbox
 * unchecked < checked (never empty). For descending order negate the result ONLY when both are non-empty (sort.ts does).
 */
export const compareValues = (property: Property, a: unknown, b: unknown): number =>
	compareKeys(sortKey(property, a), sortKey(property, b));

// ------------------------------------------------------------------------------------------------- numbers
const nfCache = new Map<string, Intl.NumberFormat>();
function numberFormat(locale: string | undefined, opts: Intl.NumberFormatOptions): Intl.NumberFormat {
	const key = `${locale ?? ''}|${JSON.stringify(opts)}`;
	let f = nfCache.get(key);
	if (!f) {
		try {
			f = new Intl.NumberFormat(locale, opts);
		} catch {
			f = new Intl.NumberFormat('en-US', opts);
		}
		if (nfCache.size > 100) nfCache.clear();
		nfCache.set(key, f);
	}
	return f;
}

/**
 * A number for display. `format`: plain (grouped digits), percent (the stored value is the FRACTION: 0.25 shows "25%"),
 * currency (`config.currency`, default USD). `config.decimals` fixes the digits shown (percent: after the percent
 * conversion); omitted = as typed (currency: the currency's usual digits); `opts.maxDecimals` caps the digits when `decimals` is omitted. '' for null / undefined / non-finite.
 */
export function displayNumber(
	value: number | null | undefined,
	config?: PropertyConfig,
	locale?: string,
	opts?: { maxDecimals?: number }
): string {
	if (typeof value !== 'number' || !Number.isFinite(value)) return '';
	const v = value === 0 ? 0 : value;
	const d = typeof config?.decimals === 'number' && config.decimals >= 0 && config.decimals <= 8 ? Math.trunc(config.decimals) : undefined;
	const digits: Intl.NumberFormatOptions =
		d !== undefined
			? { minimumFractionDigits: d, maximumFractionDigits: d }
			: { maximumFractionDigits: opts?.maxDecimals !== undefined && opts.maxDecimals >= 0 && opts.maxDecimals <= 8 ? Math.trunc(opts.maxDecimals) : 20 };
	if (config?.format === 'percent') return numberFormat(locale, { style: 'percent', ...digits }).format(v);
	if (config?.format === 'currency') {
		const code = typeof config.currency === 'string' && /^[A-Z]{3}$/.test(config.currency) ? config.currency : 'USD';
		const fmt: Intl.NumberFormatOptions = { style: 'currency', currency: code, ...(d === undefined ? {} : digits) };
		try {
			return numberFormat(locale, fmt).format(v);
		} catch {
			return `${code} ${numberFormat(locale, digits).format(v)}`;
		}
	}
	return numberFormat(locale, digits).format(v);
}

/** The text an editor shows for a number: the plain value; for percent the PERCENT figure (0.25 -> "25"). */
export function numberToInput(value: number | null | undefined, config?: PropertyConfig): string {
	if (typeof value !== 'number' || !Number.isFinite(value)) return '';
	return config?.format === 'percent' ? String(Number((value * 100).toPrecision(12))) : String(value);
}

function decimalSeparator(locale?: string): string {
	try {
		return new Intl.NumberFormat(locale).formatToParts(1.1).find((p) => p.type === 'decimal')?.value ?? '.';
	} catch {
		return '.';
	}
}

/**
 * Parses what a person typed into a number cell. Accepts group separators, a leading currency symbol or code, a trailing
 * "%", a unicode minus and exponents. '' -> `{ok: true, value: null}` (clear). With `config.format === 'percent'` (or a
 * typed "%") the figure is a percent: "25" and "25%" give 0.25. The locale decides which of "." / "," is the decimal
 * separator ("1,5" is read as 1.5 when it can only be a decimal). Anything else -> `{ok: false}`.
 */
export function parseNumberInput(text: string, config?: PropertyConfig, locale?: string): ValueCheck {
	if (typeof text !== 'string') return fail('is not a number');
	let t = text.trim().replace(/\u2212/g, '-');
	if (t === '') return ok(null);
	if (t.length > 64) return fail('is not a number');
	let percent = config?.format === 'percent';
	if (t.includes('%')) {
		percent = true;
		t = t.replace(/%/g, '');
	}
	const dec = decimalSeparator(locale);
	let n: number;
	if (/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t) && (dec === '.' || !t.includes('.') || /e/i.test(t))) n = Number(t);
	else {
		// digits with separators, an optional sign, and at most one currency symbol / code before or after
		const m = /^([+-]?)[^\d.,+-]*([+-]?)([\d.,]*\d[\d.,]*)[^\d.,+-]*$/.exec(t.replace(/[\s\u00a0\u202f']/g, ''));
		if (!m || (m[1] && m[2])) return fail('is not a number');
		const sign = m[1] === '-' || m[2] === '-' ? -1 : 1;
		let s = m[3];
		const hasDot = s.includes('.');
		const hasComma = s.includes(',');
		if (hasDot && hasComma) {
			// the separator that comes last is the decimal one
			const decChar = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',';
			const groupChar = decChar === '.' ? ',' : '.';
			s = s.split(groupChar).join('').replace(decChar, '.');
		} else if (hasDot || hasComma) {
			const only = hasDot ? '.' : ',';
			const parts = s.split(only);
			if (only === dec) {
				if (parts.length !== 2) return fail('is not a number');
				s = parts.join('.');
			} else if (parts.slice(1).every((p) => p.length === 3) && parts[0].length >= 1 && parts[0].length <= 3) {
				s = parts.join(''); // 1,234 / 1.234.567 : group separators
			} else if (parts.length === 2) {
				s = parts.join('.'); // 1,5 : a decimal written with the other separator
			} else return fail('is not a number');
		}
		if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return fail('is not a number');
		n = sign * Number(s);
	}
	if (!Number.isFinite(n)) return fail('is not a number');
	if (percent) n = Number((n / 100).toPrecision(15));
	return ok(n === 0 ? 0 : n);
}

// ---------------------------------------------------------------------------------------------------- links
/**
 * The href to use for a url cell: the normalised URL when the text parses as http(s) or mailto, else null (render plain
 * text). Never returns javascript:, data:, file: ... links.
 */
export function safeLink(raw: unknown): string | null {
	if (typeof raw !== 'string') return null;
	const t = raw.trim();
	if (t === '' || t.length > LIMITS.urlChars) return null;
	try {
		const u = new URL(t);
		if (u.protocol === 'http:' || u.protocol === 'https:') return u.hostname ? u.href : null;
		return u.protocol === 'mailto:' ? u.href : null;
	} catch {
		return null;
	}
}

/** The day part of a date value's start ("YYYY-MM-DD"), or null (used by group / calendar / prefill). */
export function startDay(value: unknown): string | null {
	const p = parseDateValue(value);
	return p ? dayPart(p.start) : null;
}
