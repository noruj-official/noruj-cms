import { describe, expect, it } from 'vitest';
import {
	addFilterNode,
	compileFilter,
	countFilters,
	evaluateFilter,
	filterDepth,
	findFilterNode,
	hasActiveFilter,
	isFilterGroup,
	newFilterGroup,
	pruneFilterGroup,
	updateFilterNode
} from './filter.js';
import { opsFor } from './ops.js';
import { LIMITS } from './types.js';
import type { CellValue, Filter, FilterGroup, FilterOp } from './types.js';
import { FILE, PROPS, TODAY, U, local, makeRow, rng, schemaOf } from './test-kit.js';
import type { Rng } from './test-kit.js';

const schema = schemaOf();
const ctx = { today: TODAY };
let nid = 0;
const f = (prop: string, op: FilterOp, value?: Filter['value'], value2?: Filter['value2']): Filter => ({ id: `f${++nid}`, prop, op, value, value2 });
const and = (...items: (Filter | FilterGroup)[]): FilterGroup => ({ id: `g${++nid}`, op: 'and', items });
const or = (...items: (Filter | FilterGroup)[]): FilterGroup => ({ id: `g${++nid}`, op: 'or', items });
/** does a row with these props match the filter? */
const hit = (filter: Filter | FilterGroup, props: Record<string, CellValue>, created = local(2026, 1, 15), edited = created): boolean => {
	const root = isFilterGroup(filter) ? filter : and(filter);
	return evaluateFilter(root, makeRow(props, created, edited), schema, ctx);
};

describe('text filters (title / text / url)', () => {
	it('is / is_not / contains / not_contains / starts_with / ends_with are case-insensitive and Unicode-folded', () => {
		const p = { text: 'Caf\u00e9 Menu' };
		expect(hit(f('text', 'is', 'caf\u00c9 menu'), p)).toBe(true);
		expect(hit(f('text', 'is', 'cafe menu'), p)).toBe(false); // accents are NOT folded away
		expect(hit(f('text', 'is', 'caf\u00e9'), p)).toBe(false);
		expect(hit(f('text', 'is_not', 'caf\u00e9 menu'), p)).toBe(false);
		expect(hit(f('text', 'is_not', 'other'), p)).toBe(true);
		expect(hit(f('text', 'contains', '\u00c9 MEN'), p)).toBe(true);
		expect(hit(f('text', 'contains', 'E MEN'), p)).toBe(false);
		expect(hit(f('text', 'contains', 'xyz'), p)).toBe(false);
		expect(hit(f('text', 'not_contains', 'menu'), p)).toBe(false);
		expect(hit(f('text', 'not_contains', 'xyz'), p)).toBe(true);
		expect(hit(f('text', 'starts_with', 'CAF'), p)).toBe(true);
		expect(hit(f('text', 'starts_with', 'menu'), p)).toBe(false);
		expect(hit(f('text', 'ends_with', 'MENU'), p)).toBe(true);
		expect(hit(f('text', 'ends_with', 'caf'), p)).toBe(false);
		// NFKC: fullwidth letters and ligatures match their plain forms; composed and decomposed accents are the same
		expect(hit(f('text', 'contains', 'abc'), { text: '\uff21\uff22\uff23 x' })).toBe(true);
		expect(hit(f('text', 'contains', 'fi'), { text: 'o\ufb03ce \ufb01le' })).toBe(true);
		expect(hit(f('text', 'is', 'caf\u00e9'), { text: 'cafe\u0301' })).toBe(true);
	});

	it('empty cells: is / contains need a value to match; is_not / not_contains match them', () => {
		for (const cell of [{}, { text: null }, { text: '' }] as Record<string, CellValue>[]) {
			expect(hit(f('text', 'is', 'x'), cell)).toBe(false);
			expect(hit(f('text', 'contains', 'x'), cell)).toBe(false);
			expect(hit(f('text', 'starts_with', 'x'), cell)).toBe(false);
			expect(hit(f('text', 'ends_with', 'x'), cell)).toBe(false);
			expect(hit(f('text', 'is_not', 'x'), cell)).toBe(true);
			expect(hit(f('text', 'not_contains', 'x'), cell)).toBe(true);
			expect(hit(f('text', 'empty'), cell)).toBe(true);
			expect(hit(f('text', 'not_empty'), cell)).toBe(false);
		}
		expect(hit(f('text', 'empty'), { text: ' ' })).toBe(false); // spaces are content
		expect(hit(f('text', 'not_empty'), { text: '0' })).toBe(true);
	});

	it('works on title and url, and ignores values of the wrong shape', () => {
		expect(hit(f('title', 'contains', 'plan'), { title: 'Year PLAN' })).toBe(true);
		expect(hit(f('url', 'starts_with', 'https://'), { url: 'https://a.example' })).toBe(true);
		expect(hit(f('url', 'not_empty'), { url: 'x' })).toBe(true);
		expect(hit(f('text', 'contains', 'x'), { text: 5 as unknown as string })).toBe(false);
		expect(hit(f('text', 'empty'), { text: 5 as unknown as string })).toBe(true);
	});
});

