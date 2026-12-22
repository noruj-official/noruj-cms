// Date helpers for databases. PURE: no DOM, no server imports, never reads the clock (callers pass "today").
//
// Model: dates are FLOATING LOCAL TIME, there is no timezone anywhere. A value is one of
//   "YYYY-MM-DD"  |  "YYYY-MM-DDTHH:mm"  |  "<start>/<end>"  (both halves of the same shape, start <= end).
// All calendar arithmetic runs on integer day numbers (days since 1970-01-01 in the proleptic Gregorian calendar), never on
// Date objects, so daylight-saving changes can not shift a result. Years 1..9999 are valid.
//
// Conventions every caller must know:
//   * "day" arguments are ISO day strings ("YYYY-MM-DD", or any date text whose first 10 characters are one: a time or a
//     range suffix is ignored) OR a JS Date. A Date is read with its LOCAL getters (that is the user's wall clock), so
//     `toIsoDate(new Date())` is "today" in the user's calendar. Results are always strings.
//   * months are 1..12 everywhere in this file (like the text), NOT 0..11 like Date#getMonth.
//   * weekdays are 0 = Sunday .. 6 = Saturday; `firstDay` (0 Sunday, 1 Monday, 6 Saturday) is the first column of a week.

import type { PropertyConfig } from './types.js';

export type DayInput = string | Date;
export type ParsedDate = {
	/** "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm" exactly as written. */
	start: string;
	/** Same shape as start (start <= end), or null for a single date. */
	end: string | null;
	hasTime: boolean;
};
export type GridDay = { date: string; inMonth: boolean };
export type FirstDay = 0 | 1 | 6;

const MIN_DAY = -719_162; // 0001-01-01
const MAX_DAY = 2_932_896; // 9999-12-31

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
const pad = (n: number, width = 2): string => String(n).padStart(width, '0');

export const isLeapYear = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/** Days in a month (month 1..12). */
export function daysInMonth(year: number, month: number): number {
	if (month === 2) return isLeapYear(year) ? 29 : 28;
	return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

// Howard Hinnant's civil-calendar algorithms (public domain): exact integer arithmetic, no Date involved.
function daysFromCivil(y: number, m: number, d: number): number {
	const yy = m <= 2 ? y - 1 : y;
	const era = Math.floor(yy / 400);
	const yoe = yy - era * 400;
	const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
	const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
	return era * 146_097 + doe - 719_468;
}
function civilFromDays(z0: number): [number, number, number] {
	const z = z0 + 719_468;
	const era = Math.floor(z / 146_097);
	const doe = z - era * 146_097;
	const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36_524) - Math.floor(doe / 146_096)) / 365);
	const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
	const mp = Math.floor((5 * doy + 2) / 153);
	const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
	const m = mp < 10 ? mp + 3 : mp - 9;
	return [yoe + era * 400 + (m <= 2 ? 1 : 0), m, d];
}

const validYmd = (y: number, m: number, d: number): boolean =>
	y >= 1 && y <= 9999 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);

/** Days since 1970-01-01 for a day string / Date, or null when it is not a real calendar day. */
export function dayNumber(day: DayInput): number | null {
	if (typeof day !== 'string') {
		if (!(day instanceof Date) || Number.isNaN(day.getTime())) return null;
		const y = day.getFullYear();
		return validYmd(y, day.getMonth() + 1, day.getDate()) ? daysFromCivil(y, day.getMonth() + 1, day.getDate()) : null;
	}
	if (day.length < 10) return null;
	const m = DAY_RE.exec(day.length === 10 ? day : day.slice(0, 10));
	if (!m || (day.length > 10 && day[10] !== 'T' && day[10] !== '/')) return null;
	const y = +m[1];
	const mo = +m[2];
	const d = +m[3];
	return validYmd(y, mo, d) ? daysFromCivil(y, mo, d) : null;
}

