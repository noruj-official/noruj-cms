// Changing a property's type: how one stored cell value is converted, and how select options are built from existing text.
// PURE; never throws; every result is checked with `normalizeValue` for the target property, so a converted value is always
// storable. A conversion that loses the meaning of a cell returns null (the cell is cleared); nothing guesses.
//
//   text / title / url  <->  text / title / url      the string as is (cut at the target's limit => null when too long)
//   number  <->  text                              number -> "12.5" (percent: "25%"); text -> parseNumberInput, null if not a number
//   date    <->  text                              date -> its ISO text; text -> parseLooseDate (ISO, 2026/03/04, 03/04/2026,
//                                                  "Mar 4, 2026", times, "a -> b" ranges), null if it is no date
//   checkbox <-> text                              true -> "true"; text -> true for true/yes/y/1/x/checked/done/on, else null
//   select  <->  multi_select                      the same option (matched by id, then by name); multi -> select keeps the first
//   select / multi_select  <->  text               option names (", "-joined); text -> the options whose NAME matches
//                                                  (case-insensitive); unmatched names are dropped (use buildOptionsFromValues first)
//   checklist <-> text                             one item per line, "[x] " / "[ ] " prefix = done flag (ids from ctx.newId)
//   anything else (relation, media, computed times, number <-> date, ...)  -> null

import { LIMITS } from './types.js';
import type { CellValue, ChecklistItem, Property, PropertyConfig, SelectOption } from './types.js';
import { parseDateValue } from './dates.js';
import { cleanValue, cycleColor, foldText, liveIds, normalizeValue, numberToInput, optionById, parseNumberInput, valueToText } from './values.js';

export type ConvertCtx = {
	/** ids for new checklist items (and new options in buildOptionsFromValues) */
	newId?: () => string;
	locale?: string;
};

/** Longest option name that buildOptionsFromValues will create. */
export const OPTION_NAME_MAX = 60;
const ID_RE = /^[a-zA-Z0-9_-]{1,40}$/;

const isStringType = (t: string): boolean => t === 'title' || t === 'text' || t === 'url';

// ---------------------------------------------------------------------------------------------- loose dates
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const p2 = (n: number): string => String(n).padStart(2, '0');

function build(y: number, m: number, d: number, time: [number, number] | null): string | null {
	const text = `${String(y).padStart(4, '0')}-${p2(m)}-${p2(d)}${time ? `T${p2(time[0])}:${p2(time[1])}` : ''}`;
	return parseDateValue(text) ? text : null;
}
function clock(h: string | undefined, mi: string | undefined, ap: string | undefined): [number, number] | null | undefined {
	if (h === undefined || mi === undefined) return null; // no time given
	let hh = +h;
	if (ap) {
		const pm = ap.toLowerCase() === 'pm';
		if (hh < 1 || hh > 12) return undefined;
		hh = (hh % 12) + (pm ? 12 : 0);
	}
	return hh < 24 && +mi < 60 ? [hh, +mi] : undefined; // undefined = invalid time
}

function parseOneLoose(text: string, dateFormat: PropertyConfig['dateFormat']): string | null {
	const t = text.trim();
	if (!t || t.length > 40) return null;
	if (parseDateValue(t) && !t.includes('/')) return t;
	const TIME = String.raw`(?:[T\s]+(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*(AM|PM)?)?(?:\s*(?:Z|[+-]\d{2}:?\d{2}))?`;
	let m = new RegExp(String.raw`^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})${TIME}$`, 'i').exec(t);
	if (m) {
		const c = clock(m[4], m[5], m[6]);
		return c === undefined ? null : build(+m[1], +m[2], +m[3], c);
	}
	m = new RegExp(String.raw`^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})${TIME}$`, 'i').exec(t);
	if (m) {
		const a = +m[1];
		const b = +m[2];
		const dayFirst = a > 12 ? true : b > 12 ? false : dateFormat === 'eu';
		const c = clock(m[4], m[5], m[6]);
		return c === undefined ? null : dayFirst ? build(+m[3], b, a, c) : build(+m[3], a, b, c);
	}
	// "Mar 4, 2026", "March 4th 2026 9:30 PM", "Wed, Mar 4, 2026"
	m = new RegExp(String.raw`^(?:[A-Za-z]{3,9},?\s+)?([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})${TIME}$`, 'i').exec(t);
	if (m) {
		const mo = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1;
		const c = clock(m[4], m[5], m[6]);
		return mo === 0 || c === undefined ? null : build(+m[3], mo, +m[2], c);
	}
	// "4 Mar 2026"
	m = new RegExp(String.raw`^(?:[A-Za-z]{3,9},?\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})${TIME}$`, 'i').exec(t);
	if (m) {
		const mo = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1;
		const c = clock(m[4], m[5], m[6]);
		return mo === 0 || c === undefined ? null : build(+m[3], mo, +m[1], c);
	}
	return null;
}