describe('number filters', () => {
	it('compares numbers; empty cells match only neq / empty', () => {
		const n = (op: FilterOp, v: number, cell: number | null) => hit(f('num', op, v), { num: cell });
		expect(n('eq', 5, 5)).toBe(true);
		expect(n('eq', 5, 4)).toBe(false);
		expect(n('eq', 0, 0)).toBe(true);
		expect(n('eq', 0, null)).toBe(false);
		expect(n('neq', 5, 4)).toBe(true);
		expect(n('neq', 5, 5)).toBe(false);
		expect(n('neq', 5, null)).toBe(true);
		expect(n('gt', 5, 6)).toBe(true);
		expect(n('gt', 5, 5)).toBe(false);
		expect(n('gt', -1, null)).toBe(false);
		expect(n('gte', 5, 5)).toBe(true);
		expect(n('gte', 5, 4.9)).toBe(false);
		expect(n('lt', 5, 4)).toBe(true);
		expect(n('lt', 5, 5)).toBe(false);
		expect(n('lt', 5, null)).toBe(false); // an empty cell is not "less than"
		expect(n('lte', 5, 5)).toBe(true);
		expect(n('lte', 5, 5.1)).toBe(false);
		expect(hit(f('num', 'empty'), { num: null })).toBe(true);
		expect(hit(f('num', 'empty'), {})).toBe(true);
		expect(hit(f('num', 'empty'), { num: 0 })).toBe(false); // zero is a value
		expect(hit(f('num', 'not_empty'), { num: 0 })).toBe(true);
		expect(hit(f('num', 'gt', '3'), { num: 4 })).toBe(true); // numeric text from an input
		expect(hit(f('num', 'gt', -2), { num: -1 })).toBe(true);
	});
});

describe('select / multi_select filters', () => {
	it('select: is_any / is_none / empty, stale cell ids count as empty', () => {
		expect(hit(f('sel', 'is_any', ['o1', 'o2']), { sel: 'o2' })).toBe(true);
		expect(hit(f('sel', 'is_any', ['o1', 'o2']), { sel: 'o3' })).toBe(false);
		expect(hit(f('sel', 'is_any', ['o1']), { sel: null })).toBe(false);
		expect(hit(f('sel', 'is_none', ['o1']), { sel: 'o2' })).toBe(true);
		expect(hit(f('sel', 'is_none', ['o1']), { sel: 'o1' })).toBe(false);
		expect(hit(f('sel', 'is_none', ['o1']), {})).toBe(true); // empty cells are "none of them"
		expect(hit(f('sel', 'empty'), { sel: null })).toBe(true);
		expect(hit(f('sel', 'empty'), { sel: 'ghost' })).toBe(true);
		expect(hit(f('sel', 'not_empty'), { sel: 'ghost' })).toBe(false);
		expect(hit(f('sel', 'not_empty'), { sel: 'o3' })).toBe(true);
		// stale ids in the FILTER match nothing, never throw
		expect(hit(f('sel', 'is_any', ['ghost']), { sel: 'o1' })).toBe(false);
		expect(hit(f('sel', 'is_any', ['ghost']), { sel: 'ghost' })).toBe(false); // the cell is stale too => empty
		expect(hit(f('sel', 'is_none', ['ghost']), { sel: 'o1' })).toBe(true);
		expect(hit(f('sel', 'is_any', ['ghost', 'o1']), { sel: 'o1' })).toBe(true);
		expect(hit(f('sel', 'is_any', 'o1'), { sel: 'o1' })).toBe(true); // a single id as text
	});

	it('multi_select: is_any / is_none / has_all / empty', () => {
		const c = (...ids: string[]) => ({ multi: ids });
		expect(hit(f('multi', 'is_any', ['o1', 'o3']), c('o2', 'o3'))).toBe(true);
		expect(hit(f('multi', 'is_any', ['o1', 'o3']), c('o2'))).toBe(false);
		expect(hit(f('multi', 'is_any', ['o1']), c())).toBe(false);
		expect(hit(f('multi', 'is_none', ['o1', 'o3']), c('o2'))).toBe(true);
		expect(hit(f('multi', 'is_none', ['o1', 'o3']), c('o2', 'o3'))).toBe(false);
		expect(hit(f('multi', 'is_none', ['o1']), c())).toBe(true);
		expect(hit(f('multi', 'is_none', ['o1']), {})).toBe(true);
		expect(hit(f('multi', 'has_all', ['o1', 'o2']), c('o2', 'o3', 'o1'))).toBe(true);
		expect(hit(f('multi', 'has_all', ['o1', 'o2']), c('o1'))).toBe(false);
		expect(hit(f('multi', 'has_all', ['o1']), c())).toBe(false);
		expect(hit(f('multi', 'has_all', ['o1', 'ghost']), c('o1'))).toBe(false); // a stale id can never be satisfied
		expect(hit(f('multi', 'empty'), c())).toBe(true);
		expect(hit(f('multi', 'empty'), c('ghost'))).toBe(true);
		expect(hit(f('multi', 'not_empty'), c('ghost', 'o1'))).toBe(true);
		expect(hit(f('multi', 'is_any', ['ghost']), c('ghost'))).toBe(false);
	});
});

