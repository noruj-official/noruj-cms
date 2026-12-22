import { describe, expect, it } from 'vitest';
import {
	addDays,
	dayNumber,
	dayOfTimestamp,
	daysBetween,
	daysInMonth,
	formatDateValue,
	formatTimestamp,
	fromDayNumber,
	isLeapYear,
	isValidIsoDay,
	monthGrid,
	monthLabel,
	parseDateValue,
	rangeCoversDay,
	resolveDateToken,
	startOfWeek,
	toIsoDate,
	toIsoDateTime,
	weekdayLabels,
	weekdayOf
} from './dates.js';

describe('calendar arithmetic', () => {
	it('knows leap years and month lengths', () => {
		expect([1900, 2000, 2023, 2024, 2100].map(isLeapYear)).toEqual([false, true, false, true, false]);
		expect(daysInMonth(2024, 2)).toBe(29);
		expect(daysInMonth(2023, 2)).toBe(28);
		expect(daysInMonth(2026, 4)).toBe(30);
		expect(daysInMonth(2026, 12)).toBe(31);
	});

	it('validates real calendar days only', () => {
		expect(isValidIsoDay('2024-02-29')).toBe(true);
		expect(isValidIsoDay('2023-02-29')).toBe(false);
		expect(isValidIsoDay('1900-02-29')).toBe(false);
		expect(isValidIsoDay('2000-02-29')).toBe(true);
		expect(isValidIsoDay('2026-04-31')).toBe(false);
		expect(isValidIsoDay('2026-13-01')).toBe(false);
		expect(isValidIsoDay('2026-00-10')).toBe(false);
		expect(isValidIsoDay('2026-1-1')).toBe(false);
		expect(isValidIsoDay('0000-01-01')).toBe(false);
		expect(isValidIsoDay('9999-12-31')).toBe(true);
		expect(isValidIsoDay(20260101)).toBe(false);
	});

	it('round-trips day numbers across 12 000 years of days', () => {
		expect(dayNumber('1970-01-01')).toBe(0);
		expect(dayNumber('1970-01-02')).toBe(1);
		expect(dayNumber('1969-12-31')).toBe(-1);
		for (let n = -719_162; n <= 2_932_896; n += 997) {
			const day = fromDayNumber(n);
			expect(dayNumber(day)).toBe(n);
		}
		expect(fromDayNumber(-719_162)).toBe('0001-01-01');
		expect(fromDayNumber(2_932_896)).toBe('9999-12-31');
	});

	it('adds days across month ends, years and leap days', () => {
		expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
		expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
		expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
		expect(addDays('2024-02-28', 2)).toBe('2024-03-01');
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
		expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
		expect(addDays('2026-03-01', -365)).toBe('2025-03-01');
		expect(addDays('2024-03-01', -366)).toBe('2023-03-01');
		expect(addDays('2026-05-05', 0)).toBe('2026-05-05');
		expect(addDays('2026-05-05T10:00', 1)).toBe('2026-05-06');
		expect(addDays('nonsense', 1)).toBe('');
		expect(addDays('2026-05-05', NaN)).toBe('');
		expect(addDays('9999-12-31', 5)).toBe('9999-12-31'); // clamped
	});

	it('agrees with Date.UTC as an independent oracle', () => {
		let seed = 12345;
		const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
		for (let i = 0; i < 3000; i++) {
			const y = 1600 + Math.floor(rnd() * 800);
			const m = Math.floor(rnd() * 12);
			const d = 1 + Math.floor(rnd() * daysInMonth(y, m + 1));
			const delta = Math.floor(rnd() * 20000) - 10000;
			const ms = Date.UTC(y, m, d) + delta * 86_400_000;
			const ref = new Date(ms).toISOString().slice(0, 10);
			const day = `${String(y).padStart(4, '0')}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
			expect(addDays(day, delta)).toBe(ref);
			expect(daysBetween(day, ref)).toBe(delta);
			expect(weekdayOf(ref)).toBe(new Date(ms).getUTCDay());
		}
	});

	it('is not affected by daylight saving time', () => {
		// DST changes in many zones on these dates; the result must be exactly one calendar day apart
		for (const day of ['2026-03-08', '2026-03-29', '2026-10-25', '2026-11-01', '2026-04-05']) {
			expect(daysBetween(day, addDays(day, 1))).toBe(1);
			expect(daysBetween(addDays(day, -1), day)).toBe(1);
			expect(addDays(addDays(day, 1), -1)).toBe(day);
		}
		expect(daysBetween('2026-01-01', '2027-01-01')).toBe(365);
		expect(daysBetween('2024-01-01', '2025-01-01')).toBe(366);
		expect(daysBetween('2026-03-10', '2026-03-01')).toBe(-9);
		expect(daysBetween('x', '2026-03-01')).toBe(0);
	});

	it('reads Dates with local getters', () => {
		expect(toIsoDate(new Date(2026, 2, 4, 23, 59))).toBe('2026-03-04');
		expect(toIsoDate(new Date(2026, 2, 4, 0, 0))).toBe('2026-03-04');
		expect(toIsoDateTime(new Date(2026, 2, 4, 9, 5))).toBe('2026-03-04T09:05');
		expect(toIsoDate(new Date(NaN))).toBe('');
		expect(addDays(new Date(2026, 11, 31, 22, 0), 1)).toBe('2027-01-01');
		expect(weekdayOf(new Date(2026, 2, 4))).toBe(3);
	});

	it('finds weekdays and weeks', () => {
		expect(weekdayOf('2026-03-04')).toBe(3); // Wednesday
		expect(weekdayOf('1970-01-01')).toBe(4);
		expect(weekdayOf('2024-02-29')).toBe(4);
		expect(weekdayOf('0001-01-01')).toBe(1); // a Monday in the proleptic Gregorian calendar
		expect(weekdayOf('bad')).toBe(-1);
		expect(startOfWeek('2026-03-04', 0)).toBe('2026-03-01');
		expect(startOfWeek('2026-03-04', 1)).toBe('2026-03-02');
		expect(startOfWeek('2026-03-04', 6)).toBe('2026-02-28');
		expect(startOfWeek('2026-03-01', 0)).toBe('2026-03-01'); // already the first day
		expect(startOfWeek('2026-03-01', 1)).toBe('2026-02-23'); // a Sunday belongs to the previous Monday week
		expect(startOfWeek('2026-01-01', 1)).toBe('2025-12-29');
		expect(startOfWeek('x', 1)).toBe('');
	});

	it('builds 6 x 7 month grids', () => {
		for (const fd of [0, 1, 6]) {
			for (let m = 1; m <= 12; m++) {
				for (const y of [2023, 2024, 2026]) {
					const grid = monthGrid(y, m, fd);
					expect(grid).toHaveLength(6);
					for (const row of grid) expect(row).toHaveLength(7);
					const flat = grid.flat();
					// consecutive days, first column is the first weekday, every day of the month appears once
					expect(weekdayOf(flat[0].date)).toBe(fd);
					for (let i = 1; i < 42; i++) expect(daysBetween(flat[i - 1].date, flat[i].date)).toBe(1);
					const inMonth = flat.filter((c) => c.inMonth);
					expect(inMonth).toHaveLength(daysInMonth(y, m));
					expect(inMonth[0].date).toBe(`${y}-${String(m).padStart(2, '0')}-01`);
				}
			}
		}
		const feb = monthGrid(2026, 2, 0); // Feb 2026 starts on a Sunday and has 28 days
		expect(feb[0][0]).toEqual({ date: '2026-02-01', inMonth: true });
		expect(feb[3][6]).toEqual({ date: '2026-02-28', inMonth: true });
		expect(feb[4][0]).toEqual({ date: '2026-03-01', inMonth: false });
		expect(feb[5][6]).toEqual({ date: '2026-03-14', inMonth: false });
		expect(monthGrid(2026, 3, 1)[0][0]).toEqual({ date: '2026-02-23', inMonth: false });
		expect(monthGrid(2026, 0, 0)).toEqual([]);
		expect(monthGrid(2026, 13, 0)).toEqual([]);
		expect(monthGrid(NaN, 1, 0)).toEqual([]);
	});
});

describe('parseDateValue', () => {
	it('parses the three shapes', () => {
		expect(parseDateValue('2026-03-04')).toEqual({ start: '2026-03-04', end: null, hasTime: false });
		expect(parseDateValue('2026-03-04T09:30')).toEqual({ start: '2026-03-04T09:30', end: null, hasTime: true });
		expect(parseDateValue('2026-03-04/2026-03-06')).toEqual({ start: '2026-03-04', end: '2026-03-06', hasTime: false });
		expect(parseDateValue('2026-03-04T09:30/2026-03-04T10:45')).toEqual({
			start: '2026-03-04T09:30',
			end: '2026-03-04T10:45',
			hasTime: true
		});
		expect(parseDateValue('2026-03-04/2026-03-04')?.end).toBe('2026-03-04');
	});

	it('rejects everything else', () => {
		const bad: unknown[] = [
			'',
			'2026-3-4',
			'2026-02-30',
			'2026-03-04T24:00',
			'2026-03-04T12:60',
			'2026-03-04T9:30',
			'2026-03-04 09:30',
			'2026-03-04T09:30:00',
			'2026-03-04/',
			'/2026-03-04',
			'2026-03-04/2026-03-03', // end before start
			'2026-03-04/2026-03-04T10:00', // mixed shapes
			'2026-03-04T10:00/2026-03-05',
			'2026-03-04T10:00/2026-03-04T09:59',
			'2026-03-04/2026-03-05/2026-03-06',
			' 2026-03-04',
			null,
			undefined,
			20260304,
			{},
			['2026-03-04']
		];
		for (const b of bad) expect(parseDateValue(b), JSON.stringify(b)).toBeNull();
	});

	it('orders ranges by the same-shape text', () => {
		expect(parseDateValue('2026-12-31/2027-01-01')).not.toBeNull();
		expect(parseDateValue('2027-01-01/2026-12-31')).toBeNull();
		expect(parseDateValue('2026-03-04T23:59/2026-03-05T00:00')).not.toBeNull();
	});
});

describe('rangeCoversDay', () => {
	it('covers inclusive days, ignores times', () => {
		expect(rangeCoversDay('2026-03-04', '2026-03-04')).toBe(true);
		expect(rangeCoversDay('2026-03-04', '2026-03-05')).toBe(false);
		expect(rangeCoversDay('2026-03-04/2026-03-06', '2026-03-03')).toBe(false);
		expect(rangeCoversDay('2026-03-04/2026-03-06', '2026-03-04')).toBe(true);
		expect(rangeCoversDay('2026-03-04/2026-03-06', '2026-03-05')).toBe(true);
		expect(rangeCoversDay('2026-03-04/2026-03-06', '2026-03-06')).toBe(true);
		expect(rangeCoversDay('2026-03-04/2026-03-06', '2026-03-07')).toBe(false);
		expect(rangeCoversDay('2026-03-04T23:30/2026-03-05T00:15', '2026-03-05')).toBe(true);
		expect(rangeCoversDay('2026-02-27/2026-03-02', '2026-02-28')).toBe(true);
		expect(rangeCoversDay('2024-02-27/2024-03-02', '2024-02-29')).toBe(true);
		expect(rangeCoversDay('garbage', '2026-03-04')).toBe(false);
		expect(rangeCoversDay('2026-03-04', 'garbage')).toBe(false);
		expect(rangeCoversDay(null, '2026-03-04')).toBe(false);
		expect(rangeCoversDay('2026-03-04', new Date(2026, 2, 4, 12))).toBe(true);
	});
});

describe('resolveDateToken', () => {
	it('resolves relative tokens', () => {
		expect(resolveDateToken('@today', '2026-03-04')).toBe('2026-03-04');
		expect(resolveDateToken('@today+7', '2026-03-04')).toBe('2026-03-11');
		expect(resolveDateToken('@today-4', '2026-03-04')).toBe('2026-02-28');
		expect(resolveDateToken('@today+30', '2024-02-10')).toBe('2024-03-11');
		expect(resolveDateToken('@today+3650', '2026-03-04')).toBe('2036-03-01'); // 2028, 2032 and 2036 are leap years
		expect(resolveDateToken('@today-3650', '2026-03-04')).toBe('2016-03-06');
		expect(resolveDateToken('@today+3651', '2026-03-04')).toBeNull();
		expect(resolveDateToken('@TODAY+1', '2026-03-04')).toBe('2026-03-05');
		expect(resolveDateToken(' @today ', '2026-03-04')).toBe('2026-03-04');
	});
	it('passes real dates through and refuses the rest', () => {
		expect(resolveDateToken('2026-05-06', '2026-03-04')).toBe('2026-05-06');
		expect(resolveDateToken('2026-05-06T10:00', '2026-03-04')).toBe('2026-05-06');
		expect(resolveDateToken('2026-05-06/2026-05-08', '2026-03-04')).toBe('2026-05-06');
		expect(resolveDateToken('2026-02-30', '2026-03-04')).toBeNull();
		for (const t of ['', '@tomorrow', '@today+', '@today+x', '@today*2', 'today', '@today+12345', null, 5, undefined]) {
			expect(resolveDateToken(t, '2026-03-04'), String(t)).toBeNull();
		}
		expect(resolveDateToken('@today', 'not a day')).toBeNull();
	});
});

describe('formatting', () => {
	it('formats days in the four formats', () => {
		expect(formatDateValue('2026-03-04', { dateFormat: 'iso' }, 'en-US')).toBe('2026-03-04');
		expect(formatDateValue('2026-03-04', { dateFormat: 'us' }, 'en-US')).toBe('03/04/2026');
		expect(formatDateValue('2026-03-04', { dateFormat: 'eu' }, 'en-US')).toBe('04/03/2026');
		expect(formatDateValue('2026-03-04', { dateFormat: 'friendly' }, 'en-US')).toBe('Mar 4, 2026');
		expect(formatDateValue('2026-03-04', undefined, 'en-US')).toBe('Mar 4, 2026');
		expect(formatDateValue('2026-03-04', {}, 'en-GB')).toMatch(/^4 Mar 2026$/);
		expect(formatDateValue('0099-01-02', { dateFormat: 'iso' })).toBe('0099-01-02');
	});

	it('shows the time of day with the 12/24-hour setting', () => {
		expect(formatDateValue('2026-03-04T14:05', { dateFormat: 'iso', hour12: false })).toBe('2026-03-04 14:05');
		expect(formatDateValue('2026-03-04T14:05', { dateFormat: 'iso', hour12: true })).toBe('2026-03-04 2:05 PM');
		expect(formatDateValue('2026-03-04T00:00', { dateFormat: 'us', hour12: true })).toBe('03/04/2026 12:00 AM');
		expect(formatDateValue('2026-03-04T12:30', { dateFormat: 'us', hour12: true })).toBe('03/04/2026 12:30 PM');
		expect(formatDateValue('2026-03-04T09:07', { dateFormat: 'friendly', hour12: false }, 'en-US')).toBe('Mar 4, 2026 09:07');
		// the default follows the locale
		expect(formatDateValue('2026-03-04T15:00', { dateFormat: 'iso' }, 'en-US')).toBe('2026-03-04 3:00 PM');
		expect(formatDateValue('2026-03-04T15:00', { dateFormat: 'iso' }, 'de-DE')).toBe('2026-03-04 15:00');
		// an all-day value never shows a time, even when the property is configured for times
		expect(formatDateValue('2026-03-04', { dateFormat: 'iso', time: true })).toBe('2026-03-04');
	});

	it('formats ranges', () => {
		expect(formatDateValue('2026-03-04/2026-03-06', { dateFormat: 'iso' })).toBe('2026-03-04 \u2192 2026-03-06');
		expect(formatDateValue('2026-03-04/2026-03-04', { dateFormat: 'iso' })).toBe('2026-03-04');
		expect(formatDateValue('2026-03-04T09:00/2026-03-04T10:30', { dateFormat: 'iso', hour12: false })).toBe('2026-03-04 09:00 \u2192 10:30');
		expect(formatDateValue('2026-03-04T09:00/2026-03-05T10:30', { dateFormat: 'iso', hour12: false })).toBe(
			'2026-03-04 09:00 \u2192 2026-03-05 10:30'
		);
	});

	it('returns unparsable text unchanged and never throws', () => {
		expect(formatDateValue('whenever', {})).toBe('whenever');
		expect(formatDateValue('', {})).toBe('');
		expect(formatDateValue('2026-03-04', { dateFormat: 'iso' }, 'not-a-locale-%%')).toBe('2026-03-04');
		expect(formatDateValue('2026-03-04', {}, 'not-a-locale-%%')).toMatch(/2026/);
	});

	it('formats creation timestamps in local time', () => {
		const ms = new Date(2026, 2, 4, 14, 5).getTime();
		expect(formatTimestamp(ms, { dateFormat: 'iso' })).toBe('2026-03-04');
		expect(formatTimestamp(ms, { dateFormat: 'iso', time: true, hour12: false })).toBe('2026-03-04 14:05');
		expect(formatTimestamp(ms, { dateFormat: 'us', time: true, hour12: true })).toBe('03/04/2026 2:05 PM');
		expect(formatTimestamp(ms, undefined, 'en-US')).toBe('Mar 4, 2026');
		expect(formatTimestamp(NaN)).toBe('');
		expect(formatTimestamp(Infinity)).toBe('');
		expect(dayOfTimestamp(ms)).toBe('2026-03-04');
		expect(dayOfTimestamp(NaN)).toBe('');
	});

	it('labels weekdays and months', () => {
		expect(weekdayLabels(0, 'en-US')).toEqual(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
		expect(weekdayLabels(1, 'en-US')).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
		expect(weekdayLabels(6, 'en-US', 'narrow')).toHaveLength(7);
		expect(monthLabel(2026, 3, 'en-US')).toBe('March 2026');
		expect(monthLabel(2026, 13, 'en-US')).toBe('');
	});
});
