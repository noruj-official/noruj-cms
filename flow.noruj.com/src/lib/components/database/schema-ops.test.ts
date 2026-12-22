import { describe, expect, it } from 'vitest';
import type { DatabaseSchema, FilterGroup, View } from '#lib/db/types.js';
import { copyView, filterIds, idSequence, movedOrder, nextOption, orderedProperties, pruneFilter, repairSchema, uniqueName, validateSchema, visiblePropertiesOf } from './schema-ops.js';

const schema = (): DatabaseSchema => ({
	properties: [
		{ id: 'title', name: 'Name', type: 'title' },
		{ id: 'st', name: 'Status', type: 'select', options: [{ id: 'a', name: 'To do', color: 'gray' }] },
		{ id: 'due', name: 'Due', type: 'date' },
		{ id: 'n', name: 'Estimate', type: 'number' }
	],
	views: [{ id: 'v1', type: 'table', name: 'Table' }]
});

describe('validateSchema (audit defect 3: never send what the server refuses)', () => {
	it('accepts a normal schema', () => expect(validateSchema(schema())).toBeNull());

	it('refuses an empty option name, a duplicate option name, and a 51st option', () => {
		const s = schema();
		s.properties[1]!.options!.push({ id: 'b', name: '  ', color: 'red' });
		expect(validateSchema(s)).toMatch(/needs a name/);
		s.properties[1]!.options![1]!.name = 'to DO';
		expect(validateSchema(s)).toMatch(/already has an option/);
		const big = schema();
		big.properties[1]!.options = Array.from({ length: 51 }, (_, i) => ({ id: `o${i}`, name: `Option ${i}`, color: 'gray' as const }));
		expect(validateSchema(big)).toMatch(/at most 50 options/);
	});

	it('refuses property problems: empty, duplicate (any case) and too many', () => {
		const s = schema();
		s.properties[2]!.name = '';
		expect(validateSchema(s)).toMatch(/needs a name/);
		s.properties[2]!.name = 'STATUS';
		expect(validateSchema(s)).toMatch(/already a property called/);
		const many = schema();
		for (let i = 0; i < 50; i++) many.properties.push({ id: `x${i}`, name: `Extra ${i}`, type: 'text' });
		expect(validateSchema(many)).toMatch(/at most 50 properties/);
	});

	it('refuses a missing or second title and a bad id', () => {
		const none = schema();
		none.properties.shift();
		expect(validateSchema(none)).toMatch(/exactly one title/);
		const bad = schema();
		bad.properties[2]!.id = 'has space';
		expect(validateSchema(bad)).toMatch(/invalid id/);
	});

	it('refuses view problems: 21 views, empty or repeated names/ids', () => {
		const s = schema();
		s.views = Array.from({ length: 21 }, (_, i) => ({ id: `v${i}`, type: 'table' as const, name: `V${i}` }));
		expect(validateSchema(s)).toMatch(/at most 20 views/);
		s.views = [{ id: 'v1', type: 'table', name: ' ' }];
		expect(validateSchema(s)).toMatch(/needs a name/);
		s.views = [
			{ id: 'v1', type: 'table', name: 'A' },
			{ id: 'v1', type: 'board', name: 'B' }
		];
		expect(validateSchema(s)).toMatch(/same id/);
		s.views = [];
		expect(validateSchema(s)).toMatch(/at least one view/);
	});

	it('refuses options on a type that has none', () => {
		const s = schema();
		s.properties[2]!.options = [{ id: 'x', name: 'X', color: 'gray' }];
		expect(validateSchema(s)).toMatch(/cannot have options/);
	});
});

describe('repairSchema', () => {
	const group: FilterGroup = {
		id: 'g',
		op: 'and',
		items: [
			{ id: 'f1', prop: 'n', op: 'gt', value: 1 },
			{ id: 'g2', op: 'or', items: [{ id: 'f2', prop: 'due', op: 'empty' }, { id: 'f3', prop: 'ghost', op: 'empty' }] }
		]
	};

	it('removes references to properties that do not exist', () => {
		const s = schema();
		s.views[0] = { id: 'v1', type: 'board', name: 'B', groupBy: 'ghost', hidden: ['title', 'ghost', 'due'], order: ['ghost', 'n'], widths: { ghost: 100, n: 90 }, calc: { ghost: 'count' }, sorts: [{ prop: 'ghost', dir: 'asc' }, { prop: 'n', dir: 'desc' }], cardProps: ['ghost', 'n'], dateProp: 'ghost', filter: group };
		repairSchema(s);
		expect(s.views[0]).toEqual({
			id: 'v1',
			type: 'board',
			name: 'B',
			hidden: ['due'],
			order: ['n'],
			widths: { n: 90 },
			sorts: [{ prop: 'n', dir: 'desc' }],
			cardProps: ['n'],
			filter: { id: 'g', op: 'and', items: [group.items[0], { id: 'g2', op: 'or', items: [group.items[1] && { id: 'f2', prop: 'due', op: 'empty' }] }] }
		});
		expect(validateSchema(s)).toBeNull();
	});

	it('drops repeated sorts and never hides the title', () => {
		const s = schema();
		s.views[0] = { id: 'v1', type: 'table', name: 'T', hidden: ['title'], sorts: [{ prop: 'n', dir: 'asc' }, { prop: 'n', dir: 'desc' }] };
		repairSchema(s);
		expect(s.views[0]!.hidden).toBeUndefined();
		expect(s.views[0]!.sorts).toEqual([{ prop: 'n', dir: 'asc' }]);
	});

	it('leaves a clean schema untouched', () => {
		const s = schema();
		const before = JSON.stringify(s);
		repairSchema(s);
		expect(JSON.stringify(s)).toBe(before);
	});
});