describe('checkbox / checklist filters', () => {
	it('checkbox', () => {
		expect(hit(f('chk', 'checked'), { chk: true })).toBe(true);
		expect(hit(f('chk', 'checked'), { chk: null })).toBe(false);
		expect(hit(f('chk', 'checked'), {})).toBe(false);
		expect(hit(f('chk', 'unchecked'), {})).toBe(true);
		expect(hit(f('chk', 'unchecked'), { chk: null })).toBe(true);
		expect(hit(f('chk', 'unchecked'), { chk: true })).toBe(false);
	});
	it('checklist: complete needs items and all done; incomplete needs items and one open', () => {
		const item = (done: boolean) => ({ id: `i${Math.random()}`, text: 't', done });
		const none: Record<string, CellValue> = { list: null };
		const all = { list: [item(true), item(true)] };
		const some = { list: [item(true), item(false)] };
		const open = { list: [item(false)] };
		expect(hit(f('list', 'complete'), all)).toBe(true);
		expect(hit(f('list', 'complete'), some)).toBe(false);
		expect(hit(f('list', 'complete'), open)).toBe(false);
		expect(hit(f('list', 'complete'), none)).toBe(false);
		expect(hit(f('list', 'complete'), { list: [] })).toBe(false);
		expect(hit(f('list', 'incomplete'), some)).toBe(true);
		expect(hit(f('list', 'incomplete'), open)).toBe(true);
		expect(hit(f('list', 'incomplete'), all)).toBe(false);
		expect(hit(f('list', 'incomplete'), none)).toBe(false);
		expect(hit(f('list', 'empty'), none)).toBe(true);
		expect(hit(f('list', 'empty'), { list: [] })).toBe(true);
		expect(hit(f('list', 'empty'), all)).toBe(false);
		expect(hit(f('list', 'not_empty'), open)).toBe(true);
	});
});