/** "YYYY-MM-DD" for a day number (clamped to years 1..9999). */
export function fromDayNumber(n: number): string {
	const [y, m, d] = civilFromDays(Math.min(MAX_DAY, Math.max(MIN_DAY, Math.trunc(n))));
	return `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
}

/** True for a real "YYYY-MM-DD" day (leap years and month lengths respected). */
export const isValidIsoDay = (text: unknown): boolean => typeof text === 'string' && text.length === 10 && dayNumber(text) !== null;

/** The day of a JS Date as "YYYY-MM-DD", read with LOCAL getters (the user's wall clock). '' for an invalid Date. */
export function toIsoDate(date: Date): string {
	const n = dayNumber(date);
	return n === null ? '' : fromDayNumber(n);
}
/** The local wall-clock minute of a JS Date as "YYYY-MM-DDTHH:mm". '' for an invalid Date. */
export function toIsoDateTime(date: Date): string {
	const day = toIsoDate(date);
	return day ? `${day}T${pad(date.getHours())}:${pad(date.getMinutes())}` : '';
}

/** `day` moved by `n` days (negative = back), as "YYYY-MM-DD"; '' when `day` is not a valid day. */
export function addDays(day: DayInput, n: number): string {
	const base = dayNumber(day);
	return base === null || !Number.isFinite(n) ? '' : fromDayNumber(base + Math.trunc(n));
}

const weekdayFromNumber = (n: number): number => (((n + 4) % 7) + 7) % 7; // 1970-01-01 was a Thursday
const normFirstDay = (firstDay: number): number => (Number.isInteger(firstDay) && firstDay >= 0 && firstDay <= 6 ? firstDay : 0);

/** Weekday of a day: 0 Sunday .. 6 Saturday; -1 when invalid. */
export function weekdayOf(day: DayInput): number {
	const n = dayNumber(day);
	return n === null ? -1 : weekdayFromNumber(n);
}

/** The first day of the week containing `day` ("YYYY-MM-DD"); '' when invalid. */
export function startOfWeek(day: DayInput, firstDay: number = 0): string {
	const n = dayNumber(day);
	if (n === null) return '';
	return fromDayNumber(n - ((weekdayFromNumber(n) - normFirstDay(firstDay) + 7) % 7));
}

/** Whole days from a to b (b - a, negative when b is earlier). 0 when either is not a valid day. */
export function daysBetween(a: DayInput, b: DayInput): number {
	const x = dayNumber(a);
	const y = dayNumber(b);
	return x === null || y === null ? 0 : y - x;
}

/**
 * The 6 x 7 grid of a month calendar. `month` is 1..12. Every cell is `{ date: "YYYY-MM-DD", inMonth }`; the first row
 * starts on the week's first day at or before the 1st, always 42 cells (days of the neighbouring months have
 * `inMonth: false`). An invalid year/month gives an empty array.
 */
export function monthGrid(year: number, month: number, firstDay: number = 0): GridDay[][] {
	if (!Number.isInteger(year) || !Number.isInteger(month) || !validYmd(year, month, 1)) return [];
	const first = daysFromCivil(year, month, 1);
	const start = first - ((weekdayFromNumber(first) - normFirstDay(firstDay) + 7) % 7);
	const rows: GridDay[][] = [];
	for (let r = 0; r < 6; r++) {
		const row: GridDay[] = [];
		for (let c = 0; c < 7; c++) {
			const date = fromDayNumber(start + r * 7 + c);
			row.push({ date, inMonth: +date.slice(5, 7) === month && +date.slice(0, 4) === year });
		}
		rows.push(row);
	}
	return rows;
}

// ------------------------------------------------------------------------------------------------- date values
function parseOne(text: string): { time: boolean } | null {
	if (text.length === 10) {
		const m = DAY_RE.exec(text);
		return m && validYmd(+m[1], +m[2], +m[3]) ? { time: false } : null;
	}
	if (text.length === 16) {
		const m = DATETIME_RE.exec(text);
		return m && validYmd(+m[1], +m[2], +m[3]) && +m[4] < 24 && +m[5] < 60 ? { time: true } : null;
	}
	return null;
}

/**
 * Parses a stored date value. Returns null for anything that is not exactly one of the documented shapes with REAL
 * calendar values (no Feb 30, hour < 24, minute < 60), a range whose halves differ in shape, or end < start.
 */
export function parseDateValue(text: unknown): ParsedDate | null {
	if (typeof text !== 'string' || text.length < 10 || text.length > 33) return null;
	const slash = text.indexOf('/');
	const a = slash < 0 ? text : text.slice(0, slash);
	const pa = parseOne(a);
	if (!pa) return null;
	if (slash < 0) return { start: a, end: null, hasTime: pa.time };
	const b = text.slice(slash + 1);
	const pb = parseOne(b);
	if (!pb || pb.time !== pa.time || b < a) return null; // same shape => the text order is the time order
	return { start: a, end: b, hasTime: pa.time };
}

/** The day part ("YYYY-MM-DD") of a start/end half. */
export const dayPart = (half: string): string => half.slice(0, 10);

/**
 * Does the date value cover the given day? A single date covers its own day, a range covers every day from its start day
 * to its end day (both inclusive). Times are ignored. False for invalid values or days.
 */
export function rangeCoversDay(value: unknown, isoDay: DayInput): boolean {
	const p = parseDateValue(value);
	const day = dayNumber(isoDay) === null ? null : fromDayNumber(dayNumber(isoDay) as number);
	if (!p || day === null) return false;
	return dayPart(p.start) <= day && day <= dayPart(p.end ?? p.start);
}

/**
 * Resolves a filter date: "@today", "@today+N", "@today-N" (|N| <= 3650) against `today`, or a plain date text
 * ("YYYY-MM-DD", or a date-time / range whose first half is valid, which resolves to its start day). null when it is
 * neither or when `today` is not a valid day.
 */
export function resolveDateToken(token: unknown, today: DayInput): string | null {
	if (typeof token !== 'string') return null;
	const t = token.trim();
	const m = /^@today(?:([+-])(\d{1,4}))?$/i.exec(t);
	if (m) {
		const base = dayNumber(today);
		if (base === null) return null;
		const n = m[2] === undefined ? 0 : +m[2] * (m[1] === '-' ? -1 : 1);
		return Math.abs(n) > 3650 ? null : fromDayNumber(base + n);
	}
	const half = t.includes('/') ? t.slice(0, t.indexOf('/')) : t;
	return parseOne(half) ? half.slice(0, 10) : null;
}

// --------------------------------------------------------------------------------------------------- formatting
const dtfCache = new Map<string, Intl.DateTimeFormat>();
function dtf(locale: string | undefined, key: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
	const k = `${locale ?? ''}|${key}`;
	let f = dtfCache.get(k);
	if (!f) {
		try {
			f = new Intl.DateTimeFormat(locale, { ...opts, timeZone: 'UTC' });
		} catch {
			f = new Intl.DateTimeFormat('en-US', { ...opts, timeZone: 'UTC' });
		}
		if (dtfCache.size > 50) dtfCache.clear();
		dtfCache.set(k, f);
	}
	return f;
}

const clockCache = new Map<string, boolean>();
/** Does this locale use a 12-hour clock by default? */
export function localeUses12h(locale?: string): boolean {
	const k = locale ?? '';
	let v = clockCache.get(k);
	if (v === undefined) {
		try {
			v = new Intl.DateTimeFormat(locale, { hour: 'numeric' }).resolvedOptions().hour12 === true;
		} catch {
			v = false;
		}
		clockCache.set(k, v);
	}
	return v;
}

function utcDate(y: number, m: number, d: number): Date {
	const dt = new Date(0);
	dt.setUTCFullYear(y, m - 1, d); // setUTCFullYear keeps years < 100 intact (Date.UTC would map them to 19xx)
	return dt;
}

/** One day ("YYYY-MM-DD") in a format. Assumes a valid day. */
function formatDay(day: string, format: PropertyConfig['dateFormat'], locale?: string): string {
	const y = day.slice(0, 4);
	const m = day.slice(5, 7);
	const d = day.slice(8, 10);
	switch (format) {
		case 'iso':
			return day;
		case 'us':
			return `${m}/${d}/${y}`;
		case 'eu':
			return `${d}/${m}/${y}`;
		default:
			return dtf(locale, 'friendly', { year: 'numeric', month: 'short', day: 'numeric' }).format(utcDate(+y, +m, +d));
	}
}

/** "HH:mm" -> "9:05 AM" / "09:05". */
function formatClock(hhmm: string, hour12: boolean): string {
	const h = +hhmm.slice(0, 2);
	const mm = hhmm.slice(3, 5);
	if (!hour12) return `${pad(h)}:${mm}`;
	return `${h % 12 === 0 ? 12 : h % 12}:${mm} ${h < 12 ? 'AM' : 'PM'}`;
}

/**
 * A stored date value for display, e.g. "Mar 4, 2026", "03/04/2026 14:30", "Mar 4, 2026 -> Mar 6, 2026". The time is shown
 * when the VALUE has one. Text that is not a valid date is returned unchanged. `config.dateFormat` defaults to friendly,
 * `config.hour12` to the locale's convention.
 */
export function formatDateValue(text: string, config?: PropertyConfig, locale?: string): string {
	const p = parseDateValue(text);
	if (!p) return typeof text === 'string' ? text : '';
	const fmt = config?.dateFormat ?? 'friendly';
	const h12 = config?.hour12 ?? localeUses12h(locale);
	const one = (half: string) =>
		p.hasTime ? `${formatDay(half.slice(0, 10), fmt, locale)} ${formatClock(half.slice(11), h12)}` : formatDay(half, fmt, locale);
	if (p.end === null || p.end === p.start) return one(p.start);
	if (p.hasTime && dayPart(p.start) === dayPart(p.end)) {
		return `${one(p.start)} \u2192 ${formatClock(p.end.slice(11), h12)}`;
	}
	return `${one(p.start)} \u2192 ${one(p.end)}`;
}

/**
 * A creation / last-edit instant (epoch milliseconds) for display, in the viewer's local wall-clock time. The time of day
 * is shown only when `config.time` is set. '' for a value that is not a finite number.
 */
export function formatTimestamp(ms: number, config?: PropertyConfig, locale?: string): string {
	if (typeof ms !== 'number' || !Number.isFinite(ms)) return '';
	const date = new Date(ms);
	const day = toIsoDate(date);
	if (!day) return '';
	const text = formatDay(day, config?.dateFormat ?? 'friendly', locale);
	if (!config?.time) return text;
	return `${text} ${formatClock(`${pad(date.getHours())}:${pad(date.getMinutes())}`, config.hour12 ?? localeUses12h(locale))}`;
}

/** Local day ("YYYY-MM-DD") of an epoch-millisecond instant; '' when invalid. */
export const dayOfTimestamp = (ms: number): string => (typeof ms === 'number' && Number.isFinite(ms) ? toIsoDate(new Date(ms)) : '');

/** Short weekday names starting at `firstDay` (e.g. Sun, Mon, ...). */
export function weekdayLabels(firstDay: number = 0, locale?: string, style: 'narrow' | 'short' | 'long' = 'short'): string[] {
	const f = dtf(locale, `wd-${style}`, { weekday: style });
	const first = normFirstDay(firstDay);
	return Array.from({ length: 7 }, (_, i) => f.format(utcDate(2024, 1, 7 + ((first + i) % 7)))); // 2024-01-07 was a Sunday
}

/** "March 2026" for a month (1..12). */
export function monthLabel(year: number, month: number, locale?: string): string {
	if (!validYmd(year, month, 1)) return '';
	return dtf(locale, 'month', { year: 'numeric', month: 'long' }).format(utcDate(year, month, 1));
}
