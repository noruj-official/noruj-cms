import { describe, expect, it } from 'vitest';
import { OPTION_NAME_MAX, buildOptionsFromValues, convertValue, parseLooseDate } from './convert.js';
import { cleanValue, normalizeValue, valueToText } from './values.js';
import { COLORS, LIMITS, PROPERTY_TYPES } from './types.js';
import type { CellValue, Property } from './types.js';
import { FILE, OPTS, PROPS, U, local, rng } from './test-kit.js';

const text: Property = PROPS.text;
const conv = (from: Property, to: Property, v: unknown) => convertValue(from, to, v, { locale: 'en-US' });
const P = (type: Property['type'], extra: Partial<Property> = {}): Property => ({ id: `x_${type}`, name: type, type, ...extra });

describe('parseLooseDate', () => {
	it('reads common spellings', () => {
		const t: [string, string | null][] = [
			['2026-03-04', '2026-03-04'],
			['2026-03-04T09:30', '2026-03-04T09:30'],
			['2026-03-04 09:30', '2026-03-04T09:30'],
			['2026-03-04T09:30:15', '2026-03-04T09:30'],
			['2026-03-04T09:30:00Z', '2026-03-04T09:30'], // the offset is ignored: floating local time
			['2026-03-04T09:30:00+02:00', '2026-03-04T09:30'],
			['2026/3/4', '2026-03-04'],
			['2026.03.04', '2026-03-04'],
			['3/4/2026', '2026-03-04'], // month first by default
			['03-04-2026', '2026-03-04'],
			['25/12/2026', '2026-12-25'], // 25 can only be a day
			['12/25/2026', '2026-12-25'],
			['Mar 4, 2026', '2026-03-04'],
			['March 4 2026', '2026-03-04'],
			['march 4th, 2026', '2026-03-04'],
			['Wed, Mar 4, 2026', '2026-03-04'],
			['4 Mar 2026', '2026-03-04'],
			['4th of', null],
			['Mar 4, 2026 2:05 PM', '2026-03-04T14:05'],
			['Mar 4, 2026 12:00 AM', '2026-03-04T00:00'],
			['Mar 4, 2026 12:30 PM', '2026-03-04T12:30'],
			['3/4/2026 14:30', '2026-03-04T14:30'],
			['  2026-03-04  ', '2026-03-04'],
			['2024-02-29', '2024-02-29'],
			['2023-02-29', null],
			['2026-13-01', null],
			['13/13/2026', null],
			['Foo 4, 2026', null],
			['Mar 32, 2026', null],
			['Mar 4, 2026 13:00 PM', null],
			['2026-03-04T25:00', null],
			['', null],
			['soon', null],
			['2026', null]
		];
		for (const [input, want] of t) expect(parseLooseDate(input), input).toBe(want);
		expect(parseLooseDate('3/4/2026', 'eu')).toBe('2026-04-03');
		expect(parseLooseDate('3/4/2026', 'us')).toBe('2026-03-04');
		expect(parseLooseDate('13/4/2026', 'us')).toBe('2026-04-13');
	});
	it('reads ranges', () => {
		expect(parseLooseDate('2026-03-04/2026-03-06')).toBe('2026-03-04/2026-03-06');
		expect(parseLooseDate('Mar 4, 2026 \u2192 Mar 6, 2026')).toBe('2026-03-04/2026-03-06');
		expect(parseLooseDate('2026-03-04 -> 2026-03-06')).toBe('2026-03-04/2026-03-06');
		expect(parseLooseDate('2026-03-04 to 2026-03-04')).toBe('2026-03-04');
		expect(parseLooseDate('2026-03-06 -> 2026-03-04')).toBeNull(); // backwards
		expect(parseLooseDate('2026-03-04 -> 2026-03-06T10:00')).toBeNull(); // mixed shapes
		expect(parseLooseDate('2026-03-04 -> nope')).toBeNull();
		expect(parseLooseDate('2026-03-06/2026-03-04')).toBeNull();
	});
	it('never throws on junk', () => {
		for (const j of [null, undefined, 5, {}, [], 'x'.repeat(5000), '\u0000', '////', ' -> ', '99999-99-99', '1/1/1', '\ud800']) {
			expect(() => parseLooseDate(j as string), String(j).slice(0, 10)).not.toThrow();
		}
	});
});