describe('date filters', () => {
	// one cell covering days 4..6 of March 2026, checked against every filter day 1..9
	const dayN = (d: number) => `2026-03-${String(d).padStart(2, '0')}`;
	it('range semantics for every operator and every day (exhaustive)', () => {
		const range = { date: '2026-03-04/2026-03-06' };
		for (let d = 1; d <= 9; d++) {
			expect(hit(f('date', 'is', dayN(d)), range), `is ${d}`).toBe(d >= 4 && d <= 6);
			expect(hit(f('date', 'before', dayN(d)), range), `before ${d}`).toBe(6 < d);
			expect(hit(f('date', 'after', dayN(d)), range), `after ${d}`).toBe(4 > d);
			expect(hit(f('date', 'on_or_before', dayN(d)), range), `on_or_before ${d}`).toBe(4 <= d);
			expect(hit(f('date', 'on_or_after', dayN(d)), range), `on_or_after ${d}`).toBe(6 >= d);
		}
		for (let a = 1; a <= 9; a++) {
			for (let b = 1; b <= 9; b++) {
				const lo = Math.min(a, b);
				const hi = Math.max(a, b);
				expect(hit(f('date', 'between', dayN(a), dayN(b)), range), `between ${a}..${b}`).toBe(4 <= hi && 6 >= lo);
			}
		}
	});

	it('a single day is a one-day range; times are ignored', () => {
		const one = { date: '2026-03-04' };
		expect(hit(f('date', 'is', '2026-03-04'), one)).toBe(true);
		expect(hit(f('date', 'is', '2026-03-05'), one)).toBe(false);
		expect(hit(f('date', 'before', '2026-03-04'), one)).toBe(false);
		expect(hit(f('date', 'before', '2026-03-05'), one)).toBe(true);
		expect(hit(f('date', 'after', '2026-03-03'), one)).toBe(true);
		expect(hit(f('date', 'after', '2026-03-04'), one)).toBe(false);
		expect(hit(f('date', 'on_or_before', '2026-03-04'), one)).toBe(true);
		expect(hit(f('date', 'on_or_after', '2026-03-04'), one)).toBe(true);
		expect(hit(f('date', 'between', '2026-03-04', '2026-03-04'), one)).toBe(true);
		const timed = { date: '2026-03-04T23:59' };
		expect(hit(f('date', 'is', '2026-03-04'), timed)).toBe(true);
		expect(hit(f('date', 'after', '2026-03-04'), timed)).toBe(false);
		expect(hit(f('date', 'is', '2026-03-04T08:00'), timed)).toBe(true); // a filter value with a time uses its day
		const timedRange = { date: '2026-03-04T22:00/2026-03-05T02:00' };
		expect(hit(f('date', 'is', '2026-03-05'), timedRange)).toBe(true);
		expect(hit(f('date', 'before', '2026-03-05'), timedRange)).toBe(false);
	});

	it('resolves relative tokens against today (month ends and leap years)', () => {
		const d = (iso: string) => ({ date: iso });
		expect(hit(f('date', 'is', '@today'), d('2026-03-04'))).toBe(true);
		expect(hit(f('date', 'is', '@today+1'), d('2026-03-05'))).toBe(true);
		expect(hit(f('date', 'is', '@today-4'), d('2026-02-28'))).toBe(true);
		expect(hit(f('date', 'before', '@today'), d('2026-03-03'))).toBe(true);
		expect(hit(f('date', 'after', '@today+7'), d('2026-03-12'))).toBe(true);
		expect(hit(f('date', 'between', '@today-7', '@today+7'), d('2026-03-11'))).toBe(true);
		expect(hit(f('date', 'between', '@today-7', '@today+7'), d('2026-03-12'))).toBe(false);
		const leap = { today: '2024-02-28' };
		const at = (filter: Filter, props: Record<string, CellValue>) => evaluateFilter(and(filter), makeRow(props), schema, leap);
		expect(at(f('date', 'is', '@today+1'), { date: '2024-02-29' })).toBe(true);
		expect(at(f('date', 'is', '@today+2'), { date: '2024-03-01' })).toBe(true);
		expect(at(f('date', 'is', '@today+366'), { date: '2025-02-28' })).toBe(true);
	});

	it('empty / invalid cells match only empty', () => {
		for (const cell of [{}, { date: null }, { date: '' }, { date: 'garbage' }, { date: '2026-02-30' }] as Record<string, CellValue>[]) {
			for (const op of ['is', 'before', 'after', 'on_or_before', 'on_or_after'] as FilterOp[]) {
				expect(hit(f('date', op, '2026-03-04'), cell), `${op} ${JSON.stringify(cell)}`).toBe(false);
			}
			expect(hit(f('date', 'between', '2000-01-01', '2100-01-01'), cell)).toBe(false);
			expect(hit(f('date', 'empty'), cell)).toBe(true);
			expect(hit(f('date', 'not_empty'), cell)).toBe(false);
		}
		expect(hit(f('date', 'not_empty'), { date: '2026-03-04' })).toBe(true);
	});

	it('created / last-edited time come from the row timestamps (local calendar day)', () => {
		const created = local(2026, 3, 4, 23, 30);
		const edited = local(2026, 3, 5, 0, 15);
		expect(hit(f('created', 'is', '2026-03-04'), {}, created, edited)).toBe(true);
		expect(hit(f('created', 'is', '2026-03-05'), {}, created, edited)).toBe(false);
		expect(hit(f('edited', 'is', '2026-03-05'), {}, created, edited)).toBe(true);
		expect(hit(f('edited', 'on_or_after', '@today+1'), {}, created, edited)).toBe(true);
		expect(hit(f('created', 'before', '@today'), {}, created, edited)).toBe(false);
		expect(hit(f('created', 'between', '2026-03-01', '2026-03-04'), {}, created, edited)).toBe(true);
		expect(hit(f('created', 'not_empty'), {}, created, edited)).toBe(true);
		expect(hit(f('created', 'empty'), {}, created, edited)).toBe(false);
		// the stored props never matter for computed properties
		expect(hit(f('created', 'is', '2026-03-04'), { created: '2000-01-01' }, created)).toBe(true);
		expect(hit(f('created', 'is', '2026-03-04'), {}, NaN)).toBe(false);
	});
});

describe('relation / media filters', () => {
	it('has_any and emptiness', () => {
		expect(hit(f('rel', 'has_any', [U[0], U[1]]), { rel: [U[1], U[2]] })).toBe(true);
		expect(hit(f('rel', 'has_any', [U[0]]), { rel: [U[1], U[2]] })).toBe(false);
		expect(hit(f('rel', 'has_any', [U[0]]), {})).toBe(false);
		expect(hit(f('rel', 'has_any', [U[0].toUpperCase()]), { rel: [U[0]] })).toBe(true);
		expect(hit(f('rel', 'empty'), { rel: [] })).toBe(true);
		expect(hit(f('rel', 'not_empty'), { rel: [U[0]] })).toBe(true);
		expect(hit(f('media', 'empty'), {})).toBe(true);
		expect(hit(f('media', 'empty'), { media: [FILE] })).toBe(false);
		expect(hit(f('media', 'not_empty'), { media: [FILE] })).toBe(true);
	});
});

