import { describe, expect, it } from 'vitest';
import { NONE_KEY, RELATIVE_KEYS, bucketLabel, dateBucket, groupProperty, groupRows, groupValueFor, rowGroupKeys, valueAfterMove } from './group.js';
import type { CellValue, DateGroup, View } from './types.js';
import { PROPS, TODAY, local, makeRow, rng, schemaOf } from './test-kit.js';

const schema = schemaOf();
const ctx = { today: TODAY, locale: 'en-US' };
const view = (extra: Partial<View>): View => ({ id: 'v', type: 'board', name: 'Board', ...extra });
const keysOf = (groups: { key: string }[]) => groups.map((g) => g.key);
const textsOf = (g?: { rows: { props: Record<string, CellValue> }[] }) => (g?.rows ?? []).map((r) => r.props.text);

describe('groupProperty', () => {
	it('accepts select, multi_select, checkbox and date properties only', () => {
		expect(groupProperty(view({ groupBy: 'sel' }), schema)?.id).toBe('sel');
		expect(groupProperty(view({ groupBy: 'multi' }), schema)?.id).toBe('multi');
		expect(groupProperty(view({ groupBy: 'chk' }), schema)?.id).toBe('chk');
		expect(groupProperty(view({ groupBy: 'date' }), schema)?.id).toBe('date');
		for (const bad of ['text', 'num', 'title', 'url', 'list', 'rel', 'media', 'ghost']) expect(groupProperty(view({ groupBy: bad }), schema), bad).toBeNull();
		expect(groupProperty(view({}), schema)).toBeNull();
		expect(groupProperty(undefined, schema)).toBeNull();
		expect(groupProperty(view({ groupBy: 'sel' }), undefined as never)).toBeNull();
	});
});

describe('select grouping', () => {
	const rows = [
		makeRow({ sel: 'o2', text: 'r1' }),
		makeRow({ sel: 'o1', text: 'r2' }),
		makeRow({ sel: null, text: 'r3' }),
		makeRow({ sel: 'ghost', text: 'r4' }), // option was deleted
		makeRow({ sel: 'o1', text: 'r5' }),
		makeRow({ text: 'r6' })
	];

	it('one group per option in option order, then "none" last; rows keep their input order', () => {
		const groups = groupRows(rows, view({ groupBy: 'sel' }), schema, ctx);
		expect(keysOf(groups)).toEqual(['o1', 'o2', 'o3', 'o4', 'none']);
		expect(groups[0]).toMatchObject({ key: 'o1', label: 'Alpha', optionId: 'o1', color: 'red' });
		expect(textsOf(groups[0])).toEqual(['r2', 'r5']);
		expect(textsOf(groups[1])).toEqual(['r1']);
		expect(textsOf(groups[2])).toEqual([]);
		expect(textsOf(groups[4])).toEqual(['r3', 'r4', 'r6']); // empty AND stale values land in "none"
		expect(groups[4]).toMatchObject({ key: NONE_KEY, label: 'No value' });
		expect(groups[4].optionId).toBeUndefined();
	});

	it('groupOrder, groupHidden, hideEmptyGroups', () => {
		const ordered = groupRows(rows, view({ groupBy: 'sel', groupOrder: ['o3', 'o1', 'gone'] }), schema, ctx);
		expect(keysOf(ordered)).toEqual(['o3', 'o1', 'o2', 'o4', 'none']); // unlisted keep their order, unknown keys are ignored
		const noneFirst = groupRows(rows, view({ groupBy: 'sel', groupOrder: ['none', 'o2'] }), schema, ctx);
		expect(keysOf(noneFirst)).toEqual(['none', 'o2', 'o1', 'o3', 'o4']); // an explicit position for "none" is respected
		const hidden = groupRows(rows, view({ groupBy: 'sel', groupHidden: ['o1', 'none'] }), schema, ctx);
		expect(keysOf(hidden)).toEqual(['o2', 'o3', 'o4']);
		const noEmpty = groupRows(rows, view({ groupBy: 'sel', hideEmptyGroups: true }), schema, ctx);
		expect(keysOf(noEmpty)).toEqual(['o1', 'o2', 'none']);
		const nothingLeft = groupRows([], view({ groupBy: 'sel', hideEmptyGroups: true }), schema, ctx);
		expect(nothingLeft).toEqual([]);
		const all = groupRows(rows, view({ groupBy: 'sel', groupHidden: ['o1'], hideEmptyGroups: true }), schema, ctx, { includeHidden: true });
		expect(all.map((g) => [g.key, !!g.hidden])).toEqual([
			['o1', true],
			['o2', false],
			['o3', true],
			['o4', true],
			['none', false]
		]);
		expect(all[0].rows).toHaveLength(2); // hidden groups keep their rows
	});

	it('an empty database still shows every column; a view without a usable groupBy gives no groups', () => {
		expect(keysOf(groupRows([], view({ groupBy: 'sel' }), schema, ctx))).toEqual(['o1', 'o2', 'o3', 'o4', 'none']);
		expect(groupRows(rows, view({}), schema, ctx)).toEqual([]);
		expect(groupRows(rows, view({ groupBy: 'text' }), schema, ctx)).toEqual([]);
		expect(groupRows(rows, view({ groupBy: 'ghost' }), schema, ctx)).toEqual([]);
	});

	it('does not change the input rows', () => {
		const copy = JSON.stringify(rows);
		groupRows(rows, view({ groupBy: 'sel' }), schema, ctx);
		expect(JSON.stringify(rows)).toBe(copy);
	});
});

