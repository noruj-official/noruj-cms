import { describe, expect, it } from 'vitest';
import { prefillForNewRow, prefillFromFilters, prefillFromGroup, queryRows, rowSearchText, searchWords } from './query.js';
import { evaluateFilter } from './filter.js';
import { sortRows } from './sort.js';
import { groupRows } from './group.js';
import type { CellValue, Filter, FilterGroup, FilterOp, View } from './types.js';
import { FILE, OPTS, PROPS, TODAY, U, local, makeRow, rng, schemaOf } from './test-kit.js';

const schema = schemaOf();
let nid = 0;
const f = (prop: string, op: FilterOp, value?: Filter['value'], value2?: Filter['value2']): Filter => ({ id: `f${++nid}`, prop, op, value, value2 });
const and = (...items: (Filter | FilterGroup)[]): FilterGroup => ({ id: `g${++nid}`, op: 'and', items });
const or = (...items: (Filter | FilterGroup)[]): FilterGroup => ({ id: `g${++nid}`, op: 'or', items });
const view = (extra: Partial<View> = {}): View => ({ id: 'v', type: 'table', name: 'Table', ...extra });
const texts = (rows: { props: Record<string, CellValue> }[]) => rows.map((r) => r.props.title);

describe('queryRows', () => {
	const rows = [
		makeRow({ title: 'Write report', sel: 'o1', num: 5, text: 'quarterly numbers', multi: ['o1', 'o2'], chk: true }),
		makeRow({ title: 'Plan trip', sel: 'o2', num: 9, text: 'flights and hotel', multi: ['o2'] }),
		makeRow({ title: 'Buy gift', sel: 'o1', num: null, text: 'birthday', multi: [] }),
		makeRow({ title: 'Call dentist', sel: null, num: 2, text: 'cleaning', chk: true }),
		makeRow({ title: 'Report bug', sel: 'o3', num: 7, text: 'login page', multi: ['o3'] })
	];
	const q = (v: View, search?: string, source = rows) => queryRows(schema, v, source, { today: TODAY, search });

	it('with an empty view returns every row in input order', () => {
		const out = q(view());
		expect(texts(out.rows)).toEqual(texts(rows));
		expect(out).toMatchObject({ total: 5, matched: 5, groups: null });
		expect(out.rows).not.toBe(rows);
	});

	it('filters, searches and sorts, in that order, and counts', () => {
		const v = view({ filter: and(f('num', 'gte', 2)), sorts: [{ prop: 'num', dir: 'desc' }] });
		const out = q(v);
		expect(texts(out.rows)).toEqual(['Plan trip', 'Report bug', 'Write report', 'Call dentist']);
		expect(out).toMatchObject({ total: 5, matched: 4 });
		const searched = q(v, 'report');
		expect(texts(searched.rows)).toEqual(['Report bug', 'Write report']);
		expect(searched).toMatchObject({ total: 5, matched: 2 });
	});

	it('search: every word must match; case, accents-as-typed and order do not matter', () => {
		expect(texts(q(view(), 'REPORT').rows)).toEqual(['Write report', 'Report bug']);
		expect(texts(q(view(), 'report bug').rows)).toEqual(['Report bug']);
		expect(texts(q(view(), 'bug report').rows)).toEqual(['Report bug']);
		expect(texts(q(view(), 'report xyz').rows)).toEqual([]);
		expect(texts(q(view(), '  report   quarterly ').rows)).toEqual(['Write report']);
		expect(q(view(), '').rows).toHaveLength(5);
		expect(q(view(), '   ').rows).toHaveLength(5);
		expect(q(view(), undefined).rows).toHaveLength(5);
	});

	it('search looks at hidden properties too, and at option NAMES (not ids)', () => {
		const hidden = view({ hidden: ['text', 'sel'] });
		expect(texts(q(hidden, 'quarterly').rows)).toEqual(['Write report']); // the "text" column is hidden in this view
		expect(texts(q(hidden, 'alpha').rows)).toEqual(['Write report', 'Buy gift']); // select option name "Alpha"
		expect(texts(q(view(), 'o1').rows)).toEqual([]); // the id is not text
		expect(texts(q(view(), 'beta gamma').rows)).toEqual([]);
		expect(texts(q(view(), 'beta alpha').rows)).toEqual(['Write report']); // a multi_select row: both names
		expect(texts(q(view(), '9').rows)).toEqual(['Plan trip']); // numbers are searchable
	});

	it('search covers checklist text, urls, dates and (with titles) relations; not computed times or media', () => {
		const more = [
			makeRow({ title: 'A', list: [{ id: 'a', text: 'buy stamps', done: false }], url: 'https://zebra.example', date: '2026-07-04', rel: [U[0]], media: [FILE] }),
			makeRow({ title: 'B' }, local(2031, 5, 5))
		];
		const s = (term: string, relationTitle?: (id: string) => string | undefined) => texts(queryRows(schema, view(), more, { today: TODAY, search: term, relationTitle }).rows);
		expect(s('stamps')).toEqual(['A']);
		expect(s('zebra')).toEqual(['A']);
		expect(s('2026-07')).toEqual(['A']);
		expect(s('linked')).toEqual([]);
		expect(s('linked', (id) => (id === U[0] ? 'Linked row' : undefined))).toEqual(['A']);
		expect(s('2031')).toEqual([]); // created time is not searched
		expect(s('file')).toEqual([]);
		expect(rowSearchText(schema, more[0])).toContain('buy stamps');
		expect(rowSearchText(schema, more[0]).length).toBeGreaterThan(10);
	});

	it('searchWords folds, de-duplicates and bounds', () => {
		expect(searchWords('Foo  FOO bar')).toEqual(['foo', 'bar']);
		expect(searchWords('')).toEqual([]);
		expect(searchWords(undefined)).toEqual([]);
		expect(searchWords(5 as unknown as string)).toEqual([]);
		expect(searchWords(Array.from({ length: 30 }, (_, i) => `w${i}`).join(' '))).toHaveLength(10);
		expect(searchWords('x'.repeat(500))[0]).toHaveLength(64);
		expect(searchWords('\uff21\uff22')).toEqual(['ab']);
	});

	it('groups follow the same filter / search / sort and keep the sorted order inside each group', () => {
		const v = view({ groupBy: 'sel', sorts: [{ prop: 'num', dir: 'desc' }], filter: and(f('num', 'gt', 1)) });
		const out = q(v);
		expect(out.groups?.map((g) => g.key)).toEqual(['o1', 'o2', 'o3', 'o4', 'none']);
		expect(out.groups?.map((g) => texts(g.rows))).toEqual([['Write report'], ['Plan trip'], ['Report bug'], [], ['Call dentist']]);
		expect(out.matched).toBe(4);
		expect(out.groups?.reduce((n, g) => n + g.rows.length, 0)).toBe(4);
		// the search narrows the groups too
		expect(q(v, 'report').groups?.map((g) => g.rows.length)).toEqual([1, 0, 1, 0, 0]);
		// a multi_select row appears in several groups but is counted once in `matched`
		const multi = q(view({ groupBy: 'multi' }));
		expect(multi.matched).toBe(5);
		expect(multi.groups?.reduce((n, g) => n + g.rows.length, 0)).toBe(6); // 2 + 1 + 1 (empty []) + 1 (absent) + 1
	});

	it('is exactly filter -> search -> sort -> group composed by hand (random data)', () => {
		const r = rng(11);
		const data = Array.from({ length: 300 }, (_, i) =>
			makeRow({
				title: `row ${i} ${r.pick(['alpha', 'beta', 'gamma'])}`,
				num: r.pick([null, 1, 2, 3, 4]),
				sel: r.pick(['o1', 'o2', 'o3', 'ghost', null]),
				date: r.pick([null, '2026-03-04', '2026-03-10', '2026-02-01/2026-02-09']),
				chk: r.pick([true, null])
			})
		);
		for (let t = 0; t < 40; t++) {
			const v = view({
				groupBy: r.pick(['sel', 'chk', 'date']),
				dateGroup: 'week',
				filter: r.bool() ? or(f('num', 'gte', r.int(5)), and(f('chk', 'checked'), f('sel', 'is_none', ['o1']))) : and(),
				sorts: [
					{ prop: r.pick(['num', 'sel', 'date', 'title']), dir: r.bool() ? 'asc' : 'desc' },
					{ prop: 'chk', dir: 'asc' }
				]
			});
			const search = r.pick(['', 'alpha', 'beta row', 'zzz']);
			const out = queryRows(schema, v, data, { today: TODAY, search });
			const filtered = data.filter((row) => evaluateFilter(v.filter, row, schema, { today: TODAY }));
			const words = searchWords(search);
			const searched = filtered.filter((row) => words.every((w) => rowSearchText(schema, row).includes(w)));
			const sorted = sortRows(searched, v.sorts, schema);
			expect(out.rows.map((x) => x.id)).toEqual(sorted.map((x) => x.id));
			expect(out.matched).toBe(sorted.length);
			expect(out.total).toBe(300);
			const groups = groupRows(sorted, v, schema, { today: TODAY });
			expect(out.groups?.map((g) => [g.key, g.rows.map((x) => x.id)])).toEqual(groups.map((g) => [g.key, g.rows.map((x) => x.id)]));
		}
	});

	it('never throws on a malformed view, schema or rows', () => {
		const junk = { filter: 5, sorts: 'no', groupBy: {}, hidden: 1, groupOrder: 'x' } as unknown as View;
		expect(() => queryRows(schema, junk, rows, { today: TODAY })).not.toThrow();
		expect(queryRows(schema, junk, rows, { today: TODAY }).rows).toHaveLength(5);
		expect(queryRows(schema, undefined, rows, { today: TODAY }).rows).toHaveLength(5);
		expect(queryRows(schema, null, [], { today: TODAY })).toEqual({ rows: [], groups: null, total: 0, matched: 0 });
		expect(queryRows({ properties: [] }, view({ sorts: [{ prop: 'x', dir: 'asc' }] }), rows, { today: TODAY }).rows).toHaveLength(5);
		expect(() => queryRows(undefined as never, view(), rows, { today: TODAY })).not.toThrow();
		expect(() => queryRows(schema, view(), undefined as never, { today: TODAY })).not.toThrow();
		expect(queryRows(schema, view(), rows, undefined as never).rows).toHaveLength(5);
	});
});