describe('groups, unfinished conditions and bad input', () => {
	const row = { text: 'alpha', num: 5, sel: 'o1' } as Record<string, CellValue>;
	it('AND / OR / nesting', () => {
		const yes = f('text', 'contains', 'alp');
		const no = f('text', 'contains', 'zzz');
		expect(hit(and(yes, yes), row)).toBe(true);
		expect(hit(and(yes, no), row)).toBe(false);
		expect(hit(or(no, yes), row)).toBe(true);
		expect(hit(or(no, no), row)).toBe(false);
		expect(hit(and(or(no, yes), f('num', 'gt', 4)), row)).toBe(true);
		expect(hit(and(or(no, no), f('num', 'gt', 4)), row)).toBe(false);
		expect(hit(or(and(yes, f('num', 'gt', 9)), and(yes, f('sel', 'is_any', ['o1']))), row)).toBe(true);
		expect(hit(or(and(yes, f('num', 'gt', 9)), and(no, f('sel', 'is_any', ['o1']))), row)).toBe(false);
		expect(hit(and(and(and(yes, yes), yes), yes), row)).toBe(true);
	});

	it('an empty group, an absent filter and unfinished conditions match every row', () => {
		expect(hit(and(), row)).toBe(true);
		expect(hit(or(), row)).toBe(true);
		expect(evaluateFilter(undefined, makeRow(row), schema, ctx)).toBe(true);
		expect(evaluateFilter(null, makeRow(row), schema, ctx)).toBe(true);
		expect(hit(f('text', 'contains', ''), row)).toBe(true);
		expect(hit(f('text', 'contains'), row)).toBe(true);
		expect(hit(f('num', 'gt'), row)).toBe(true);
		expect(hit(f('sel', 'is_any', []), row)).toBe(true);
		expect(hit(f('date', 'is', 'whenever'), row)).toBe(true);
		expect(hit(f('date', 'between', '2026-03-01'), row)).toBe(true);
		expect(hit(f('date', 'is', '@today+99999'), row)).toBe(true);
		// an unfinished condition drops out of an OR too: the finished one decides
		expect(hit(or(f('text', 'contains', ''), f('text', 'contains', 'zzz')), row)).toBe(false);
		expect(hit(or(f('text', 'contains', ''), f('text', 'contains', 'alp')), row)).toBe(true);
		expect(hit(and(f('text', 'contains', ''), f('text', 'contains', 'zzz')), row)).toBe(false);
		expect(hit(and(or(), f('text', 'contains', 'alp')), row)).toBe(true);
	});

	it('unknown properties, wrong operators and malformed nodes never throw and never filter', () => {
		expect(hit(f('ghost', 'contains', 'x'), row)).toBe(true);
		expect(hit(f('ghost', 'empty'), row)).toBe(true);
		expect(hit(f('text', 'gt' as FilterOp, 5), row)).toBe(true);
		expect(hit(f('num', 'contains', 'x'), row)).toBe(true);
		const junk = [null, undefined, 5, 'x', [], {}, { id: 'a', op: 'and' }, { id: 'a', op: 'and', items: 'no' }, { prop: 5, op: 6 }] as unknown[];
		const root = { id: 'r', op: 'and', items: [...junk, f('text', 'contains', 'alp')] } as FilterGroup;
		expect(() => evaluateFilter(root, makeRow(row), schema, ctx)).not.toThrow();
		expect(evaluateFilter(root, makeRow(row), schema, ctx)).toBe(true);
		expect(evaluateFilter(root, makeRow({ text: 'beta' }), schema, ctx)).toBe(false);
		// a row without props / a schema without properties
		expect(evaluateFilter(and(f('text', 'contains', 'x')), { props: undefined as never, created_at: 0, updated_at: 0 }, schema, ctx)).toBe(false);
		expect(evaluateFilter(and(f('text', 'contains', 'x')), makeRow(row), { properties: [] }, ctx)).toBe(true);
		expect(evaluateFilter(and(f('text', 'contains', 'x')), makeRow(row), undefined as never, ctx)).toBe(true);
		// an invalid "today" only disables relative tokens
		const badToday = { today: 'oops' };
		expect(evaluateFilter(and(f('date', 'is', '@today')), makeRow({ date: '2026-03-04' }), schema, badToday)).toBe(true);
		expect(evaluateFilter(and(f('date', 'is', '2026-03-04')), makeRow({ date: '2026-03-05' }), schema, badToday)).toBe(false);
	});

	it('survives absurdly deep trees', () => {
		let g: FilterGroup = and(f('text', 'contains', 'alp'));
		for (let i = 0; i < 5000; i++) g = and(g);
		expect(() => evaluateFilter(g, makeRow(row), schema, ctx)).not.toThrow();
	});

	it('hasActiveFilter', () => {
		expect(hasActiveFilter(undefined, schema)).toBe(false);
		expect(hasActiveFilter(and(), schema)).toBe(false);
		expect(hasActiveFilter(and(f('text', 'contains', '')), schema)).toBe(false);
		expect(hasActiveFilter(and(or(f('ghost', 'empty'))), schema)).toBe(false);
		expect(hasActiveFilter(and(or(f('text', 'empty'))), schema)).toBe(true);
	});
});

// ----------------------------------------------------------------------------------- property test vs a naive model
// A deliberately different implementation of the contract table (plain loops, Date.UTC day numbers, regexes) that the real
// engine must agree with on thousands of random (schema, row, filter tree) triples.
const MS_DAY = 86_400_000;
const dayMs = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const realDay = (d: string) => new Date(dayMs(d)).toISOString().slice(0, 10) === d;
const nfold = (s: string) => s.normalize('NFKC').toLowerCase();