describe('multi_select grouping', () => {
	it('a row appears in every one of its groups; stale ids are ignored; only-stale rows go to "none"', () => {
		const rows = [
			makeRow({ multi: ['o1', 'o2'], text: 'both' }),
			makeRow({ multi: ['o2'], text: 'two' }),
			makeRow({ multi: ['ghost', 'o3'], text: 'live+stale' }),
			makeRow({ multi: ['ghost'], text: 'stale' }),
			makeRow({ multi: [], text: 'empty' }),
			makeRow({ text: 'absent' }),
			makeRow({ multi: ['o1', 'o1'], text: 'dup' })
		];
		const groups = groupRows(rows, view({ groupBy: 'multi' }), schema, ctx);
		const by = Object.fromEntries(groups.map((g) => [g.key, textsOf(g)]));
		expect(by).toEqual({
			o1: ['both', 'dup'],
			o2: ['both', 'two'],
			o3: ['live+stale'],
			o4: [],
			none: ['stale', 'empty', 'absent']
		});
		// the total count of placements = sum over rows of max(1, live ids)
		expect(groups.reduce((n, g) => n + g.rows.length, 0)).toBe(2 + 1 + 1 + 1 + 1 + 1 + 1 + 0);
	});
});

describe('checkbox grouping', () => {
	it('false then true, no "none" group', () => {
		const rows = [makeRow({ chk: true, text: 'a' }), makeRow({ chk: null, text: 'b' }), makeRow({ text: 'c' }), makeRow({ chk: true, text: 'd' })];
		const groups = groupRows(rows, view({ groupBy: 'chk' }), schema, ctx);
		expect(keysOf(groups)).toEqual(['false', 'true']);
		expect(groups.map((g) => g.label)).toEqual(['Unchecked', 'Checked']);
		expect(textsOf(groups[0])).toEqual(['b', 'c']);
		expect(textsOf(groups[1])).toEqual(['a', 'd']);
		expect(keysOf(groupRows(rows, view({ groupBy: 'chk', groupOrder: ['true', 'false'] }), schema, ctx))).toEqual(['true', 'false']);
		expect(keysOf(groupRows(rows, view({ groupBy: 'chk', groupHidden: ['false'] }), schema, ctx))).toEqual(['true']);
	});
});