describe('performance (5,000 rows)', () => {
	const r = rng(2026);
	const words = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta'];
	const data = Array.from({ length: 5000 }, (_, i) =>
		makeRow(
			{
				title: `Task ${i} ${r.pick(words)} ${r.pick(words)}`,
				text: r.pick(words) + ' ' + r.pick(words),
				num: r.bool(0.9) ? r.int(1000) : null,
				sel: r.pick(['o1', 'o2', 'o3', 'o4', null]),
				multi: r.pick([[], ['o1'], ['o1', 'o2'], ['o3']]),
				date: r.pick([null, '2026-03-04', '2026-03-10', '2026-02-01/2026-02-09', '2025-11-30']),
				chk: r.pick([true, null])
			},
			local(2026, 1 + r.int(3), 1 + r.int(28)),
			local(2026, 1 + r.int(3), 1 + r.int(28))
		)
	);
	const heavy = view({
		filter: and(
			f('title', 'not_contains', 'zzz'),
			f('num', 'gte', 10),
			f('sel', 'is_none', ['o4']),
			f('multi', 'is_none', ['o3']),
			f('date', 'not_empty'),
			or(f('chk', 'unchecked'), f('text', 'contains', 'a'))
		),
		sorts: [
			{ prop: 'sel', dir: 'asc' },
			{ prop: 'title', dir: 'desc' }
		],
		groupBy: 'sel'
	});

	it('6 filters + 2 sorts + grouping stay far below 100 ms per query on average', () => {
		queryRows(schema, heavy, data, { today: TODAY }); // warm up (JIT, collator)
		const runs = 7;
		const t0 = performance.now();
		let out = queryRows(schema, heavy, data, { today: TODAY });
		for (let i = 1; i < runs; i++) out = queryRows(schema, heavy, data, { today: TODAY });
		const avg = (performance.now() - t0) / runs;
		expect(out.matched).toBeGreaterThan(500); // the filters really let a lot through
		expect(out.matched).toBeLessThan(5000);
		expect(out.groups?.reduce((n, g) => n + g.rows.length, 0)).toBe(out.matched);
		console.info(`[perf] 5000 rows, 6 filters + 2 sorts + grouping: ${avg.toFixed(1)} ms (matched ${out.matched})`);
		expect(avg).toBeLessThan(100);
	});

	it('typing in the search box (all rows, one word) stays interactive', () => {
		queryRows(schema, view(), data, { today: TODAY, search: 'alp' });
		const t0 = performance.now();
		const out = queryRows(schema, view(), data, { today: TODAY, search: 'alpha beta' });
		const ms = performance.now() - t0;
		console.info(`[perf] 5000 rows, 2-word search: ${ms.toFixed(1)} ms (matched ${out.matched})`);
		expect(out.matched).toBeGreaterThan(0);
		expect(ms).toBeLessThan(250);
	});
});

