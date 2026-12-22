import { describe, expect, it } from 'vitest';
import {
	cleanValue,
	compareValues,
	cycleColor,
	defaultValue,
	displayNumber,
	isEmpty,
	liveIds,
	normalizeValue,
	numberToInput,
	parseNumberInput,
	rowValue,
	safeLink,
	sortKey,
	valueToText
} from './values.js';
import { COLORS, LIMITS } from './types.js';
import type { CellValue, Property, PropertyType } from './types.js';

const opts = [
	{ id: 'todo', name: 'To do', color: 'gray' as const },
	{ id: 'doing', name: 'Doing', color: 'blue' as const },
	{ id: 'done', name: 'Done', color: 'green' as const }
];
const P = (type: PropertyType, extra: Partial<Property> = {}): Property => ({ id: `p_${type}`, name: type, type, ...extra });
const select = P('select', { options: opts });
const multi = P('multi_select', { options: opts });
const U1 = '3f2b8c1e-9d4a-4b6f-8a1c-0e5d7f9a2b34';
const U2 = '11111111-2222-4333-8444-555555555555';
const FILE = 'file:abcdefgh12/3f2b8c1e-9d4a-4b6f-8a1c-0e5d7f9a2b34';

const val = (p: Property, raw: unknown, ctx?: Parameters<typeof normalizeValue>[2]) => {
	const r = normalizeValue(p, raw, ctx);
	return r.ok ? r.value : `ERR:${r.error}`;
};
const isErr = (p: Property, raw: unknown) => !normalizeValue(p, raw).ok;