describe('date grouping', () => {
	const dated = (date: string | null, text: string) => makeRow({ date, text });
	const rows = [
		dated('2026-03-04', 'a'),
		dated('2026-03-04T15:00', 'b'),
		dated('2026-03-05/2026-03-20', 'range'), // placed by its START
		dated('2026-02-27', 'feb'),
		dated('2025-12-31', 'old'),
		dated(null, 'none'),
		dated('garbage', 'bad')
	];

	it('day / month / year buckets are chronological, present buckets only, "none" last', () => {
		const day = groupRows(rows, view({ groupBy: 'date', dateGroup: 'day' }), schema, ctx);
		expect(keysOf(day)).toEqual(['2025-12-31', '2026-02-27', '2026-03-04', '2026-03-05', 'none']);
		expect(day[2].label).toBe('Mar 4, 2026');
		expect(textsOf(day[2])).toEqual(['a', 'b']);
		expect(textsOf(day[4])).toEqual(['none', 'bad']);
		const month = groupRows(rows, view({ groupBy: 'date', dateGroup: 'month' }), schema, ctx);
		expect(keysOf(month)).toEqual(['2025-12', '2026-02', '2026-03', 'none']);
		expect(month.map((g) => g.label)).toEqual(['December 2025', 'February 2026', 'March 2026', 'No value']);
		expect(textsOf(month[2])).toEqual(['a', 'b', 'range']);
		expect(keysOf(groupRows(rows, view({ groupBy: 'date' }), schema, ctx))).toEqual(keysOf(month)); // default = month
		const year = groupRows(rows, view({ groupBy: 'date', dateGroup: 'year' }), schema, ctx);
		expect(keysOf(year)).toEqual(['2025', '2026', 'none']);
		expect(year[1].label).toBe('2026');
	});

	it('week buckets start on the view firstDay (default Monday)', () => {
		// 2026-03-04 is a Wednesday; the week of Sunday 03-01 / Monday 03-02 / Saturday 02-28
		expect(dateBucket('2026-03-04', 'week', ctx)).toBe('2026-03-02');
		expect(dateBucket('2026-03-04', 'week', ctx, 0)).toBe('2026-03-01');
		expect(dateBucket('2026-03-04', 'week', ctx, 6)).toBe('2026-02-28');
		expect(dateBucket('2026-03-01', 'week', ctx)).toBe('2026-02-23'); // a Sunday belongs to the previous Monday-week
		const g = groupRows(rows, view({ groupBy: 'date', dateGroup: 'week', firstDay: 0 }), schema, ctx);
		expect(keysOf(g)).toEqual(['2025-12-28', '2026-02-22', '2026-03-01', 'none']);
		expect(g[2].label).toBe('Week of Mar 1, 2026');
		expect(keysOf(groupRows(rows, view({ groupBy: 'date', dateGroup: 'week' }), schema, { ...ctx, firstDay: 0 }))).toEqual(keysOf(g));
	});

	it('relative buckets around today: all nine exist, boundaries are exact', () => {
		const bucket = (day: string) => dateBucket(day, 'relative', ctx);
		const expectations: [string, string][] = [
			['2026-03-04', 'today'],
			['2026-03-03', 'yesterday'],
			['2026-03-05', 'tomorrow'],
			['2026-03-02', 'last7'],
			['2026-02-25', 'last7'], // 7 days ago
			['2026-02-24', 'last30'], // 8 days ago
			['2026-02-02', 'last30'], // 30 days ago
			['2026-02-01', 'earlier'], // 31 days ago
			['2026-03-06', 'next7'],
			['2026-03-11', 'next7'], // +7
			['2026-03-12', 'next30'], // +8
			['2026-04-03', 'next30'], // +30
			['2026-04-04', 'later'] // +31
		];
		for (const [day, key] of expectations) expect(bucket(day), day).toBe(key);
		const groups = groupRows([dated('2026-03-04', 'x'), dated('2026-03-06', 'y'), dated(null, 'z')], view({ groupBy: 'date', dateGroup: 'relative' }), schema, ctx);
		expect(keysOf(groups)).toEqual([...RELATIVE_KEYS, 'none']); // fixed, chronological, even when empty
		expect(groups.map((g) => g.label).slice(2, 5)).toEqual(['Last 7 days', 'Yesterday', 'Today']);
		expect(textsOf(groups.find((g) => g.key === 'today'))).toEqual(['x']);
		expect(textsOf(groups.find((g) => g.key === 'next7'))).toEqual(['y']);
		expect(keysOf(groupRows([dated('2026-03-04', 'x')], view({ groupBy: 'date', dateGroup: 'relative', hideEmptyGroups: true }), schema, ctx))).toEqual(['today']);
	});

	it('groupOrder and groupHidden apply to date buckets; created time groups by the creation day', () => {
		const g = groupRows(rows, view({ groupBy: 'date', dateGroup: 'month', groupOrder: ['2026-03', '2025-12'], groupHidden: ['none'] }), schema, ctx);
		expect(keysOf(g)).toEqual(['2026-03', '2025-12', '2026-02']);
		const made = [makeRow({}, local(2026, 3, 4), local(2026, 3, 9)), makeRow({}, local(2026, 1, 20))];
		const byCreated = groupRows(made, view({ groupBy: 'created', dateGroup: 'month' }), schema, ctx);
		expect(keysOf(byCreated)).toEqual(['2026-01', '2026-03', 'none']);
		expect(PROPS.created.type).toBe('created_time');
	});

	it('labels', () => {
		expect(bucketLabel('2026-03-04', 'day', ctx)).toBe('Mar 4, 2026');
		expect(bucketLabel('2026-03', 'month', ctx)).toBe('March 2026');
		expect(bucketLabel('2026', 'year', ctx)).toBe('2026');
		expect(bucketLabel('later', 'relative', ctx)).toBe('Later');
		expect(bucketLabel('whatever', 'relative', ctx)).toBe('whatever');
		expect(bucketLabel('2026-13', 'month', ctx)).toBe('2026-13');
	});
});