describe('pruneFilter and filterIds', () => {
	it('drops conditions and the groups they leave empty; nothing left means no filter', () => {
		const g: FilterGroup = { id: 'g', op: 'and', items: [{ id: 'f1', prop: 'a', op: 'empty' }, { id: 'g2', op: 'or', items: [{ id: 'f2', prop: 'a', op: 'not_empty' }] }] };
		expect(pruneFilter(g, new Set(['a']))).toBeUndefined();
		expect(pruneFilter(g, new Set(['zzz']))).toEqual(g);
		expect(filterIds(g)).toEqual(['g', 'f1', 'g2', 'f2']);
	});
});

describe('property order', () => {
	it('puts the title first, then the view order, then the rest in schema order', () => {
		const s = schema();
		expect(orderedProperties(s, undefined).map((p) => p.id)).toEqual(['title', 'st', 'due', 'n']);
		expect(orderedProperties(s, { order: ['n', 'ghost', 'title'] }).map((p) => p.id)).toEqual(['title', 'n', 'st', 'due']);
	});

	it('hides what the view hides, but never the title', () => {
		expect(visiblePropertiesOf(schema(), { hidden: ['due', 'title'] }).map((p) => p.id)).toEqual(['title', 'st', 'n']);
	});

	it('movedOrder moves a property in front of another, to the end, and never in front of the title', () => {
		const s = schema();
		expect(movedOrder(s, {}, 'n', 'st')).toEqual(['title', 'n', 'st', 'due']);
		expect(movedOrder(s, {}, 'st', null)).toEqual(['title', 'due', 'n', 'st']);
		expect(movedOrder(s, {}, 'n', 'title')).toEqual(['title', 'n', 'st', 'due']);
		expect(movedOrder(s, {}, 'title', 'n')).toEqual(['title', 'st', 'due', 'n']);
	});
});

describe('names, ids and copies', () => {
	it('uniqueName adds a number, ignoring case, and respects the length limit', () => {
		expect(uniqueName('Board', ['Table'])).toBe('Board');
		expect(uniqueName('Board', ['board', 'Board 2'])).toBe('Board 3');
		expect(uniqueName('x'.repeat(60), ['x'.repeat(60)]).length).toBeLessThanOrEqual(60);
		expect(uniqueName('x'.repeat(60), ['x'.repeat(60)])).toMatch(/ 2$/);
	});

	it('idSequence hands out the same ids on every call of a fresh sequence', () => {
		const a = idSequence(['1', '2']);
		const b = idSequence(['1', '2']);
		expect([a(), a()]).toEqual([b(), b()]);
		expect(a()).toMatch(/^[0-9a-f]{8}$/);
	});

	it('nextOption names and colours the next option and never repeats a name', () => {
		const o = nextOption({ options: [{ id: 'a', name: 'Option 2', color: 'gray' }] }, 'zz');
		expect(o).toEqual({ id: 'zz', name: 'Option 3', color: 'red' });
		expect(nextOption({ options: [{ id: 'a', name: 'Option 1', color: 'gray' }] }, 'q').name).toBe('Option 2');
		expect(nextOption({}, 'q')).toMatchObject({ name: 'Option 1', color: 'gray' });
	});

	it('copyView is a deep copy with a new id, name and condition ids', () => {
		const v: View = { id: 'v1', type: 'table', name: 'A', hidden: ['x'], filter: { id: 'g', op: 'and', items: [{ id: 'f', prop: 'n', op: 'empty' }] } };
		let k = 0;
		const c = copyView(v, 'v2', 'A copy', () => `n${++k}`);
		expect(c).toMatchObject({ id: 'v2', name: 'A copy', hidden: ['x'] });
		expect(filterIds(c.filter)).toEqual(['n1', 'n2']);
		c.hidden!.push('y');
		expect(v.hidden).toEqual(['x']);
		expect(filterIds(v.filter)).toEqual(['g', 'f']);
	});
});