describe('prefillFromFilters', () => {
	const pre = (filter: FilterGroup | undefined, today: string | undefined = TODAY) => prefillFromFilters(view({ filter }), schema, { today });

	it('derives values that satisfy top-level AND conditions', () => {
		expect(pre(and(f('sel', 'is_any', ['o2'])))).toEqual({ sel: 'o2' });
		expect(pre(and(f('multi', 'is_any', ['o3'])))).toEqual({ multi: ['o3'] });
		expect(pre(and(f('multi', 'has_all', ['o1', 'o2'])))).toEqual({ multi: ['o1', 'o2'] });
		expect(pre(and(f('chk', 'checked')))).toEqual({ chk: true });
		expect(pre(and(f('num', 'eq', 42)))).toEqual({ num: 42 });
		expect(pre(and(f('num', 'eq', '7')))).toEqual({ num: 7 });
		expect(pre(and(f('text', 'is', 'Inbox')))).toEqual({ text: 'Inbox' });
		expect(pre(and(f('title', 'contains', 'bug')))).toEqual({ title: 'bug' });
		expect(pre(and(f('url', 'starts_with', 'https://')))).toEqual({ url: 'https://' });
		expect(pre(and(f('date', 'is', '2026-05-06')))).toEqual({ date: '2026-05-06' });
		expect(pre(and(f('date', 'is', '@today+7')))).toEqual({ date: '2026-03-11' });
		expect(pre(and(f('date', 'on_or_after', '@today')))).toEqual({ date: '2026-03-04' });
		expect(pre(and(f('date', 'before', '2026-03-01')))).toEqual({ date: '2026-02-28' });
		expect(pre(and(f('date', 'after', '2026-02-28')))).toEqual({ date: '2026-03-01' });
		expect(pre(and(f('date', 'between', '2026-03-09', '2026-03-02')))).toEqual({ date: '2026-03-02' });
		expect(pre(and(f('rel', 'has_any', [U[1].toUpperCase()])))).toEqual({ rel: [U[1]] });
		expect(pre(and(f('sel', 'is_any', ['o1']), f('chk', 'checked'), f('num', 'eq', 1)))).toEqual({ sel: 'o1', chk: true, num: 1 });
	});

	it('only where one value satisfies the condition', () => {
		expect(pre(and(f('sel', 'is_any', ['o1', 'o2'])))).toEqual({}); // two options: no single answer
		expect(pre(and(f('sel', 'is_none', ['o1'])))).toEqual({});
		expect(pre(and(f('sel', 'is_any', ['ghost'])))).toEqual({}); // a stale option can not be set
		expect(pre(and(f('multi', 'is_any', ['o1', 'o2'])))).toEqual({});
		expect(pre(and(f('multi', 'has_all', ['o1', 'ghost'])))).toEqual({});
		expect(pre(and(f('chk', 'unchecked')))).toEqual({});
		expect(pre(and(f('num', 'gt', 3)))).toEqual({});
		expect(pre(and(f('text', 'is_not', 'x')))).toEqual({});
		expect(pre(and(f('text', 'empty')))).toEqual({});
		expect(pre(and(f('date', 'empty')))).toEqual({});
		expect(pre(and(f('rel', 'has_any', [U[0], U[1]])))).toEqual({});
		expect(pre(and(f('created', 'is', '2026-03-04')))).toEqual({}); // computed values can never be set
		expect(pre(and(f('edited', 'on_or_after', '@today')))).toEqual({});
		expect(pre(and(f('list', 'complete')))).toEqual({});
	});

	it('never takes anything from an OR group, but does from nested ANDs', () => {
		expect(pre(or(f('sel', 'is_any', ['o1'])))).toEqual({});
		expect(pre(or(f('sel', 'is_any', ['o1']), f('chk', 'checked')))).toEqual({});
		expect(pre(and(f('chk', 'checked'), or(f('sel', 'is_any', ['o1']), f('num', 'eq', 1))))).toEqual({ chk: true });
		expect(pre(and(and(f('sel', 'is_any', ['o2'])), f('chk', 'checked')))).toEqual({ sel: 'o2', chk: true });
		expect(pre(and(or(and(f('sel', 'is_any', ['o2']))), f('chk', 'checked')))).toEqual({ chk: true });
	});

	it('unfinished or unknown conditions and conflicting ones give nothing', () => {
		expect(pre(and(f('text', 'is', '')))).toEqual({});
		expect(pre(and(f('sel', 'is_any', [])))).toEqual({});
		expect(pre(and(f('ghost', 'is', 'x')))).toEqual({});
		const noToday = (filter: FilterGroup) => prefillFromFilters(view({ filter }), schema);
		expect(noToday(and(f('date', 'is', '@today')))).toEqual({}); // relative needs today
		expect(noToday(and(f('date', 'is', '2026-01-01')))).toEqual({ date: '2026-01-01' });
		expect(pre(and(f('num', 'eq', 1), f('num', 'eq', 2)))).toEqual({}); // contradiction: leave it empty
		expect(pre(and(f('num', 'eq', 1), f('num', 'eq', 1)))).toEqual({ num: 1 });
		expect(pre(and(f('text', 'contains', 'a'), f('text', 'contains', 'b'), f('chk', 'checked')))).toEqual({ chk: true });
		expect(pre(undefined)).toEqual({});
		expect(prefillFromFilters(undefined, schema)).toEqual({});
		expect(prefillFromFilters(null, schema)).toEqual({});
		expect(prefillFromFilters(view(), schema)).toEqual({});
	});

	it('a prefilled row satisfies the filters it was derived from', () => {
		const filters: FilterGroup[] = [
			and(f('sel', 'is_any', ['o2']), f('chk', 'checked'), f('num', 'eq', 3), f('date', 'is', '@today+2'), f('text', 'contains', 'abc')),
			and(f('multi', 'has_all', ['o1', 'o3']), f('title', 'starts_with', 'Hi'), f('date', 'before', '@today')),
			and(f('date', 'between', '@today-3', '@today+3'), f('url', 'is', 'https://x.example'))
		];
		for (const filter of filters) {
			const props = prefillFromFilters(view({ filter }), schema, { today: TODAY });
			expect(Object.keys(props).length).toBeGreaterThan(1);
			expect(evaluateFilter(filter, makeRow(props), schema, { today: TODAY })).toBe(true);
		}
	});
});