describe('text-like conversions', () => {
	it('text <-> url <-> title copy the string and respect limits', () => {
		expect(conv(text, PROPS.url, 'https://a.example')).toBe('https://a.example');
		expect(conv(PROPS.url, text, 'https://a.example')).toBe('https://a.example');
		expect(conv(text, PROPS.title, 'Hello')).toBe('Hello');
		expect(conv(PROPS.title, text, 'Hello')).toBe('Hello');
		expect(conv(text, PROPS.url, 'x'.repeat(LIMITS.urlChars + 1))).toBeNull(); // too long for the target
		expect(conv(text, PROPS.title, null)).toBe(''); // a title stays a string
		expect(conv(text, PROPS.title, '')).toBe('');
		expect(conv(text, PROPS.url, '')).toBeNull();
		expect(conv(text, PROPS.url, null)).toBeNull();
	});
});

describe('number <-> text', () => {
	it('round-trips, including percent and currency formats', () => {
		const num = PROPS.num;
		const pct = P('number', { config: { format: 'percent' } });
		const money = P('number', { config: { format: 'currency', currency: 'USD' } });
		expect(conv(num, text, 12.5)).toBe('12.5');
		expect(conv(num, text, 0)).toBe('0');
		expect(conv(num, text, -3)).toBe('-3');
		expect(conv(pct, text, 0.25)).toBe('25%');
		expect(conv(text, num, '12.5')).toBe(12.5);
		expect(conv(text, num, ' 1,234.5 ')).toBe(1234.5);
		expect(conv(text, num, '$1,200')).toBe(1200);
		expect(conv(text, money, '$9.99')).toBe(9.99);
		expect(conv(text, pct, '25')).toBe(0.25);
		expect(conv(text, pct, '25%')).toBe(0.25);
		expect(conv(text, num, '12%')).toBe(0.12);
		expect(conv(text, num, 'twelve')).toBeNull(); // lossy: cleared
		expect(conv(text, num, '')).toBeNull();
		expect(conv(text, num, '1e999')).toBeNull();
		for (const v of [0, 1, -1, 3.25, 1234567.891, 1e-6, 0.07]) {
			for (const p of [num, pct, money]) expect(conv(text, p, conv(p, text, v)), `${v} ${p.config?.format}`).toBeCloseTo(v, 9);
		}
	});
	it('number <-> other types is not convertible', () => {
		expect(conv(PROPS.num, PROPS.date, 5)).toBeNull();
		expect(conv(PROPS.date, PROPS.num, '2026-03-04')).toBeNull();
		expect(conv(PROPS.num, PROPS.sel, 1)).toBeNull();
		expect(conv(PROPS.num, PROPS.chk, 1)).toBeNull();
	});
});

describe('date <-> text', () => {
	it('round-trips through ISO text, including times and ranges', () => {
		for (const d of ['2026-03-04', '2026-03-04T09:30', '2026-03-04/2026-03-06', '2026-03-04T09:30/2026-03-04T10:45', '2024-02-29']) {
			const asText = conv(PROPS.date, text, d);
			expect(asText).toBe(d);
			expect(conv(text, PROPS.date, asText)).toBe(d);
		}
		expect(conv(text, PROPS.date, 'Mar 4, 2026')).toBe('2026-03-04');
		expect(conv(text, PROPS.date, 'someday')).toBeNull();
		expect(conv(text, PROPS.date, '')).toBeNull();
		expect(conv(PROPS.date, text, 'garbage')).toBeNull(); // an invalid date was already empty
		expect(conv(PROPS.created, text, local(2026, 3, 4, 9, 7))).toBe('2026-03-04T09:07');
		expect(conv(text, PROPS.created, '2026-03-04')).toBeNull(); // computed: nothing to store
	});
});