describe('keys are consistent', () => {
	it('every row lands in at least one group and every key of rowGroupKeys exists (random data)', () => {
		const r = rng(5);
		for (const [prop, mode] of [['sel', undefined], ['multi', undefined], ['chk', undefined], ['date', 'day'], ['date', 'week'], ['date', 'month'], ['date', 'year'], ['date', 'relative']] as [string, DateGroup | undefined][]) {
			const rows = Array.from({ length: 200 }, () =>
				makeRow({
					sel: r.pick(['o1', 'o2', 'o3', 'o4', 'ghost', null]),
					multi: r.pick([null, [], ['o1'], ['o2', 'o3'], ['ghost'], ['o4', 'ghost', 'o1']]),
					chk: r.pick([true, null]),
					date: r.pick([null, '2026-03-04', '2026-02-10T10:00', '2025-01-01/2025-01-09', 'bad', '2027-12-31'])
				})
			);
			const v = view({ groupBy: prop, dateGroup: mode });
			const groups = groupRows(rows, v, schema, ctx);
			const keys = new Set(keysOf(groups));
			expect(keys.size).toBe(groups.length); // unique keys
			let placements = 0;
			for (const row of rows) {
				const ks = rowGroupKeys(row, v, PROPS[prop], ctx);
				expect(ks.length).toBeGreaterThan(0);
				for (const k of ks) expect(keys.has(k), `${prop}/${mode} ${k}`).toBe(true);
				placements += ks.length;
			}
			expect(groups.reduce((n, g) => n + g.rows.length, 0)).toBe(placements);
			if (prop !== 'multi') expect(placements).toBe(rows.length); // single-valued: a partition
		}
	});
});