function nResolve(v: unknown): number | null {
	if (typeof v !== 'string') return null;
	const t = v.trim();
	let m = /^@today(?:([+-])(\d{1,4}))?$/i.exec(t);
	if (m) {
		const n = m[2] ? (m[1] === '-' ? -1 : 1) * parseInt(m[2], 10) : 0;
		return Math.abs(n) > 3650 ? null : dayMs(TODAY) + n * MS_DAY;
	}
	m = /^(\d{4}-\d{2}-\d{2})(?:T\d{2}:\d{2})?$/.exec(t);
	return m && realDay(m[1]) ? dayMs(m[1]) : null;
}
function nCellDays(type: string, v: unknown, row: { created_at: number; updated_at: number }): [number, number] | null {
	if (type === 'created_time' || type === 'last_edited_time') {
		const d = new Date(type === 'created_time' ? row.created_at : row.updated_at);
		const x = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
		return Number.isNaN(x) ? null : [x, x];
	}
	if (typeof v !== 'string') return null;
	const m = /^(\d{4}-\d{2}-\d{2})(T\d{2}:\d{2})?(?:\/(\d{4}-\d{2}-\d{2})(T\d{2}:\d{2})?)?$/.exec(v);
	if (!m || !realDay(m[1])) return null;
	if (m[3] === undefined) return [dayMs(m[1]), dayMs(m[1])];
	if (!realDay(m[3]) || !!m[2] !== !!m[4] || m[3] + (m[4] ?? '') < m[1] + (m[2] ?? '')) return null;
	return [dayMs(m[1]), dayMs(m[3])];
}

/** true / false, or null when the condition is unfinished (ignored) */
function naiveLeaf(fl: Filter, row: { props: Record<string, CellValue>; created_at: number; updated_at: number }): boolean | null {
	const p = PROPS[fl.prop];
	if (!p || !opsFor(p.type).some((o) => o.op === fl.op)) return null;
	const op = fl.op;
	const v = row.props[p.id];
	const live = (p.options ?? []).map((o) => o.id);
	const ids = (x: unknown): string[] => [...new Set((Array.isArray(x) ? x : typeof x === 'string' ? [x] : []).filter((y) => typeof y === 'string' && y !== ''))];
	switch (p.type) {
		case 'title':
		case 'text':
		case 'url': {
			const cell = typeof v === 'string' ? v : '';
			if (op === 'empty') return cell === '';
			if (op === 'not_empty') return cell !== '';
			if (typeof fl.value !== 'string' || fl.value === '') return null;
			const a = nfold(cell);
			const q = nfold(fl.value);
			if (op === 'is') return a === q;
			if (op === 'is_not') return a !== q;
			if (op === 'contains') return a.indexOf(q) >= 0;
			if (op === 'not_contains') return a.indexOf(q) < 0;
			if (op === 'starts_with') return a.slice(0, q.length) === q;
			return a.length >= q.length && a.slice(a.length - q.length) === q;
		}
		case 'number': {
			const cell = typeof v === 'number' && isFinite(v) ? v : null;
			if (op === 'empty') return cell === null;
			if (op === 'not_empty') return cell !== null;
			const x = typeof fl.value === 'number' ? fl.value : typeof fl.value === 'string' && fl.value.trim() !== '' ? Number(fl.value) : NaN;
			if (!isFinite(x)) return null;
			if (op === 'neq') return cell === null || cell !== x;
			if (cell === null) return false;
			return op === 'eq' ? cell === x : op === 'gt' ? cell > x : op === 'gte' ? cell >= x : op === 'lt' ? cell < x : cell <= x;
		}
		case 'select': {
			const cell = typeof v === 'string' && live.includes(v) ? v : null;
			if (op === 'empty') return cell === null;
			if (op === 'not_empty') return cell !== null;
			const want = ids(fl.value);
			if (want.length === 0) return null;
			return op === 'is_any' ? cell !== null && want.includes(cell) : cell === null || !want.includes(cell);
		}
		case 'multi_select': {
			const cell = (Array.isArray(v) ? (v as string[]) : []).filter((x) => live.includes(x));
			if (op === 'empty') return cell.length === 0;
			if (op === 'not_empty') return cell.length > 0;
			const want = ids(fl.value);
			if (want.length === 0) return null;
			if (op === 'is_any') return want.some((w) => cell.includes(w));
			if (op === 'is_none') return !want.some((w) => cell.includes(w));
			return want.every((w) => cell.includes(w));
		}
		case 'checkbox':
			return op === 'checked' ? v === true : v !== true;
		case 'checklist': {
			const items = Array.isArray(v) ? (v as { done: boolean }[]) : [];
			if (op === 'empty') return items.length === 0;
			if (op === 'not_empty') return items.length > 0;
			if (op === 'complete') return items.length > 0 && items.every((i) => i.done);
			return items.length > 0 && items.some((i) => !i.done);
		}
		case 'date':
		case 'created_time':
		case 'last_edited_time': {
			const cell = nCellDays(p.type, v, row);
			if (op === 'empty') return cell === null;
			if (op === 'not_empty') return cell !== null;
			let d1 = nResolve(fl.value);
			if (d1 === null) return null;
			let d2: number | null = d1;
			if (op === 'between') {
				d2 = nResolve(fl.value2);
				if (d2 === null) return null;
				if (d2 < d1) [d1, d2] = [d2, d1];
			}
			if (cell === null) return false;
			const [s, e] = cell;
			switch (op) {
				case 'is':
					return s <= d1 && d1 <= e;
				case 'before':
					return e < d1;
				case 'after':
					return s > d1;
				case 'on_or_before':
					return e < d1 || (s <= d1 && d1 <= e);
				case 'on_or_after':
					return s > d1 || (s <= d1 && d1 <= e);
				default:
					return s <= (d2 as number) && e >= d1;
			}
		}
		case 'relation': {
			const cell = Array.isArray(v) ? (v as string[]) : [];
			if (op === 'empty') return cell.length === 0;
			if (op === 'not_empty') return cell.length > 0;
			const want = ids(fl.value).map((x) => x.toLowerCase());
			if (want.length === 0) return null;
			return cell.some((c) => want.includes(c.toLowerCase()));
		}
		default: {
			const n = Array.isArray(v) ? v.length : 0;
			return op === 'empty' ? n === 0 : n > 0;
		}
	}
}
function naiveNode(node: Filter | FilterGroup, row: Parameters<typeof naiveLeaf>[1]): boolean | null {
	if (isFilterGroup(node)) {
		const parts = node.items.map((i) => naiveNode(i, row)).filter((x): x is boolean => x !== null);
		if (parts.length === 0) return null;
		return node.op === 'or' ? parts.some(Boolean) : parts.every(Boolean);
	}
	return naiveLeaf(node, row);
}