describe('checkbox <-> text', () => {
	it('true words become true, everything else clears', () => {
		for (const w of ['true', 'TRUE', ' yes ', 'Y', '1', 'x', 'checked', 'done', 'on', '\u2713', '\u2714']) expect(conv(text, PROPS.chk, w), w).toBe(true);
		for (const w of ['false', 'no', '0', '', 'maybe', 'unchecked', 'off']) expect(conv(text, PROPS.chk, w), w).toBeNull();
		expect(conv(PROPS.chk, text, true)).toBe('true');
		expect(conv(PROPS.chk, text, null)).toBeNull();
		expect(conv(text, PROPS.chk, conv(PROPS.chk, text, true))).toBe(true);
	});
});

describe('select / multi_select conversions', () => {
	const sel = PROPS.sel;
	const multi = PROPS.multi;
	it('select <-> multi_select keep the option (by id, then by name)', () => {
		expect(conv(sel, multi, 'o2')).toEqual(['o2']);
		expect(conv(multi, sel, ['o3', 'o1'])).toBe('o3'); // the first one
		expect(conv(multi, sel, ['ghost', 'o1'])).toBe('o1');
		expect(conv(multi, sel, ['ghost'])).toBeNull();
		expect(conv(sel, multi, 'ghost')).toBeNull();
		expect(conv(sel, multi, null)).toBeNull();
		// the target has its own ids: match by name
		const other = P('multi_select', { options: [{ id: 'z9', name: 'beta', color: 'pink' }] });
		expect(conv(sel, other, 'o2')).toEqual(['z9']);
		expect(conv(sel, other, 'o1')).toBeNull();
		expect(conv(sel, sel, 'o1')).toBe('o1');
		expect(conv(sel, sel, 'ghost')).toBeNull(); // a same-type "conversion" still drops stale ids
	});
	it('select / multi_select -> text uses option names', () => {
		expect(conv(sel, text, 'o1')).toBe('Alpha');
		expect(conv(multi, text, ['o2', 'ghost', 'o3'])).toBe('Beta, Gamma');
		expect(conv(sel, text, 'ghost')).toBeNull();
	});
	it('text -> select / multi_select matches names case-insensitively and drops unknown names', () => {
		expect(conv(text, sel, 'alpha')).toBe('o1');
		expect(conv(text, sel, '  GAMMA ')).toBe('o3');
		expect(conv(text, sel, 'Epsilon')).toBeNull();
		expect(conv(text, sel, 'Beta, Gamma')).toBe('o2'); // a select takes the first name when the whole text is not an option
		expect(conv(text, multi, 'beta, gamma')).toEqual(['o2', 'o3']);
		expect(conv(text, multi, 'beta; nothing\nalpha')).toEqual(['o2', 'o1']);
		expect(conv(text, multi, 'beta, beta')).toEqual(['o2']);
		expect(conv(text, multi, 'nothing')).toBeNull();
		const commaOption = P('select', { options: [{ id: 'c1', name: 'Done, finally', color: 'gray' }, { id: 'c2', name: 'Done', color: 'gray' }] });
		expect(conv(text, commaOption, 'Done, finally')).toBe('c1'); // the whole text wins over splitting
	});
});

describe('checklist <-> text', () => {
	it('round-trips items with their done flag', () => {
		const items: CellValue = [
			{ id: 'a', text: 'buy milk', done: true },
			{ id: 'b', text: 'call mum', done: false }
		];
		const asText = conv(PROPS.list, text, items);
		expect(asText).toBe('[x] buy milk\n[ ] call mum');
		let n = 0;
		const back = convertValue(text, PROPS.list, asText, { newId: () => `n${++n}` }) as { id: string; text: string; done: boolean }[];
		expect(back).toEqual([
			{ id: 'n1', text: 'buy milk', done: true },
			{ id: 'n2', text: 'call mum', done: false }
		]);
		expect(conv(text, PROPS.list, '- one\n* two\n\n  three  ')).toEqual([
			{ id: 'i1', text: 'one', done: false },
			{ id: 'i2', text: 'two', done: false },
			{ id: 'i3', text: 'three', done: false }
		]);
		expect(conv(text, PROPS.list, '')).toBeNull();
		expect(conv(text, PROPS.list, '\n\n')).toBeNull();
		const long = Array.from({ length: LIMITS.checklistItems + 20 }, (_, i) => `item ${i}`).join('\n');
		expect((conv(text, PROPS.list, long) as unknown[]).length).toBe(LIMITS.checklistItems);
		expect((conv(text, PROPS.list, 'y'.repeat(500)) as { text: string }[])[0].text).toHaveLength(LIMITS.checklistTextChars);
	});
});