describe('normalizeValue', () => {
	it('text-like types: strings only, limits from LIMITS, empties canonical', () => {
		expect(val(P('text'), 'hello\nworld')).toBe('hello\nworld');
		expect(val(P('text'), '')).toBeNull();
		expect(val(P('text'), null)).toBeNull();
		expect(val(P('text'), undefined)).toBeNull();
		expect(val(P('text'), ' ')).toBe(' '); // spaces are kept as typed
		expect(val(P('text'), 'x'.repeat(LIMITS.textChars))).toHaveLength(LIMITS.textChars);
		for (const bad of [5, true, ['a'], {}, 'x'.repeat(LIMITS.textChars + 1)]) expect(isErr(P('text'), bad)).toBe(true);
		// the title stays a string
		expect(val(P('title'), null)).toBe('');
		expect(val(P('title'), '')).toBe('');
		expect(val(P('title'), 'Task')).toBe('Task');
		expect(isErr(P('title'), 3)).toBe(true);
		expect(isErr(P('title'), 'x'.repeat(LIMITS.textChars + 1))).toBe(true);
		// url
		expect(val(P('url'), 'https://example.com/a?b=c')).toBe('https://example.com/a?b=c');
		expect(val(P('url'), 'example.com')).toBe('example.com'); // any text is storable; links are decided at render time
		expect(isErr(P('url'), 'h'.repeat(LIMITS.urlChars + 1))).toBe(true);
		expect(val(P('url'), 'h'.repeat(LIMITS.urlChars))).toHaveLength(LIMITS.urlChars);
	});

	it('number: finite numbers only', () => {
		expect(val(P('number'), 3.5)).toBe(3.5);
		expect(val(P('number'), -2)).toBe(-2);
		expect(val(P('number'), 0)).toBe(0);
		expect(Object.is(val(P('number'), -0), 0)).toBe(true);
		expect(val(P('number'), null)).toBeNull();
		for (const bad of ['12', NaN, Infinity, -Infinity, true, [], {}]) expect(isErr(P('number'), bad), String(bad)).toBe(true);
	});

	it('select / multi_select: known option ids only; multi de-duplicates and clears with []', () => {
		expect(val(select, 'doing')).toBe('doing');
		expect(val(select, null)).toBeNull();
		expect(val(select, '')).toBeNull();
		expect(val(select, 'ghost')).toMatch(/^ERR:.*unknown option/);
		expect(isErr(select, ['doing'])).toBe(true);
		expect(isErr(P('select'), 'todo')).toBe(true); // no options at all
		expect(val(multi, ['done', 'todo', 'done'])).toEqual(['done', 'todo']); // order kept, duplicates dropped
		expect(val(multi, [])).toBeNull();
		expect(val(multi, null)).toBeNull();
		expect(val(multi, ['todo', 'ghost'])).toMatch(/^ERR:.*unknown option/);
		expect(isErr(multi, 'todo')).toBe(true);
		expect(isErr(multi, [1])).toBe(true);
		// limit of 50 counted after de-duplication
		const many = Array.from({ length: 60 }, (_, i) => ({ id: `o${i}`, name: `O${i}`, color: 'gray' as const })).slice(0, 50);
		const big = P('multi_select', { options: many });
		expect(val(big, many.map((o) => o.id))).toHaveLength(50);
		expect(val(big, [...many.map((o) => o.id), ...many.map((o) => o.id)])).toHaveLength(50);
	});

	it('date: validates real dates, canonicalises equal ranges, refuses bad ranges', () => {
		const d = P('date');
		expect(val(d, '2026-03-04')).toBe('2026-03-04');
		expect(val(d, '2026-03-04T09:30')).toBe('2026-03-04T09:30');
		expect(val(d, '2026-03-04/2026-03-06')).toBe('2026-03-04/2026-03-06');
		expect(val(d, '2026-03-04/2026-03-04')).toBe('2026-03-04');
		expect(val(d, '2026-03-04T09:30/2026-03-04T09:30')).toBe('2026-03-04T09:30');
		expect(val(d, '2024-02-29')).toBe('2024-02-29');
		expect(val(d, null)).toBeNull();
		expect(val(d, '')).toBeNull();
		for (const bad of ['2023-02-29', '2026-03-06/2026-03-04', '2026-03-04/2026-03-05T10:00', 'tomorrow', 5, ['2026-03-04'], '2026-03-04T25:00']) {
			expect(isErr(d, bad), String(bad)).toBe(true);
		}
		expect(val(d, '2026-03-06/2026-03-04')).toMatch(/range/);
		// a time is accepted even if the property is configured without one
		expect(val(P('date', { config: { time: false } }), '2026-03-04T09:30')).toBe('2026-03-04T09:30');
	});

	it('checkbox: false clears, only booleans', () => {
		expect(val(P('checkbox'), true)).toBe(true);
		expect(val(P('checkbox'), false)).toBeNull();
		expect(val(P('checkbox'), null)).toBeNull();
		for (const bad of ['true', 1, 0, 'yes', [], {}]) expect(isErr(P('checkbox'), bad), String(bad)).toBe(true);
	});

	it('checklist: ids generated, limits, strict items', () => {
		const c = P('checklist');
		let n = 0;
		const newId = () => `gen${++n}`;
		expect(val(c, [{ text: 'one' }, { id: 'keep', text: 'two', done: true }], { newId })).toEqual([
			{ id: 'gen1', text: 'one', done: false },
			{ id: 'keep', text: 'two', done: true }
		]);
		// without a generator ids are still made, unique and deterministic
		const a = val(c, [{ text: 'a' }, { text: 'b' }, { id: 'i1', text: 'c' }]) as { id: string }[];
		expect(new Set(a.map((i) => i.id)).size).toBe(3);
		expect(val(c, [{ text: 'a' }])).toEqual(val(c, [{ text: 'a' }]));
		// a generator that returns a bad or taken id is not trusted
		const bad = val(c, [{ id: 'x', text: 'a' }, { text: 'b' }], { newId: () => 'x' }) as { id: string }[];
		expect(bad.map((i) => i.id)).not.toContain(undefined);
		expect(new Set(bad.map((i) => i.id)).size).toBe(2);
		expect(val(c, [{ text: 'a' }], { newId: () => 'bad id!' })).toEqual([{ id: 'i1', text: 'a', done: false }]);
		// extra keys are stripped
		expect(val(c, [{ id: 'k', text: 'a', done: false, evil: { __proto__: 1 } }])).toEqual([{ id: 'k', text: 'a', done: false }]);
		expect(val(c, [])).toBeNull();
		expect(val(c, null)).toBeNull();
		expect(val(c, [{ id: 'k', text: '' }])).toEqual([{ id: 'k', text: '', done: false }]);
		for (const badValue of [
			'text',
			[{ text: 5 }],
			[{ text: 'a', done: 'yes' }],
			[{ id: 'a b', text: 'x' }],
			[{ id: 'd', text: 'x' }, { id: 'd', text: 'y' }],
			['str'],
			[null],
			[[]],
			[{ text: 'x'.repeat(LIMITS.checklistTextChars + 1) }],
			Array.from({ length: LIMITS.checklistItems + 1 }, (_, i) => ({ text: `t${i}` }))
		]) {
			expect(isErr(c, badValue), JSON.stringify(badValue)?.slice(0, 40)).toBe(true);
		}
		expect(val(c, Array.from({ length: LIMITS.checklistItems }, (_, i) => ({ text: `t${i}` })))).toHaveLength(LIMITS.checklistItems);
		expect(val(c, [{ text: 'x'.repeat(LIMITS.checklistTextChars) }])).toHaveLength(1);
	});

	it('relation: uuids, lower-cased, de-duplicated, <= 100', () => {
		const r = P('relation', { config: { databaseId: 'db1' } });
		expect(val(r, [U1, U2, U1.toUpperCase()])).toEqual([U1, U2]);
		expect(val(r, [])).toBeNull();
		expect(val(r, null)).toBeNull();
		expect(isErr(r, ['not-a-uuid'])).toBe(true);
		expect(isErr(r, U1)).toBe(true);
		expect(isErr(r, [5])).toBe(true);
		const ids = Array.from({ length: 101 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
		expect(isErr(r, ids)).toBe(true);
		expect(val(r, ids.slice(0, 100))).toHaveLength(100);
	});

	it('media: file references only, de-duplicated, <= 20', () => {
		const m = P('media');
		expect(val(m, [FILE, FILE])).toEqual([FILE]);
		expect(val(m, [])).toBeNull();
		for (const bad of [['https://evil.example/a.png'], ['file:../etc/passwd'], ['🚀'], ['file:'], 'file:x', [FILE, 'nope']]) {
			expect(isErr(m, bad), JSON.stringify(bad)).toBe(true);
		}
		const files = Array.from({ length: 21 }, (_, i) => `file:abcdefgh12/00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
		expect(isErr(m, files)).toBe(true);
		expect(val(m, files.slice(0, 20))).toHaveLength(20);
	});

	it('computed types can never be set; unknown types are refused; nothing throws', () => {
		expect(isErr(P('created_time'), 5)).toBe(true);
		expect(isErr(P('last_edited_time'), null)).toBe(true);
		expect(isErr({ id: 'x', name: 'x', type: 'bogus' as PropertyType }, 'a')).toBe(true);
		const hostile: unknown[] = [undefined, null, NaN, {}, [], Symbol.iterator, () => 1, new Date(), { toString: () => 'x' }, [[[]]], 10n];
		for (const type of ['title', 'text', 'number', 'select', 'multi_select', 'date', 'checkbox', 'url', 'checklist', 'relation', 'media'] as const) {
			for (const h of hostile) expect(() => normalizeValue(P(type, { options: opts }), h)).not.toThrow();
		}
	});

	it('is idempotent: a normalised value normalises to itself', () => {
		const cases: [Property, unknown][] = [
			[P('text'), 'a'],
			[P('number'), 4.25],
			[select, 'done'],
			[multi, ['done', 'todo']],
			[P('date'), '2026-03-04T10:00/2026-03-04T11:00'],
			[P('checkbox'), true],
			[P('checklist'), [{ id: 'a', text: 'x', done: true }]],
			[P('relation'), [U1]],
			[P('media'), [FILE]]
		];
		for (const [p, raw] of cases) {
			const once = normalizeValue(p, raw);
			expect(once.ok).toBe(true);
			if (once.ok) expect(normalizeValue(p, once.value)).toEqual(once);
		}
	});
});

describe('isEmpty / cleanValue', () => {
	it('knows emptiness per type', () => {
		const empties: [Property, unknown][] = [
			[P('text'), null],
			[P('text'), undefined],
			[P('text'), ''],
			[P('title'), ''],
			[P('url'), ''],
			[P('number'), null],
			[P('number'), NaN],
			[select, null],
			[select, ''],
			[multi, []],
			[multi, null],
			[P('date'), ''],
			[P('date'), 'not a date'],
			[P('checkbox'), false],
			[P('checkbox'), null],
			[P('checklist'), []],
			[P('relation'), []],
			[P('media'), []]
		];
		for (const [p, v] of empties) expect(isEmpty(p, v), `${p.type} ${JSON.stringify(v)}`).toBe(true);
		const filled: [Property, unknown][] = [
			[P('text'), ' '],
			[P('text'), '0'],
			[P('number'), 0],
			[P('number'), -1],
			[select, 'todo'],
			[multi, ['todo']],
			[P('date'), '2026-03-04'],
			[P('checkbox'), true],
			[P('checklist'), [{ id: 'a', text: '', done: false }]],
			[P('relation'), [U1]],
			[P('media'), [FILE]],
			[P('created_time'), 1_700_000_000_000]
		];
		for (const [p, v] of filled) expect(isEmpty(p, v), `${p.type} ${JSON.stringify(v)}`).toBe(false);
	});

	it('treats stale option ids as empty / drops them', () => {
		expect(isEmpty(select, 'ghost')).toBe(true);
		expect(isEmpty(multi, ['ghost', 'old'])).toBe(true);
		expect(isEmpty(multi, ['ghost', 'todo'])).toBe(false);
		expect(cleanValue(multi, ['ghost', 'todo', 'todo'])).toEqual(['todo']);
		expect(liveIds(multi, ['done', 'ghost', 'todo'])).toEqual(['done', 'todo']);
		expect(liveIds(select, 'done')).toEqual(['done']);
		expect(liveIds(select, 'ghost')).toEqual([]);
		expect(isEmpty(P('select'), 'todo')).toBe(true); // property without options
	});

	it('reads computed values from the row timestamps', () => {
		const row = { props: { p_text: 'x' }, created_at: 100, updated_at: 200 };
		expect(rowValue(P('created_time'), row)).toBe(100);
		expect(rowValue(P('last_edited_time'), row)).toBe(200);
		expect(rowValue(P('text'), row)).toBe('x');
		expect(rowValue(P('number'), row)).toBeNull();
	});

	it('default values', () => {
		expect(defaultValue(P('title'))).toBe('');
		for (const t of ['text', 'number', 'select', 'multi_select', 'date', 'checkbox', 'url', 'checklist', 'relation', 'media'] as const) {
			expect(defaultValue(P(t))).toBeNull();
		}
	});
});

describe('valueToText', () => {
	it('gives searchable plain text', () => {
		expect(valueToText(P('text'), 'Hello')).toBe('Hello');
		expect(valueToText(P('title'), 'T')).toBe('T');
		expect(valueToText(P('url'), 'https://a.example')).toBe('https://a.example');
		expect(valueToText(P('number'), 12.5)).toBe('12.5');
		expect(valueToText(P('number'), 0)).toBe('0');
		expect(valueToText(select, 'doing')).toBe('Doing'); // the NAME, not the id
		expect(valueToText(select, 'ghost')).toBe('');
		expect(valueToText(multi, ['done', 'ghost', 'todo'])).toBe('Done, To do');
		expect(valueToText(P('date'), '2026-03-04T09:00/2026-03-04T10:00')).toBe('2026-03-04T09:00/2026-03-04T10:00');
		expect(valueToText(P('checkbox'), true)).toBe('true');
		expect(valueToText(P('checkbox'), false)).toBe('');
		const items: CellValue = [
			{ id: 'a', text: 'buy milk', done: true },
			{ id: 'b', text: 'call mum', done: false }
		];
		expect(valueToText(P('checklist'), items)).toBe('buy milk\ncall mum');
		expect(valueToText(P('checklist'), items, { checklistMarks: true })).toBe('[x] buy milk\n[ ] call mum');
		expect(valueToText(P('relation'), [U1, U2])).toBe('');
		expect(valueToText(P('relation'), [U1, U2], { relationTitle: (id) => (id === U1 ? 'Alpha' : undefined) })).toBe('Alpha');
		expect(valueToText(P('media'), [FILE])).toBe('');
		expect(valueToText(P('text'), null)).toBe('');
		expect(valueToText(P('text'), 42)).toBe('');
	});
	it('formats computed times as local ISO text', () => {
		const ms = new Date(2026, 2, 4, 9, 7).getTime();
		expect(valueToText(P('created_time'), ms)).toBe('2026-03-04T09:07');
		expect(valueToText(P('last_edited_time'), NaN)).toBe('');
	});
});

describe('compareValues', () => {
	it('puts empty values last and orders by type', () => {
		const sorted = (p: Property, vals: unknown[]) => [...vals].sort((a, b) => compareValues(p, a, b));
		expect(sorted(P('number'), [3, null, -1, 10, undefined, 2.5])).toEqual([-1, 2.5, 3, 10, null, undefined]);
		expect(sorted(P('text'), ['b', '', 'a', null, 'C', 'item 10', 'item 2'])).toEqual(['a', 'b', 'C', 'item 2', 'item 10', '', null]);
		expect(sorted(select, ['done', null, 'todo', 'ghost', 'doing'])).toEqual(['todo', 'doing', 'done', null, 'ghost']); // option order
		expect(sorted(multi, [['done'], ['todo', 'doing'], null, ['todo'], ['doing']])).toEqual([['todo'], ['todo', 'doing'], ['doing'], ['done'], null]);
		expect(sorted(P('checkbox'), [true, null, false, true])).toEqual([null, false, true, true]); // unchecked first, never "empty"
		expect(sorted(P('date'), ['2026-03-05', null, '2026-03-04T10:00', '2026-03-04', '2026-03-04/2026-03-09'])).toEqual([
			'2026-03-04',
			'2026-03-04/2026-03-09',
			'2026-03-04T10:00',
			'2026-03-05',
			null
		]);
		const half = [{ id: 'a', text: 'a', done: true }, { id: 'b', text: 'b', done: false }];
		const all = [{ id: 'a', text: 'a', done: true }];
		const none = [{ id: 'a', text: 'a', done: false }];
		expect(sorted(P('checklist'), [all, null, none, half])).toEqual([none, half, all, null]);
		expect(sorted(P('created_time'), [300, 100, 200])).toEqual([100, 200, 300]);
		expect(sorted(P('relation'), [[U1, U2], null, [U1]])).toEqual([[U1], [U1, U2], null]);
	});

	it('is a total order (antisymmetric, transitive, consistent with equality) for every type', () => {
		let seed = 7;
		const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
		const pick = <T,>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)];
		const gens: [Property, () => unknown][] = [
			[P('text'), () => pick(['', 'a', 'A', 'b', 'é', 'item 1', 'item 10', null, 'zz'])],
			[P('number'), () => pick([null, 0, 1, -1, 2.5, 1e9, -1e9])],
			[select, () => pick([null, 'todo', 'doing', 'done', 'ghost'])],
			[multi, () => pick([null, [], ['todo'], ['done', 'todo'], ['doing'], ['ghost']])],
			[P('date'), () => pick([null, '2026-01-01', '2026-01-01T10:00', '2026-01-01/2026-01-05', '2025-12-31', 'junk'])],
			[P('checkbox'), () => pick([null, true, false])],
			[P('checklist'), () => pick([null, [{ id: 'a', text: 'a', done: true }], [{ id: 'a', text: 'a', done: false }]])],
			[P('created_time'), () => pick([1, 2, 3, 4])]
		];
		for (const [p, gen] of gens) {
			const xs = Array.from({ length: 24 }, gen);
			for (const a of xs) {
				expect(compareValues(p, a, a)).toBe(0);
				for (const b of xs) {
					const ab = compareValues(p, a, b);
					expect(ab).toBe(-compareValues(p, b, a) || 0);
					if (ab === 0) {
						for (const c of xs) expect(compareValues(p, a, c)).toBe(compareValues(p, b, c));
					}
					for (const c of xs) {
						if (ab <= 0 && compareValues(p, b, c) <= 0) expect(compareValues(p, a, c)).toBeLessThanOrEqual(0);
					}
				}
			}
		}
	});

	it('sort keys are cheap to reuse', () => {
		const k1 = sortKey(select, 'doing');
		const k2 = sortKey(select, 'done');
		expect(k1.k).toBe(1);
		expect(k2.k).toBe(2);
		expect(sortKey(select, 'ghost').empty).toBe(true);
	});
});

describe('displayNumber', () => {
	it('formats plain, percent, currency, decimals', () => {
		expect(displayNumber(1234567.891, undefined, 'en-US')).toBe('1,234,567.891');
		expect(displayNumber(1234567.891, { format: 'plain' }, 'de-DE')).toBe('1.234.567,891');
		expect(displayNumber(5, { decimals: 2 }, 'en-US')).toBe('5.00');
		expect(displayNumber(5.678, { decimals: 1 }, 'en-US')).toBe('5.7');
		expect(displayNumber(5.5, { decimals: 0 }, 'en-US')).toBe('6');
		expect(displayNumber(0.25, { format: 'percent' }, 'en-US')).toBe('25%');
		expect(displayNumber(0.0725, { format: 'percent', decimals: 1 }, 'en-US')).toBe('7.3%');
		expect(displayNumber(0.07, { format: 'percent' }, 'en-US')).toBe('7%');
		expect(displayNumber(1234.5, { format: 'currency', currency: 'USD' }, 'en-US')).toBe('$1,234.50');
		expect(displayNumber(1234.5, { format: 'currency', currency: 'EUR' }, 'de-DE')).toMatch(/^1\.234,50\s€$/);
		expect(displayNumber(1234.5, { format: 'currency', currency: 'JPY' }, 'en-US')).toMatch(/^¥1,235$/);
		expect(displayNumber(5, { format: 'currency', currency: 'USD', decimals: 0 }, 'en-US')).toBe('$5');
		expect(displayNumber(-3, { format: 'currency' }, 'en-US')).toBe('-$3.00');
		expect(displayNumber(0, { decimals: 2 }, 'en-US')).toBe('0.00');
		expect(displayNumber(-0, undefined, 'en-US')).toBe('0');
	});
	it('never throws and returns "" for non-numbers', () => {
		expect(displayNumber(null)).toBe('');
		expect(displayNumber(undefined)).toBe('');
		expect(displayNumber(NaN)).toBe('');
		expect(displayNumber(Infinity)).toBe('');
		expect(displayNumber(5, { format: 'currency', currency: 'ZZZZ' }, 'en-US')).toBe('$5.00');
		expect(displayNumber(5, { format: 'currency', currency: 'XYZ' }, 'en-US')).toMatch(/5/);
		expect(displayNumber(5, { decimals: 99 }, 'en-US')).toBe('5');
		expect(displayNumber(5, { decimals: -1 }, 'en-US')).toBe('5');
		expect(displayNumber(5, {}, '%%bad%%')).toBe('5');
	});
});

describe('parseNumberInput / numberToInput', () => {
	const en = 'en-US';
	it('parses what people type', () => {
		const n = (t: string, cfg?: Parameters<typeof parseNumberInput>[1], l = en) => {
			const r = parseNumberInput(t, cfg, l);
			return r.ok ? r.value : 'ERR';
		};
		expect(n('12')).toBe(12);
		expect(n(' -3.5 ')).toBe(-3.5);
		expect(n('\u22123')).toBe(-3);
		expect(n('1,234')).toBe(1234);
		expect(n('1,234,567.89')).toBe(1234567.89);
		expect(n('$1,200.50')).toBe(1200.5);
		expect(n('-$5')).toBe(-5);
		expect(n('EUR 7')).toBe(7);
		expect(n('1e3')).toBe(1000);
		expect(n('.5')).toBe(0.5);
		expect(n('1,5')).toBe(1.5); // only readable as a decimal
		expect(n('')).toBeNull();
		expect(n('   ')).toBeNull();
		expect(n('12%')).toBe(0.12);
		expect(n('25', { format: 'percent' })).toBe(0.25);
		expect(n('25%', { format: 'percent' })).toBe(0.25);
		expect(n('7.5', { format: 'percent' })).toBe(0.075);
		expect(n('1.234,5', undefined, 'de-DE')).toBe(1234.5);
		expect(n('1.234', undefined, 'de-DE')).toBe(1234);
		expect(n('1,5', undefined, 'de-DE')).toBe(1.5);
		expect(n('1.234,5')).toBe(1234.5); // the last separator is the decimal one even in en
		for (const bad of ['abc', '1-2', '1.2.3.4', '--1', '12abc34x', '1,2,3', 'Infinity', '1e999', 'x'.repeat(100), '.', ',', '1..2']) {
			expect(n(bad), bad).toBe('ERR');
		}
	});
	it('round-trips through numberToInput', () => {
		for (const v of [0, 1, -1, 0.25, 0.07, 1234.5, 1e-7, 123456789.123]) {
			for (const cfg of [undefined, { format: 'percent' as const }]) {
				const text = numberToInput(v, cfg);
				const back = parseNumberInput(text, cfg, en);
				expect(back.ok && back.value, `${v} -> ${text}`).toBeCloseTo(v, 10);
			}
		}
		expect(numberToInput(0.25, { format: 'percent' })).toBe('25');
		expect(numberToInput(null)).toBe('');
	});
});

describe('safeLink', () => {
	it('links only http(s) and mailto', () => {
		expect(safeLink('https://example.com/a b')).toBe('https://example.com/a%20b');
		expect(safeLink(' http://example.com ')).toBe('http://example.com/');
		expect(safeLink('mailto:me@example.com')).toBe('mailto:me@example.com');
		for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'ftp://x.example', 'example.com', '', '//evil.example', 'https://', null, 5]) {
			expect(safeLink(bad), String(bad)).toBeNull();
		}
	});
});

describe('colours', () => {
	it('cycles through the palette without gray first', () => {
		const seq = Array.from({ length: 16 }, (_, i) => cycleColor(i));
		for (const c of seq) expect(COLORS).toContain(c);
		expect(seq[0]).not.toBe('gray');
		expect(seq[7]).toBe(seq[0]);
		expect(new Set(seq.slice(0, 7)).size).toBe(7);
	});
});