const dateCells = [null, '', '2026-03-04', '2026-03-01/2026-03-06', '2026-03-10T09:00', '2026-02-27', '2026-03-03T10:00/2026-03-05T11:00', 'garbage', '2026-03-06/2026-03-04', '2024-02-29'];
const stamps = [local(2026, 3, 4, 0, 5), local(2026, 3, 3, 23, 59), local(2026, 1, 1), local(2026, 3, 10), local(2025, 12, 31, 23, 59)];
function randomRow(r: Rng) {
	const props: Record<string, CellValue> = {};
	const maybe = <T,>(xs: T[]): T | undefined => (r.bool(0.1) ? undefined : r.pick(xs));
	const set = (k: string, v: CellValue | undefined) => {
		if (v !== undefined) props[k] = v;
	};
	const item = (done: boolean) => ({ id: `i${r.int(1e6)}`, text: 't', done });
	set('title', maybe(['', 'Alpha task', 'beta TASK', 'Gamma', '\uff21\uff22\uff23', 'Caf\u00e9', 'cafe', 'task', null]));
	set('text', maybe(['', 'alpha', 'ALPHA beta', 'a', null, 'task x', 'Caf\u00c9']));
	set('num', maybe([null, 0, 1, 2, 2.5, -1, 10]));
	set('sel', maybe([null, 'o1', 'o2', 'o3', 'ghost']));
	set('multi', maybe([null, [], ['o1'], ['o1', 'o2'], ['o3', 'ghost'], ['ghost'], ['o4', 'o2', 'o1']]));
	set('date', maybe(dateCells));
	set('chk', maybe([null, true, true]));
	set('url', maybe([null, 'https://a.example', 'http://b.example/x', '']));
	set('list', maybe([null, [], [item(true)], [item(false)], [item(true), item(false)], [item(true), item(true)]]));
	set('rel', maybe([null, [], [U[0]], [U[0], U[1]], [U[2]]]));
	set('media', maybe([null, [], [FILE]]));
	return { props, created_at: r.pick(stamps), updated_at: r.pick(stamps) };
}
function randomLeaf(r: Rng, id: number): Filter {
	const p = PROPS[r.pick(Object.keys(PROPS).concat(r.bool(0.05) ? ['ghost'] : []))] ?? { id: 'ghost', type: 'text' as const };
	const ops = p.id === 'ghost' ? ['contains' as FilterOp] : opsFor(p.type).map((o) => o.op);
	let op = r.pick(ops);
	if (r.bool(0.03)) op = r.pick(['gt', 'contains', 'checked', 'between'] as FilterOp[]);
	const dates = ['2026-03-04', '@today', '@today+1', '@today-3', '2026-03-10', 'garbage', '', '2026-03-01', '@today+99999', undefined, '2026-03-06T10:00'];
	let value: Filter['value'];
	switch (p.type) {
		case 'number':
			value = r.pick([0, 1, 2, 2.5, '1', 'abc', undefined, 10, -1, '']);
			break;
		case 'select':
		case 'multi_select':
			value = r.pick([[], ['o1'], ['o1', 'o2'], ['ghost'], ['o3', 'ghost'], 'o2', undefined]);
			break;
		case 'relation':
			value = r.pick([[], [U[0]], [U[0], U[2]], [U[1].toUpperCase()]]);
			break;
		case 'date':
		case 'created_time':
		case 'last_edited_time':
			value = r.pick(dates);
			break;
		default:
			value = r.pick(['', 'task', 'TASK', 'a', 'abc', 'caf\u00e9', 'alpha', 'x', 'https', 'e', undefined]);
	}
	return { id: `l${id}`, prop: p.id, op, value, value2: r.pick(dates) };
}
function randomGroup(r: Rng, depth: number, counter: { n: number }): FilterGroup {
	const items: (Filter | FilterGroup)[] = [];
	const n = r.int(4);
	for (let i = 0; i < n; i++) items.push(depth < 3 && r.bool(0.25) ? randomGroup(r, depth + 1, counter) : randomLeaf(r, ++counter.n));
	return { id: `g${++counter.n}`, op: r.bool() ? 'and' : 'or', items };
}