/**
 * Reads a date typed or imported as text: ISO ("2026-03-04", "2026-03-04T09:30", "2026-03-04 09:30"), "2026/03/04",
 * "03/04/2026" (month first; day first when the first number is > 12 or `dateFormat` is 'eu'), "Mar 4, 2026", "4 March 2026"
 * (English month names), with an optional time ("9:30 PM", "14:30") and a ranges written "a -> b" or "a/b". A time zone
 * offset is ignored (floating local time). Returns a storable date value or null.
 */
export function parseLooseDate(text: string, dateFormat?: PropertyConfig['dateFormat']): string | null {
	if (typeof text !== 'string') return null;
	const t = text.trim();
	if (t === '') return null;
	if (parseDateValue(t)) return t;
	const parts = t.split(/\s*(?:\u2192|->|\u2013|\u2014|\sto\s)\s*/i);
	if (parts.length === 2) {
		const a = parseOneLoose(parts[0], dateFormat);
		const b = parseOneLoose(parts[1], dateFormat);
		if (!a || !b || a.length !== b.length) return null;
		return parseDateValue(`${a}/${b}`) ? (a === b ? a : `${a}/${b}`) : null;
	}
	return parseOneLoose(t, dateFormat);
}

// ------------------------------------------------------------------------------------------------- helpers
const TRUE_WORDS = new Set(['true', 't', 'yes', 'y', '1', 'x', 'checked', 'check', 'on', 'done', '\u2713', '\u2714', '\u2611']);

/** Option names of a text cell: split at commas, semicolons and line breaks. */
const splitNames = (text: string): string[] =>
	text
		.split(/[,;\n]/)
		.map((s) => s.trim())
		.filter(Boolean);

function optionIdByName(to: Property, name: string): string | null {
	const f = foldText(name.trim());
	if (!f) return null;
	return to.options?.find((o) => foldText(o.name) === f)?.id ?? null;
}

/** The option of `to` that stands for option `id` of `from`: the same id, else the same name. */
function mapOption(from: Property, to: Property, id: string): string | null {
	if (optionById(to, id)) return id;
	const name = optionById(from, id)?.name;
	return name ? optionIdByName(to, name) : null;
}

function textToChecklist(text: string, ctx?: ConvertCtx): ChecklistItem[] | null {
	const used = new Set<string>();
	let n = 0;
	const items: ChecklistItem[] = [];
	for (const line of text.split(/\r?\n/)) {
		const m = /^\s*(?:[-*]\s*)?(?:\[( |x|X)\]\s*)?(.*?)\s*$/.exec(line);
		const body = m?.[2] ?? '';
		if (!body) continue;
		let id = ctx?.newId?.();
		if (typeof id !== 'string' || !ID_RE.test(id) || used.has(id)) {
			do id = `i${++n}`;
			while (used.has(id));
		}
		used.add(id);
		items.push({ id, text: body.slice(0, LIMITS.checklistTextChars), done: m?.[1] === 'x' || m?.[1] === 'X' });
	}
	return items.length > 0 ? items.slice(0, LIMITS.checklistItems) : null;
}