describe('group values (prefill and card moves)', () => {
	const v = (extra: Partial<View>) => view({ groupBy: 'sel', ...extra });
	it('turns a group key back into a cell value', () => {
		expect(groupValueFor(v({}), PROPS.sel, 'o2')).toBe('o2');
		expect(groupValueFor(v({}), PROPS.sel, 'ghost')).toBeNull();
		expect(groupValueFor(v({}), PROPS.sel, 'none')).toBeNull();
		expect(groupValueFor(v({}), PROPS.multi, 'o3')).toEqual(['o3']);
		expect(groupValueFor(v({}), PROPS.chk, 'true')).toBe(true);
		expect(groupValueFor(v({}), PROPS.chk, 'false')).toBeNull();
		expect(groupValueFor(v({ dateGroup: 'day' }), PROPS.date, '2026-03-04')).toBe('2026-03-04');
		expect(groupValueFor(v({ dateGroup: 'week' }), PROPS.date, '2026-03-02')).toBe('2026-03-02');
		expect(groupValueFor(v({ dateGroup: 'month' }), PROPS.date, '2026-03')).toBe('2026-03-01');
		expect(groupValueFor(v({}), PROPS.date, '2026-03')).toBe('2026-03-01'); // month is the default
		expect(groupValueFor(v({ dateGroup: 'year' }), PROPS.date, '2026')).toBe('2026-01-01');
		expect(groupValueFor(v({ dateGroup: 'month' }), PROPS.date, '2026-13')).toBeNull();
		expect(groupValueFor(v({ dateGroup: 'relative' }), PROPS.date, 'today', { today: TODAY })).toBe('2026-03-04');
		expect(groupValueFor(v({ dateGroup: 'relative' }), PROPS.date, 'tomorrow', { today: TODAY })).toBe('2026-03-05');
		expect(groupValueFor(v({ dateGroup: 'relative' }), PROPS.date, 'last7', { today: TODAY })).toBe('2026-03-02');
		expect(groupValueFor(v({ dateGroup: 'relative' }), PROPS.date, 'today')).toBeNull(); // needs today
		expect(groupValueFor(v({}), PROPS.created, '2026-03')).toBeNull(); // computed: can not be set
		expect(groupValueFor(v({}), PROPS.text, 'x')).toBeNull();
	});

	it('every date bucket value falls back into the bucket it came from', () => {
		for (const mode of ['day', 'week', 'month', 'year', 'relative'] as DateGroup[]) {
			for (const day of ['2026-03-04', '2026-03-01', '2026-02-27', '2026-12-31', '2026-04-20', '2025-11-02']) {
				const key = dateBucket(day, mode, ctx);
				const value = groupValueFor({ dateGroup: mode }, PROPS.date, key, ctx) as string;
				expect(value, `${mode} ${key}`).toBeTruthy();
				expect(dateBucket(value, mode, ctx), `${mode} ${day}`).toBe(key);
			}
		}
	});

	it('moving a card swaps just that option for a multi_select', () => {
		const m = view({ groupBy: 'multi' });
		const move = (current: CellValue, from: string, to: string) => valueAfterMove(m, schema, current, from, to);
		expect(move(['o1', 'o2'], 'o1', 'o3')).toEqual({ prop: 'multi', value: ['o2', 'o3'] });
		expect(move(['o1'], 'o1', 'o2')).toEqual({ prop: 'multi', value: ['o2'] });
		expect(move(['o1', 'o2'], 'o1', 'o2')).toEqual({ prop: 'multi', value: ['o2'] }); // no duplicate
		expect(move(['o1'], 'o1', 'none')).toEqual({ prop: 'multi', value: null });
		expect(move(null, 'none', 'o2')).toEqual({ prop: 'multi', value: ['o2'] });
		expect(move(['o1', 'ghost'], 'o1', 'ghost')).toEqual({ prop: 'multi', value: null }); // never adds a stale id
		const s = view({ groupBy: 'sel' });
		expect(valueAfterMove(s, schema, 'o1', 'o1', 'o3')).toEqual({ prop: 'sel', value: 'o3' });
		expect(valueAfterMove(s, schema, 'o1', 'o1', 'none')).toEqual({ prop: 'sel', value: null });
		expect(valueAfterMove(view({ groupBy: 'chk' }), schema, null, 'false', 'true')).toEqual({ prop: 'chk', value: true });
		expect(valueAfterMove(view({ groupBy: 'chk' }), schema, true, 'true', 'false')).toEqual({ prop: 'chk', value: null });
		expect(valueAfterMove(view({ groupBy: 'created' }), schema, null, 'a', 'b')).toBeUndefined();
		expect(valueAfterMove(view({}), schema, null, 'a', 'b')).toBeUndefined();
	});
});