describe('property test against a naive model', () => {
	it('agrees on 600 random filter trees x 80 random rows (incl. unfinished, stale and invalid input)', () => {
		const r = rng(2026);
		let matched = 0;
		let rejected = 0;
		for (let t = 0; t < 600; t++) {
			const tree = randomGroup(r, 1, { n: 0 });
			const compiled = compileFilter(tree, schema, ctx);
			for (let i = 0; i < 80; i++) {
				const row = randomRow(r);
				const want = naiveNode(tree, row) ?? true;
				const got = evaluateFilter(tree, row, schema, ctx);
				if (got !== want) throw new Error(`mismatch (tree ${t}, row ${i}): got ${got}, want ${want}\n${JSON.stringify(tree)}\n${JSON.stringify(row)}`);
				expect(compiled(row)).toBe(got);
				if (got) matched++;
				else rejected++;
			}
		}
		// the generator must exercise both outcomes a lot, or the test proves nothing
		expect(matched).toBeGreaterThan(5000);
		expect(rejected).toBeGreaterThan(5000);
	});
});

describe('tree editing helpers', () => {
	const a = f('text', 'contains', 'a');
	const b = f('num', 'gt', 1);
	const c = f('chk', 'checked');
	const inner = or(b, c);
	const root = and(a, inner);

	it('counts, depth, find', () => {
		expect(countFilters(root)).toBe(3);
		expect(countFilters(and())).toBe(0);
		expect(countFilters(undefined)).toBe(0);
		expect(filterDepth(root)).toBe(2);
		expect(filterDepth(and())).toBe(1);
		expect(filterDepth(undefined)).toBe(0);
		expect(findFilterNode(root, b.id)).toBe(b);
		expect(findFilterNode(root, inner.id)).toBe(inner);
		expect(findFilterNode(root, root.id)).toBe(root);
		expect(findFilterNode(root, 'nope')).toBeUndefined();
	});

	it('updates and removes immutably, sharing untouched nodes', () => {
		const renamed = updateFilterNode(root, b.id, (n) => ({ ...(n as Filter), value: 5 }));
		expect((findFilterNode(renamed, b.id) as Filter).value).toBe(5);
		expect((findFilterNode(root, b.id) as Filter).value).toBe(1); // the original is untouched
		expect(renamed.items[0]).toBe(a);
		const removed = updateFilterNode(root, c.id, () => null);
		expect(countFilters(removed)).toBe(2);
		expect(countFilters(root)).toBe(3);
		expect(updateFilterNode(root, 'nope', () => null)).toBe(root);
		expect(updateFilterNode(root, a.id, (n) => n)).toBe(root);
	});

	it('adds nodes within the limits (<= 50 conditions, depth <= 3)', () => {
		const added = addFilterNode(root, f('url', 'not_empty'));
		expect(countFilters(added)).toBe(4);
		const intoInner = addFilterNode(root, f('url', 'not_empty'), inner.id);
		expect(((findFilterNode(intoInner, inner.id) as FilterGroup).items)).toHaveLength(3);
		expect(addFilterNode(root, f('url', 'not_empty'), 'nope')).toBe(root);
		// depth: root(1) > inner(2) > deeper(3) is fine, one more is refused
		const d3 = addFilterNode(root, newFilterGroup('deep'), inner.id);
		expect(filterDepth(d3)).toBe(3);
		expect(addFilterNode(d3, newFilterGroup('deeper'), 'deep')).toBe(d3);
		// count
		let big = and();
		for (let i = 0; i < LIMITS.filters; i++) big = addFilterNode(big, f('text', 'contains', String(i)));
		expect(countFilters(big)).toBe(LIMITS.filters);
		expect(addFilterNode(big, f('text', 'contains', 'one more'))).toBe(big);
	});

	it('prunes conditions whose property is gone or whose operator no longer fits', () => {
		const tree = and(f('text', 'contains', 'x'), f('ghost', 'empty'), or(f('ghost', 'empty')), and(f('num', 'gt', 1), f('num', 'contains' as FilterOp, 'x')));
		const pruned = pruneFilterGroup(tree, schema);
		expect(countFilters(pruned)).toBe(2);
		expect(pruned.items).toHaveLength(2); // the all-ghost OR group disappeared
		expect(pruneFilterGroup(root, schema)).toBe(root); // nothing to remove: same object
		expect(pruneFilterGroup(and(f('ghost', 'empty')), schema).items).toEqual([]);
		expect(pruneFilterGroup(root, { properties: [] }).items).toEqual([]);
	});
});