function candidate(from: Property, to: Property, v: CellValue, ctx?: ConvertCtx): unknown {
	const fromType = from.type;
	const toType = to.type;
	const text = (): string => valueToText(from, v, { checklistMarks: true, locale: ctx?.locale });

	if (fromType === toType) return v;

	if (isStringType(toType)) {
		switch (fromType) {
			case 'title':
			case 'text':
			case 'url':
			case 'date':
			case 'select':
			case 'multi_select':
			case 'checklist':
			case 'checkbox':
			case 'created_time':
			case 'last_edited_time':
				return text();
			case 'number':
				return from.config?.format === 'percent' ? `${numberToInput(v as number, from.config)}%` : String(v);
			default:
				return null;
		}
	}
	// the source is text-like: parse it for the target
	if (isStringType(fromType)) {
		const s = v as string;
		switch (toType) {
			case 'number': {
				const r = parseNumberInput(s, to.config, ctx?.locale);
				return r.ok ? r.value : null;
			}
			case 'date':
				return parseLooseDate(s, to.config?.dateFormat);
			case 'checkbox':
				return TRUE_WORDS.has(s.trim().toLowerCase()) ? true : null;
			case 'select':
				return optionIdByName(to, s) ?? optionIdByName(to, splitNames(s)[0] ?? '');
			case 'multi_select': {
				const ids = splitNames(s)
					.map((n) => optionIdByName(to, n))
					.filter((id): id is string => id !== null);
				return ids.length > 0 ? ids : null;
			}
			case 'checklist':
				return textToChecklist(s, ctx);
			default:
				return null;
		}
	}
	if (fromType === 'select' && toType === 'multi_select') {
		const id = mapOption(from, to, v as string);
		return id ? [id] : null;
	}
	if (fromType === 'multi_select' && toType === 'select') {
		for (const id of liveIds(from, v)) {
			const mapped = mapOption(from, to, id);
			if (mapped) return mapped;
		}
		return null;
	}
	return null;
}

/**
 * Converts one stored value of property `from` into a value for property `to` (see the header for the table). Returns the
 * converted, validated value, or null when the cell is empty or cannot be represented. `to` should already carry the
 * options / config the new type needs. Never throws.
 */
export function convertValue(from: Property, to: Property, value: unknown, ctx?: ConvertCtx): CellValue {
	try {
		const v = cleanValue(from, value);
		if (v === null) return to.type === 'title' ? '' : null;
		const c = candidate(from, to, v, ctx);
		const checked = normalizeValue(to, c === undefined ? null : c, ctx?.newId ? { newId: ctx.newId } : undefined);
		return checked.ok ? checked.value : to.type === 'title' ? '' : null;
	} catch {
		return null;
	}
}

export type OptionsCtx = {
	/** makes option ids ([A-Za-z0-9_-]{1,40}); without it ids are "opt1", "opt2", ... */
	newId?: () => string;
	/** split cells at commas / semicolons / line breaks (default: when `prop.type` is multi_select) */
	multi?: boolean;
	/** options that already exist (kept first, matched by name, never duplicated) */
	existing?: readonly SelectOption[];
};

/**
 * Builds select / multi_select options from the distinct texts of a column, for a text -> select conversion. Reads
 * `row.props[prop.id]` (a string, or an array of strings); names are trimmed, cut at 60 characters, de-duplicated
 * case-insensitively (first spelling wins), kept in order of first appearance, at most LIMITS.options in all; new options
 * cycle through the colours. Returns the options to store on the property (existing ones first).
 */
export function buildOptionsFromValues(rows: readonly { props: Record<string, CellValue> }[], prop: Property, ctx: OptionsCtx = {}): SelectOption[] {
	const multi = ctx.multi ?? prop.type === 'multi_select';
	const options: SelectOption[] = [...(ctx.existing ?? [])].slice(0, LIMITS.options);
	const names = new Set(options.map((o) => foldText(o.name)));
	const ids = new Set(options.map((o) => o.id));
	let counter = 0;
	let fresh = 0;
	for (const row of rows) {
		const raw = row?.props?.[prop.id];
		const texts: string[] = [];
		if (typeof raw === 'string') texts.push(...(multi ? splitNames(raw) : [raw]));
		else if (typeof raw === 'number') texts.push(String(raw));
		else if (Array.isArray(raw)) for (const x of raw) if (typeof x === 'string') texts.push(x);
		for (const t of texts) {
			if (options.length >= LIMITS.options) return options;
			const name = t.trim().slice(0, OPTION_NAME_MAX).trim();
			const key = foldText(name);
			if (!name || names.has(key)) continue;
			let id = ctx.newId?.();
			if (typeof id !== 'string' || !ID_RE.test(id) || ids.has(id)) {
				do id = `opt${++counter}`;
				while (ids.has(id));
			}
			names.add(key);
			ids.add(id);
			options.push({ id, name, color: cycleColor(fresh++) });
		}
	}
	return options;
}