describe('unconvertible and degenerate cases', () => {
	it('relation, media and computed targets clear the value; relation / media sources have no text', () => {
		expect(conv(text, PROPS.rel, U[0])).toBeNull();
		expect(conv(text, PROPS.media, FILE)).toBeNull();
		expect(conv(PROPS.rel, text, [U[0]])).toBeNull();
		expect(conv(PROPS.media, text, [FILE])).toBeNull();
		expect(conv(PROPS.sel, PROPS.date, 'o1')).toBeNull();
		expect(conv(PROPS.list, PROPS.chk, [{ id: 'a', text: 't', done: true }])).toBeNull();
		expect(conv(PROPS.date, PROPS.sel, '2026-03-04')).toBeNull();
	});
	it('same type: a normalised copy; empty in -> empty out', () => {
		expect(conv(PROPS.num, PROPS.num, 5)).toBe(5);
		expect(conv(PROPS.date, PROPS.date, '2026-03-04/2026-03-04')).toBe('2026-03-04');
		for (const t of PROPERTY_TYPES) expect(conv(P(t, { options: OPTS }), text, null), t).toBeNull();
		expect(conv(text, PROPS.title, undefined)).toBe('');
	});
	it('NEVER throws and always returns something the target accepts (fuzz over every type pair)', () => {
		const r = rng(77);
		const junk: unknown[] = [null, undefined, '', ' ', 'text', 'Alpha', 'alpha, beta', 5, -1.5, NaN, Infinity, true, false, [], ['o1'], ['o1', 'ghost'], 'o2', '2026-03-04', '2026-03-04T10:00/2026-03-04T11:00', 'Mar 4, 2026', [{ id: 'a', text: 'x', done: true }], [{ text: 5 }], [U[0]], [FILE], {}, { a: 1 }, 'x'.repeat(20000), '[x] a\n[ ] b', 1e300, '\u0000', local(2026, 3, 4)];
		let nonNull = 0;
		for (const from of PROPERTY_TYPES) {
			for (const to of PROPERTY_TYPES) {
				const pf = P(from, { options: OPTS, config: r.pick([undefined, { format: 'percent' as const }, { currency: 'USD', format: 'currency' as const }]) });
				const pt = P(to, { options: OPTS, config: r.pick([undefined, { format: 'percent' as const }]) });
				for (const v of junk) {
					let out: CellValue = null;
					expect(() => {
						out = convertValue(pf, pt, v, { newId: () => `id${r.int(1e6)}`, locale: 'en-US' });
					}, `${from}->${to} ${String(v).slice(0, 12)}`).not.toThrow();
					if (to === 'created_time' || to === 'last_edited_time') {
						expect(out, `${from}->${to}`).toBeNull(); // computed: nothing can be stored
						continue;
					}
					const check = normalizeValue(pt, out);
					expect(check.ok, `${from}->${to} gave ${JSON.stringify(out)?.slice(0, 40)}`).toBe(true);
					if (out !== null && out !== '') nonNull++;
				}
			}
		}
		expect(nonNull).toBeGreaterThan(100); // the fuzz really converted things
	});
});