describe('prefillFromGroup / prefillForNewRow', () => {
	it('puts a new row into the group', () => {
		expect(prefillFromGroup(view({ groupBy: 'sel' }), schema, 'o3')).toEqual({ sel: 'o3' });
		expect(prefillFromGroup(view({ groupBy: 'multi' }), schema, 'o2')).toEqual({ multi: ['o2'] });
		expect(prefillFromGroup(view({ groupBy: 'chk' }), schema, 'true')).toEqual({ chk: true });
		expect(prefillFromGroup(view({ groupBy: 'chk' }), schema, 'false')).toEqual({});
		expect(prefillFromGroup(view({ groupBy: 'date', dateGroup: 'month' }), schema, '2026-05')).toEqual({ date: '2026-05-01' });
		expect(prefillFromGroup(view({ groupBy: 'date', dateGroup: 'relative' }), schema, 'tomorrow', { today: TODAY })).toEqual({ date: '2026-03-05' });
		expect(prefillFromGroup(view({ groupBy: 'sel' }), schema, 'none')).toEqual({});
		expect(prefillFromGroup(view({ groupBy: 'sel' }), schema, 'ghost')).toEqual({});
		expect(prefillFromGroup(view({}), schema, 'o1')).toEqual({});
		expect(prefillFromGroup(undefined, schema, 'o1')).toEqual({});
	});
	it('prefillForNewRow merges filter and group values; the group wins', () => {
		const v = view({ groupBy: 'sel', filter: and(f('sel', 'is_any', ['o1']), f('chk', 'checked')) });
		expect(prefillForNewRow(v, schema)).toEqual({ sel: 'o1', chk: true });
		expect(prefillForNewRow(v, schema, 'o2')).toEqual({ sel: 'o2', chk: true });
		expect(prefillForNewRow(v, schema, 'none')).toEqual({ sel: 'o1', chk: true });
		expect(OPTS.length).toBe(4);
		expect(PROPS.sel.options).toBe(OPTS);
	});
});
