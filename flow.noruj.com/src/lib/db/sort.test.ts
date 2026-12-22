import { describe, expect, it } from 'vitest';
import { effectiveSorts, sortRows } from './sort.js';
import { compareValues, isEmpty, rowValue } from './values.js';
import { LIMITS } from './types.js';
import type { CellValue, Property, Sort } from './types.js';
import { PROPS, makeRow, rng, schemaOf } from './test-kit.js';
import type { Rng } from './test-kit.js';

const schema = schemaOf();
const ids = (rows: { id: string }[]) => rows.map((r) => r.id);
const asc = (prop: string): Sort => ({ prop, dir: 'asc' });
const desc = (prop: string): Sort => ({ prop, dir: 'desc' });

describe('sortRows', () => {
	it('sorts ascending and descending, empty values last in BOTH directions', () => {
		const rows = ([{ num: 3 }, { num: null }, { num: -1 }, {}, { num: 10 }, { num: 0 }] as Record<string, CellValue>[]).map((p) => makeRow(p));
		const nums = (sorts: Sort[]) => sortRows(rows, sorts, schema).map((r) => r.props.num ?? null);
		expect(nums([asc('num')])).toEqual([-1, 0, 3, 10, null, null]);
		expect(nums([desc('num')])).toEqual([10, 3, 0, -1, null, null]);
		const texts = ['b', '', 'a', 'C', null, 'item 10', 'item 2'].map((t) => makeRow({ text: t }));
		const tx = (sorts: Sort[]) => sortRows(texts, sorts, schema).map((r) => r.props.text || null);
		expect(tx([asc('text')])).toEqual(['a', 'b', 'C', 'item 2', 'item 10', null, null]);
		expect(tx([desc('text')])).toEqual(['item 10', 'item 2', 'C', 'b', 'a', null, null]);
	});

	it('is stable: rows that tie keep their input order, in both directions', () => {
		const rows = Array.from({ length: 40 }, (_, i) => makeRow({ num: i % 3 === 0 ? null : i % 2, text: `t${i}` }));
		for (const dir of ['asc', 'desc'] as const) {
			const sorted = sortRows(rows, [{ prop: 'num', dir }], schema);
			for (let i = 1; i < sorted.length; i++) {
				const a = sorted[i - 1];
				const b = sorted[i];
				if ((a.props.num ?? null) === (b.props.num ?? null)) expect(rows.indexOf(a)).toBeLessThan(rows.indexOf(b));
			}
		}
	});

	it('multi-level: the first sort wins, the next breaks ties, each with its own direction', () => {
		const rows = [
			makeRow({ sel: 'o2', num: 1, text: 'a' }),
			makeRow({ sel: 'o1', num: 5, text: 'b' }),
			makeRow({ sel: 'o2', num: 9, text: 'c' }),
			makeRow({ sel: 'o1', num: 5, text: 'd' }),
			makeRow({ sel: null, num: 7, text: 'e' }),
			makeRow({ sel: 'o1', num: null, text: 'f' })
		];
		const order = (sorts: Sort[]) => sortRows(rows, sorts, schema).map((r) => r.props.text);
		expect(order([asc('sel'), desc('num')])).toEqual(['b', 'd', 'f', 'c', 'a', 'e']); // o1 (5,5,empty last), o2 (9,1), empty
		expect(order([desc('sel'), asc('num')])).toEqual(['a', 'c', 'b', 'd', 'f', 'e']); // o2 first now, empty select still last
		expect(order([asc('sel'), asc('num'), desc('text')])).toEqual(['d', 'b', 'f', 'a', 'c', 'e']); // third level breaks the 5/5 tie
	});

	it('sorts by select option ORDER, not by name, and puts stale ids with the empties', () => {
		const rows = ['o3', 'o1', 'ghost', 'o4', 'o2', null].map((s, i) => makeRow({ sel: s, text: `r${i}` }));
		// options are Alpha, Beta, Gamma, Delta in that order: o4 (Delta) comes after o3 (Gamma) even though D < G alphabetically
		expect(sortRows(rows, [asc('sel')], schema).map((r) => r.props.sel ?? null)).toEqual(['o1', 'o2', 'o3', 'o4', 'ghost', null]);
		expect(sortRows(rows, [desc('sel')], schema).map((r) => r.props.sel ?? null)).toEqual(['o4', 'o3', 'o2', 'o1', 'ghost', null]);
	});

	it('sorts dates (start, then end), checkboxes, created time', () => {
		const dates = ['2026-03-05', null, '2026-03-04T10:00', '2026-03-04', '2026-03-04/2026-03-09', '2025-12-31'].map((d) => makeRow({ date: d }));
		expect(sortRows(dates, [asc('date')], schema).map((r) => r.props.date ?? null)).toEqual([
			'2025-12-31',
			'2026-03-04',
			'2026-03-04/2026-03-09',
			'2026-03-04T10:00',
			'2026-03-05',
			null
		]);
		const checks = [true, null, true, null].map((c, i) => makeRow({ chk: c, text: `c${i}` }));
		expect(sortRows(checks, [asc('chk')], schema).map((r) => r.props.text)).toEqual(['c1', 'c3', 'c0', 'c2']);
		expect(sortRows(checks, [desc('chk')], schema).map((r) => r.props.text)).toEqual(['c0', 'c2', 'c1', 'c3']);
		const stamped = [300, 100, 200].map((t) => makeRow({}, t, t));
		expect(sortRows(stamped, [asc('created')], schema).map((r) => r.created_at)).toEqual([100, 200, 300]);
		expect(sortRows(stamped, [desc('edited')], schema).map((r) => r.updated_at)).toEqual([300, 200, 100]);
	});

	it('does not change the input and returns a copy even when there is nothing to sort', () => {
		const rows = [makeRow({ num: 2 }), makeRow({ num: 1 })];
		const copy = [...rows];
		const out = sortRows(rows, [asc('num')], schema);
		expect(rows).toEqual(copy);
		expect(out).not.toBe(rows);
		expect(sortRows(rows, [], schema)).toEqual(rows);
		expect(sortRows(rows, [], schema)).not.toBe(rows);
		expect(sortRows(rows, undefined, schema)).toEqual(rows);
		expect(sortRows([], [asc('num')], schema)).toEqual([]);
		expect(sortRows([rows[0]], [asc('num')], schema)).toEqual([rows[0]]);
	});

	it('ignores unknown properties, repeated properties and sorts beyond the limit', () => {
		const rows = [makeRow({ num: 2, text: 'b' }), makeRow({ num: 1, text: 'a' })];
		expect(sortRows(rows, [asc('ghost')], schema)).toEqual(rows);
		expect(sortRows(rows, [asc('ghost'), asc('num')], schema).map((r) => r.props.num)).toEqual([1, 2]);
		// "num" twice: the first use counts
		expect(sortRows(rows, [desc('num'), asc('num')], schema).map((r) => r.props.num)).toEqual([2, 1]);
		const many: Sort[] = ['title', 'text', 'num', 'sel', 'multi', 'date', 'chk'].map((p) => asc(p));
		expect(effectiveSorts(many, schema)).toHaveLength(LIMITS.sorts);
		expect(effectiveSorts([null, 5, {}] as unknown as Sort[], schema)).toEqual([]);
		expect(effectiveSorts('x' as unknown as Sort[], schema)).toEqual([]);
		expect(effectiveSorts([asc('num')], undefined as never)).toEqual([]);
		expect(effectiveSorts([{ prop: 'num', dir: 'sideways' as 'asc' }], schema)[0].desc).toBe(false);
	});

	it('property test: equals a stack of stable single-level sorts, least significant level first', () => {
		const r = rng(99);
		const pool = ['title', 'text', 'num', 'sel', 'multi', 'date', 'chk', 'list', 'created', 'rel'];
		const cell = (id: string, rnd: Rng): CellValue | undefined => {
			switch (id) {
				case 'title':
				case 'text':
					return rnd.pick(['a', 'B', 'b', 'item 2', 'item 10', '', null, '\u00e9']);
				case 'num':
					return rnd.pick([1, 2, 2, 3, null, -4]);
				case 'sel':
					return rnd.pick(['o1', 'o2', 'o3', 'ghost', null]);
				case 'multi':
					return rnd.pick([['o1'], ['o2', 'o1'], ['o3'], null, [], ['ghost']]);
				case 'date':
					return rnd.pick(['2026-01-01', '2026-01-01T09:00', '2026-02-01/2026-02-03', null, '2025-05-05']);
				case 'chk':
					return rnd.pick([true, null]);
				case 'list':
					return rnd.pick([null, [{ id: 'a', text: 'a', done: true }], [{ id: 'a', text: 'a', done: false }]]);
				case 'rel':
					return rnd.pick([null, ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'], []]);
				default:
					return undefined;
			}
		};
		// reference: one level = empties last, otherwise compareValues (negated for desc)
		const level = (p: Property, dir: 'asc' | 'desc') => (a: CellValue, b: CellValue): number => {
			const ea = p.type !== 'checkbox' && isEmpty(p, a);
			const eb = p.type !== 'checkbox' && isEmpty(p, b);
			if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1;
			return dir === 'asc' ? compareValues(p, a, b) : -compareValues(p, a, b);
		};
		for (let t = 0; t < 120; t++) {
			const rows = Array.from({ length: 60 }, () => {
				const props: Record<string, CellValue> = {};
				for (const id of pool) {
					const v = cell(id, r);
					if (v !== undefined) props[id] = v;
				}
				return makeRow(props, r.pick([1, 2, 3]), r.pick([1, 2, 3]));
			});
			const sorts: Sort[] = [];
			const n = 1 + r.int(4);
			while (sorts.length < n) {
				const prop = r.pick(pool);
				if (!sorts.some((s) => s.prop === prop)) sorts.push({ prop, dir: r.bool() ? 'asc' : 'desc' });
			}
			let want = [...rows];
			for (const s of [...sorts].reverse()) {
				const p = PROPS[s.prop];
				const cmp = level(p, s.dir);
				want = want.sort((a, b) => cmp(rowValue(p, a), rowValue(p, b))); // Array#sort is stable
			}
			expect(ids(sortRows(rows, sorts, schema))).toEqual(ids(want));
		}
	});
});