describe('buildOptionsFromValues', () => {
	const rows = (...vals: CellValue[]) => vals.map((v) => ({ props: { x_text: v } as Record<string, CellValue> }));
	const col = (type: Property['type']): Property => P(type, { id: 'x_text' });
	it('creates one option per distinct text, in order of first appearance, with cycling colours', () => {
		const opts = buildOptionsFromValues(rows('Todo', 'Doing', 'todo', ' Done ', '', null, 'Doing'), col('select'));
		expect(opts.map((o) => o.name)).toEqual(['Todo', 'Doing', 'Done']); // case-insensitive duplicates merge; the first spelling wins
		expect(new Set(opts.map((o) => o.id)).size).toBe(3);
		expect(opts.map((o) => o.id)).toEqual(['opt1', 'opt2', 'opt3']);
		for (const o of opts) expect(COLORS).toContain(o.color);
		expect(opts[0].color).not.toBe('gray');
		expect(new Set(opts.map((o) => o.color)).size).toBe(3);
	});
	it('multi_select splits at commas, semicolons and line breaks', () => {
		const opts = buildOptionsFromValues(rows('a, b', 'b;c', 'd\ne', 'A'), col('multi_select'));
		expect(opts.map((o) => o.name)).toEqual(['a', 'b', 'c', 'd', 'e']);
		// select keeps a comma inside one option
		expect(buildOptionsFromValues(rows('a, b'), col('select')).map((o) => o.name)).toEqual(['a, b']);
		expect(buildOptionsFromValues(rows('a, b'), col('select'), { multi: true }).map((o) => o.name)).toEqual(['a', 'b']);
	});
	it('respects ids from newId, existing options, name length and the option limit', () => {
		let n = 0;
		const opts = buildOptionsFromValues(rows('One', 'Two'), col('select'), { newId: () => `id-${++n}` });
		expect(opts.map((o) => o.id)).toEqual(['id-1', 'id-2']);
		// bad or duplicate generated ids are replaced
		const dup = buildOptionsFromValues(rows('One', 'Two'), col('select'), { newId: () => 'same' });
		expect(new Set(dup.map((o) => o.id)).size).toBe(2);
		const bad = buildOptionsFromValues(rows('One'), col('select'), { newId: () => 'not valid!' });
		expect(bad[0].id).toBe('opt1');
		const existing = [{ id: 'keep', name: 'todo', color: 'blue' as const }];
		const merged = buildOptionsFromValues(rows('Todo', 'New'), col('select'), { existing });
		expect(merged.map((o) => [o.id, o.name])).toEqual([['keep', 'todo'], ['opt1', 'New']]);
		const long = buildOptionsFromValues(rows('z'.repeat(200)), col('select'));
		expect(long[0].name).toHaveLength(OPTION_NAME_MAX);
		const many = buildOptionsFromValues(rows(...Array.from({ length: 80 }, (_, i) => `v${i}`)), col('select'));
		expect(many).toHaveLength(LIMITS.options);
		expect(many.at(-1)?.name).toBe(`v${LIMITS.options - 1}`);
		// numbers and arrays of strings are read too; other junk is ignored
		const odd = buildOptionsFromValues(rows(5, ['p', 'q'] as unknown as string[], true as unknown as string, { a: 1 } as unknown as string), col('select'));
		expect(odd.map((o) => o.name)).toEqual(['5', 'p', 'q']);
		expect(buildOptionsFromValues([], col('select'))).toEqual([]);
		expect(buildOptionsFromValues([{ props: undefined as never }], col('select'))).toEqual([]);
	});

	it('round trip: text -> options -> select -> text gives back the same words', () => {
		const words = ['Backlog', 'In progress', 'Review', 'Shipped', 'In progress', 'Review', null, 'backlog'];
		const source = P('text', { id: 'col' });
		const data = words.map((w) => ({ props: { col: w } as Record<string, CellValue> }));
		for (const target of ['select', 'multi_select'] as const) {
			const options = buildOptionsFromValues(data, { ...source, type: target }, { newId: undefined });
			const to: Property = { id: 'col', name: 'col', type: target, options };
			let converted = 0;
			for (const row of data) {
				const out = convertValue(source, to, row.props.col);
				const word = row.props.col as string | null;
				if (word === null) {
					expect(out).toBeNull();
					continue;
				}
				converted++;
				const back = valueToText(to, cleanValue(to, out));
				expect(back.toLowerCase()).toBe(word.toLowerCase());
			}
			expect(converted).toBe(7);
		}
	});
});
