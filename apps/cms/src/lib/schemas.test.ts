import { describe, expect, it } from 'vitest';
import type { DatabaseSchema as ContractSchema, FilterGroup, View } from './db/types.js';
import {
	bulkRowsSchema,
	CALC_OPS_BY_TYPE,
	createRowSchema,
	databaseSchemaSchema,
	defaultDatabaseSchema,
	FILTER_OPS_BY_TYPE,
	isFilterDate,
	pruneDanglingReferences,
	rowPropsSchema,
	schemaIssues,
	updatePageSchema,
	updateRowSchema
} from './schemas.js';

const DB_ID = '11111111-2222-4333-8444-555555555555';

/** A schema that uses every property type and most view settings, and is valid. */
function full(): ContractSchema {
	return {
		properties: [
			{ id: 'title', name: 'Name', type: 'title' },
			{ id: 'notes', name: 'Notes', type: 'text' },
			{ id: 'cost', name: 'Cost', type: 'number', config: { format: 'currency', currency: 'EUR', decimals: 2 } },
			{
				id: 'status',
				name: 'Status',
				type: 'select',
				options: [
					{ id: 'todo', name: 'To do', color: 'gray' },
					{ id: 'done', name: 'Done', color: 'green' }
				]
			},
			{
				id: 'tags',
				name: 'Tags',
				type: 'multi_select',
				options: [
					{ id: 'a', name: 'A', color: 'red' },
					{ id: 'b', name: 'B', color: 'blue' }
				]
			},
			{ id: 'due', name: 'Due', type: 'date', config: { dateFormat: 'iso', time: true, hour12: false } },
			{ id: 'ok', name: 'Done?', type: 'checkbox' },
			{ id: 'link', name: 'Link', type: 'url' },
			{ id: 'todos', name: 'Todos', type: 'checklist' },
			{ id: 'made', name: 'Created', type: 'created_time', config: { dateFormat: 'us' } },
			{ id: 'edited', name: 'Edited', type: 'last_edited_time' },
			{ id: 'rel', name: 'Related', type: 'relation', config: { databaseId: DB_ID } },
			{ id: 'pics', name: 'Pictures', type: 'media' }
		],
		views: [
			{
				id: 'table',
				type: 'table',
				name: 'Table',
				filter: {
					id: 'f0',
					op: 'and',
					items: [
						{ id: 'f1', prop: 'title', op: 'contains', value: 'x' },
						{ id: 'f2', prop: 'status', op: 'is_any', value: ['todo'] },
						{ id: 'f3', prop: 'cost', op: 'gte', value: 5 },
						{ id: 'f4', prop: 'due', op: 'between', value: '@today-7', value2: '@today' },
						{ id: 'f5', prop: 'ok', op: 'checked' },
						{ id: 'g1', op: 'or', items: [{ id: 'f6', prop: 'tags', op: 'has_all', value: ['a', 'b'] }, { id: 'f7', prop: 'notes', op: 'empty' }] }
					]
				},
				sorts: [
					{ prop: 'due', dir: 'desc' },
					{ prop: 'title', dir: 'asc' }
				],
				hidden: ['notes'],
				order: ['title', 'status', 'due'],
				widths: { title: 300, status: 120 },
				wrap: ['notes'],
				freeze: true,
				calc: { cost: 'sum', ok: 'percent_checked', due: 'earliest', title: 'count' }
			},
			{ id: 'board', type: 'board', name: 'Board', groupBy: 'status', groupOrder: ['done', 'todo', 'none'], groupHidden: ['gone'], hideEmptyGroups: true, cardProps: ['due', 'tags'], cover: 'pics', cardSize: 'md' },
			{ id: 'cal', type: 'calendar', name: 'Calendar', dateProp: 'due', firstDay: 1, showWeekends: false },
			{ id: 'gal', type: 'gallery', name: 'Gallery', cover: 'page' },
			{ id: 'list', type: 'list', name: 'List', groupBy: 'due', dateGroup: 'week' }
		]
	};
}

const parse = (s: unknown) => databaseSchemaSchema.safeParse(s);
const issues = (s: unknown): string => {
	const r = parse(s);
	return r.success ? '' : r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(' | ');
};
const edit = (fn: (s: ContractSchema) => void): ContractSchema => {
	const s = structuredClone(full());
	fn(s);
	return s;
};
const view = (s: ContractSchema, id = 'table'): View => s.views.find((v) => v.id === id)!;

describe('schema v2: what is accepted', () => {
	it('accepts the default schema, a v1 schema and a schema that uses every type and view setting', () => {
		expect(parse(defaultDatabaseSchema()).success).toBe(true);
		// the shape the first client wrote: no config, no view settings
		const v1 = {
			properties: [
				{ id: 'title', name: 'Name', type: 'title' },
				{ id: 'tags', name: 'Tags', type: 'multi_select', options: [{ id: 'x', name: 'X' }] }
			],
			views: [
				{ id: 'table', type: 'table', name: 'Table' },
				{ id: 'board', type: 'board', name: 'Board', groupBy: 'tags' }
			]
		};
		const r = parse(v1);
		expect(r.success).toBe(true);
		if (r.success) expect(r.data.properties[1]!.options![0]!.color).toBe('gray'); // the colour default still applies
		expect(issues(full())).toBe('');
	});

	it('trims names and keeps the parsed data identical for a valid schema', () => {
		const r = parse(edit((s) => (s.properties[1]!.name = '  Notes  ')));
		expect(r.success && r.data.properties[1]!.name).toBe('Notes');
		const same = parse(full());
		expect(same.success && same.data).toEqual(full());
	});

	it('is what PATCH /api/pages/:id { schema } validates with', () => {
		expect(updatePageSchema.safeParse({ schema: full() }).success).toBe(true);
		expect(updatePageSchema.safeParse({ schema: { properties: [], views: [] } }).success).toBe(false);
	});
});

describe('schema v2: properties', () => {
	it('needs exactly one title', () => {
		expect(issues(edit((s) => s.properties.shift()))).toContain('exactly one title');
		expect(issues(edit((s) => s.properties.push({ id: 't2', name: 'Another', type: 'title' })))).toContain('exactly one title');
	});

	it('rejects duplicate ids and duplicate names (names ignore case)', () => {
		expect(issues(edit((s) => s.properties.push({ id: 'notes', name: 'Other', type: 'text' })))).toContain('duplicate property id');
		expect(issues(edit((s) => s.properties.push({ id: 'n2', name: 'NOTES', type: 'text' })))).toContain('already exists');
		expect(issues(edit((s) => s.properties.push({ id: 'n3', name: 'notes ', type: 'text' })))).toContain('already exists'); // trimmed
	});

	it('refuses blank names, bad ids, unknown keys and too many properties', () => {
		expect(parse(edit((s) => (s.properties[1]!.name = '   '))).success).toBe(false);
		expect(parse(edit((s) => (s.properties[1]!.id = 'a b'))).success).toBe(false);
		expect(parse(edit((s) => Object.assign(s.properties[1]!, { extra: 1 }))).success).toBe(false);
		const many = edit((s) => {
			for (let i = 0; i < 50; i++) s.properties.push({ id: `p${i}`, name: `P${i}`, type: 'text' });
		});
		expect(parse(many).success).toBe(false);
	});

	it('checks options: only select types have them, ids and names are unique, at most 50', () => {
		expect(issues(edit((s) => (s.properties[1]!.options = [{ id: 'a', name: 'A', color: 'gray' }])))).toContain('only select and multi_select');
		expect(issues(edit((s) => s.properties[3]!.options!.push({ id: 'todo', name: 'Other', color: 'red' })))).toContain('duplicate option id');
		expect(issues(edit((s) => s.properties[3]!.options!.push({ id: 'new', name: 'Done', color: 'red' })))).toContain('duplicate option name');
		expect(parse(edit((s) => (s.properties[3]!.options![0]!.name = ''))).success).toBe(false);
		expect(parse(edit((s) => (s.properties[3]!.options = Array.from({ length: 51 }, (_, i) => ({ id: `o${i}`, name: `O${i}`, color: 'gray' as const }))))).success).toBe(false);
		expect(parse(edit((s) => (s.properties[3]!.options![0]!.color = 'teal' as never))).success).toBe(false);
	});

	it('refuses config keys that do not fit the type', () => {
		expect(issues(edit((s) => (s.properties[1]!.config = { decimals: 2 })))).toContain('does not apply to text');
		expect(issues(edit((s) => (s.properties[2]!.config = { dateFormat: 'iso' })))).toContain('does not apply to number');
		expect(issues(edit((s) => (s.properties[5]!.config = { format: 'percent' })))).toContain('does not apply to date');
		expect(issues(edit((s) => (s.properties[3]!.config = { databaseId: DB_ID })))).toContain('does not apply to select');
		expect(issues(edit((s) => (s.properties[2]!.config = { format: 'plain', currency: 'EUR' })))).toContain('currency only applies');
		expect(parse(edit((s) => (s.properties[2]!.config = { decimals: 9 }))).success).toBe(false);
		expect(parse(edit((s) => (s.properties[2]!.config = { format: 'currency', currency: 'eur' }))).success).toBe(false);
		expect(parse(edit((s) => Object.assign((s.properties[2]!.config ??= {}), { rounding: 'up' }))).success).toBe(false);
		// an empty config is fine on any type
		expect(parse(edit((s) => (s.properties[1]!.config = {}))).success).toBe(true);
	});

	it('requires a relation to name its target database', () => {
		expect(issues(edit((s) => delete s.properties[11]!.config))).toContain('config.databaseId');
		expect(parse(edit((s) => (s.properties[11]!.config = { databaseId: 'not-a-uuid' }))).success).toBe(false);
	});
});

describe('schema v2: views', () => {
	it('needs at least one view, at most 20, with unique ids', () => {
		expect(parse(edit((s) => (s.views = []))).success).toBe(false);
		expect(issues(edit((s) => s.views.push({ id: 'table', type: 'list', name: 'Again' })))).toContain('duplicate view id');
		expect(parse(edit((s) => (s.views = Array.from({ length: 21 }, (_, i) => ({ id: `v${i}`, type: 'table' as const, name: `V${i}` }))))).success).toBe(false);
		expect(parse(edit((s) => (s.views = Array.from({ length: 20 }, (_, i) => ({ id: `v${i}`, type: 'table' as const, name: `V${i}` }))))).success).toBe(true);
	});

	it('checks the property references of groupBy, dateProp and cover', () => {
		expect(issues(edit((s) => (view(s, 'board').groupBy = 'nope')))).toContain('unknown property "nope"');
		expect(issues(edit((s) => (view(s, 'board').groupBy = 'notes')))).toContain('text property');
		const regroup = (groupBy: string, groupOrder?: string[]) =>
			parse(edit((s) => Object.assign(view(s, 'board'), { groupBy, groupOrder }))).success;
		expect(regroup('ok', ['true', 'false', 'none'])).toBe(true); // checkbox
		expect(regroup('ok', ['done'])).toBe(false); // an option id is not a checkbox group
		expect(regroup('tags', ['b', 'a'])).toBe(true); // multi_select
		expect(regroup('due', ['2026-12', 'whatever'])).toBe(true); // date buckets depend on the data
		expect(issues(edit((s) => (view(s, 'cal').dateProp = 'notes')))).toContain('text property');
		expect(issues(edit((s) => (view(s, 'cal').dateProp = 'made')))).toContain('created_time');
		expect(issues(edit((s) => (view(s, 'board').cover = 'notes')))).toContain('text property');
		expect(issues(edit((s) => (view(s, 'board').cover = 'nope')))).toContain('unknown property');
		expect(parse(edit((s) => (view(s, 'gal').cover = 'page'))).success).toBe(true);
		expect(parse(edit((s) => (view(s, 'cal').firstDay = 2 as never))).success).toBe(false);
	});

	it('checks hidden / order / wrap / cardProps / widths, and never lets the title be hidden', () => {
		expect(issues(edit((s) => (view(s).hidden = ['title'])))).toContain('title property cannot be hidden');
		expect(issues(edit((s) => (view(s).hidden = ['ghost'])))).toContain('unknown property "ghost"');
		expect(issues(edit((s) => (view(s).order = ['title', 'ghost'])))).toContain('unknown property "ghost"');
		expect(issues(edit((s) => (view(s).order = ['title', 'status', 'status'])))).toContain('listed twice');
		expect(issues(edit((s) => (view(s).wrap = ['ghost'])))).toContain('unknown property');
		expect(issues(edit((s) => (view(s, 'board').cardProps = ['ghost'])))).toContain('unknown property');
		expect(issues(edit((s) => (view(s).widths = { ghost: 100 })))).toContain('unknown property');
		expect(parse(edit((s) => (view(s).widths = { status: 59 }))).success).toBe(false);
		expect(parse(edit((s) => (view(s).widths = { status: 801 }))).success).toBe(false);
		expect(parse(edit((s) => (view(s).widths = { status: 60, title: 800 }))).success).toBe(true);
	});

	it('checks calculations against the property type', () => {
		expect(issues(edit((s) => (view(s).calc = { notes: 'sum' })))).toContain('not a calculation for text');
		expect(issues(edit((s) => (view(s).calc = { cost: 'checked' })))).toContain('not a calculation for number');
		expect(issues(edit((s) => (view(s).calc = { ghost: 'count' })))).toContain('unknown property');
		expect(parse(edit((s) => (view(s).calc = { cost: 'median' as never, title: 'nope' as never }))).success).toBe(false);
		for (const [type, ops] of Object.entries(CALC_OPS_BY_TYPE)) expect(ops, type).toContain('count');
		expect(CALC_OPS_BY_TYPE.number).toContain('sum');
		expect(CALC_OPS_BY_TYPE.checkbox).toContain('percent_checked');
		expect(CALC_OPS_BY_TYPE.created_time).toContain('latest');
	});

	it('checks sorts: known property, once each, at most 5', () => {
		expect(issues(edit((s) => (view(s).sorts = [{ prop: 'ghost', dir: 'asc' }])))).toContain('unknown property');
		expect(issues(edit((s) => (view(s).sorts = [{ prop: 'due', dir: 'asc' }, { prop: 'due', dir: 'desc' }])))).toContain('twice');
		expect(parse(edit((s) => (view(s).sorts = ['title', 'notes', 'cost', 'status', 'tags', 'due'].map((p) => ({ prop: p, dir: 'asc' as const }))))).success).toBe(false);
		expect(parse(edit((s) => (view(s).sorts = ['title', 'notes', 'cost', 'status', 'tags'].map((p) => ({ prop: p, dir: 'asc' as const }))))).success).toBe(true);
	});

	it('checks groupOrder against the options of the grouped property', () => {
		expect(issues(edit((s) => (view(s, 'board').groupOrder = ['done', 'ghost'])))).toContain('"ghost" is not a group');
		expect(parse(edit((s) => (view(s, 'board').groupOrder = ['none', 'todo', 'done']))).success).toBe(true);
		// a stale hidden group is only a hint and is tolerated
		expect(parse(edit((s) => (view(s, 'board').groupHidden = ['removed-option']))).success).toBe(true);
		expect(parse(edit((s) => Object.assign(view(s), { unknownSetting: 1 }))).success).toBe(false);
	});
});

describe('schema v2: filters', () => {
	const withFilter = (filter: FilterGroup) => edit((s) => (view(s).filter = filter));
	const one = (f: Record<string, unknown>) => withFilter({ id: 'r', op: 'and', items: [{ id: 'c', ...f } as never] });

	it('accepts every operator of the table for its type, and no other', () => {
		const prop = { title: 'title', text: 'notes', url: 'link', number: 'cost', select: 'status', multi_select: 'tags', checkbox: 'ok', checklist: 'todos', date: 'due', created_time: 'made', last_edited_time: 'edited', relation: 'rel', media: 'pics' } as const;
		const valueFor = (type: string, op: string) => {
			if (['empty', 'not_empty', 'checked', 'unchecked', 'complete', 'incomplete'].includes(op)) return {};
			if (['title', 'text', 'url'].includes(type)) return { value: 'x' };
			if (type === 'number') return { value: 1 };
			if (type === 'select') return { value: ['todo'] };
			if (type === 'multi_select') return { value: ['a'] };
			if (type === 'relation') return { value: [DB_ID] };
			return op === 'between' ? { value: '2026-01-01', value2: '2026-02-01' } : { value: '2026-01-01' };
		};
		for (const [type, ops] of Object.entries(FILTER_OPS_BY_TYPE)) {
			for (const op of ops) expect(issues(one({ prop: prop[type as keyof typeof prop], op, ...valueFor(type, op) })), `${type} ${op}`).toBe('');
		}
		expect(issues(one({ prop: 'notes', op: 'gt', value: 1 }))).toContain('not a filter for text');
		expect(issues(one({ prop: 'cost', op: 'contains', value: '1' }))).toContain('not a filter for number');
		expect(issues(one({ prop: 'status', op: 'has_all', value: ['todo'] }))).toContain('not a filter for select');
		expect(issues(one({ prop: 'ok', op: 'empty' }))).toContain('not a filter for checkbox');
		expect(issues(one({ prop: 'pics', op: 'is_any', value: ['x'] }))).toContain('not a filter for media');
		expect(parse(one({ prop: 'notes', op: 'bogus' })).success).toBe(false);
	});

	it('checks the property, the value shape and the option ids', () => {
		expect(issues(one({ prop: 'ghost', op: 'empty' }))).toContain('unknown property "ghost"');
		expect(issues(one({ prop: 'notes', op: 'contains', value: 5 }))).toContain('must be text');
		expect(issues(one({ prop: 'cost', op: 'eq', value: 'five' }))).toContain('must be a number');
		expect(issues(one({ prop: 'status', op: 'is_any', value: ['nope'] }))).toContain('is not an option of "Status"');
		expect(issues(one({ prop: 'status', op: 'is_any', value: 'todo' }))).toContain('list of option ids');
		expect(issues(one({ prop: 'due', op: 'is', value: '2026-02-30' }))).toContain('must be a date');
		expect(issues(one({ prop: 'due', op: 'is', value: '@today+99999' }))).toContain('must be a date');
		expect(issues(one({ prop: 'rel', op: 'has_any', value: ['x'] }))).toContain('list of row ids');
		expect(issues(one({ prop: 'ok', op: 'checked', value: 'x' }))).toContain('takes no value');
		expect(issues(one({ prop: 'notes', op: 'is', value: 'a', value2: 'b' }))).toContain('only "between"');
		expect(issues(one({ prop: 'due', op: 'between', value: '2026-01-01', value2: 'soon' }))).toContain('must be a date');
		// half-built conditions (no value yet) are fine: the UI creates them before the value is typed
		expect(issues(one({ prop: 'notes', op: 'contains' }))).toBe('');
		expect(issues(one({ prop: 'status', op: 'is_any' }))).toBe('');
	});

	it('accepts the relative date tokens', () => {
		for (const ok of ['@today', '@today+1', '@today-3650', '2026-12-31']) expect(isFilterDate(ok), ok).toBe(true);
		for (const bad of ['@today+3651', '@today+', '@Today', '2026-13-01', '2026-02-30', 5, null, '']) expect(isFilterDate(bad), String(bad)).toBe(false);
	});

	it('allows groups three levels deep and refuses a fourth, with a clear message', () => {
		const leaf = (i: number) => ({ id: `l${i}`, prop: 'title', op: 'empty' as const });
		const level3: FilterGroup = { id: 'g3', op: 'and', items: [leaf(3)] };
		const level2: FilterGroup = { id: 'g2', op: 'or', items: [leaf(2), level3] };
		const level1: FilterGroup = { id: 'g1', op: 'and', items: [leaf(1), level2] };
		expect(issues(withFilter(level1))).toBe('');
		const tooDeep: FilterGroup = { id: 'g0', op: 'and', items: [{ ...level1, id: 'gx' }] };
		expect(issues(withFilter(tooDeep))).toContain('nested at most 3 levels deep');
	});

	it('refuses an absurdly nested filter without recursing into it', () => {
		let node: unknown = { id: 'leaf', prop: 'title', op: 'empty' };
		for (let i = 0; i < 20_000; i++) node = { id: `g${i % 9}`, op: 'and', items: [node] };
		const started = Date.now();
		const r = parse(edit((s) => (view(s).filter = node as FilterGroup)));
		expect(r.success).toBe(false);
		expect(Date.now() - started).toBeLessThan(2000);
	});

	it('allows 50 conditions and refuses 51; condition and group ids are unique per view', () => {
		const conds = (n: number): FilterGroup['items'] => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, prop: 'title', op: 'empty' as const }));
		expect(issues(withFilter({ id: 'r', op: 'and', items: conds(50) }))).toBe('');
		expect(parse(withFilter({ id: 'r', op: 'and', items: conds(51) })).success).toBe(false);
		// 50 in total, spread over groups
		const groups: FilterGroup = { id: 'r', op: 'and', items: [{ id: 'ga', op: 'or', items: conds(30) }, { id: 'gb', op: 'or', items: conds(21).map((c) => ({ ...c, id: `d${c.id}` })) }] };
		expect(issues(withFilter(groups))).toContain('at most 50 filter conditions');
		expect(issues(withFilter({ id: 'r', op: 'and', items: [{ id: 'c', prop: 'title', op: 'empty' }, { id: 'c', prop: 'notes', op: 'empty' }] }))).toContain('duplicate filter id');
	});
});

describe('schemaIssues (the pure checker)', () => {
	it('reports several problems at once, with paths', () => {
		const s = edit((x) => {
			view(x).hidden = ['ghost'];
			view(x).sorts = [{ prop: 'nope', dir: 'asc' }];
		});
		const found = schemaIssues(s);
		expect(found.map((i) => i.path.join('.'))).toEqual(['views.0.hidden.0', 'views.0.sorts.0.prop']);
	});
});

describe('pruneDanglingReferences', () => {
	it('turns a schema with dangling references into one the server accepts', () => {
		const s = edit((x) => {
			x.properties = x.properties.filter((p) => !['status', 'cost', 'pics'].includes(p.id));
		});
		expect(parse(s).success).toBe(false); // the board still groups by "status", a calc and a filter still use removed properties
		const pruned = pruneDanglingReferences(s);
		expect(issues(pruned)).toBe('');
		expect(view(pruned, 'board').groupBy).toBeUndefined();
		expect(view(pruned, 'board').groupOrder).toBeUndefined();
		expect(view(pruned).calc).toEqual({ ok: 'percent_checked', due: 'earliest', title: 'count' });
		expect(view(pruned).widths).toEqual({ title: 300 });
		expect(view(pruned).filter!.items.some((i) => 'prop' in i && i.prop === 'status')).toBe(false);
		expect(view(pruned, 'board').cover).toBeUndefined();
		expect(s.views[0]!.calc!.cost).toBe('sum'); // the input is not modified
	});

	it('drops removed options from filters and group order, keeps the rest, and removes emptied groups', () => {
		const s = edit((x) => {
			x.properties[3]!.options = [{ id: 'todo', name: 'To do', color: 'gray' }]; // "done" removed
		});
		expect(parse(s).success).toBe(false);
		const pruned = pruneDanglingReferences(s);
		expect(issues(pruned)).toBe('');
		expect(view(pruned, 'board').groupOrder).toEqual(['todo', 'none']);
		const statusFilter = view(pruned).filter!.items.find((i) => 'prop' in i && i.prop === 'status');
		expect(statusFilter && 'value' in statusFilter ? statusFilter.value : null).toEqual(['todo']);
	});

	it('removes a calculation or filter that no longer fits a retyped property', () => {
		const s = edit((x) => (x.properties[2] = { id: 'cost', name: 'Cost', type: 'text' })); // number -> text
		expect(parse(s).success).toBe(false);
		const pruned = pruneDanglingReferences(s);
		expect(issues(pruned)).toBe('');
		expect(view(pruned).calc!.cost).toBeUndefined();
	});

	it('is the identity on a valid schema', () => {
		expect(pruneDanglingReferences(full())).toEqual(full());
	});
});

describe('row schemas', () => {
	const uuid = '0f8fad5b-d9cb-469f-a165-70867728950e';

	it('create: every field optional, ids are lowercase uuids, at most one of before_id / after_id', () => {
		expect(createRowSchema.safeParse({}).success).toBe(true);
		expect(createRowSchema.safeParse({ id: uuid, props: { a: 'x' }, content: { type: 'doc' }, icon: '🚀', cover: 'ocean', before_id: uuid }).success).toBe(true);
		expect(createRowSchema.safeParse({ id: uuid.toUpperCase() }).success).toBe(false);
		expect(createRowSchema.safeParse({ before_id: uuid, after_id: uuid }).success).toBe(false);
		expect(createRowSchema.safeParse({ cover: 'not-a-cover' }).success).toBe(false);
		expect(createRowSchema.safeParse({ cover: 'file:../../x' }).success).toBe(false);
		expect(createRowSchema.safeParse({ icon: 'x'.repeat(40) }).success).toBe(false);
		expect(createRowSchema.safeParse({ props: {}, surprise: 1 }).success).toBe(false); // strict
		expect(createRowSchema.safeParse({ content: 'text' }).success).toBe(false);
	});

	it('update: the five fields, strict', () => {
		expect(updateRowSchema.safeParse({ props: { a: null }, content: null, position: 1.5, icon: null, cover: null }).success).toBe(true);
		expect(updateRowSchema.safeParse({}).success).toBe(true);
		expect(updateRowSchema.safeParse({ position: Infinity }).success).toBe(false);
		expect(updateRowSchema.safeParse({ title: 'x' }).success).toBe(false);
	});

	it('cell values: scalars, string lists and checklist items; never a plain object (json_patch would deep-merge it)', () => {
		const ok = [null, 'x', 3, true, ['a', 'b'], [{ id: 'i1', text: 'milk', done: false }], []];
		for (const v of ok) expect(rowPropsSchema.safeParse({ p: v }).success, JSON.stringify(v)).toBe(true);
		for (const v of [{ a: 1 }, [{ id: 'i', text: 1, done: false }], [1, 2], 'x'.repeat(10_001), Number.NaN, ['x'.repeat(201)]]) {
			expect(rowPropsSchema.safeParse({ p: v }).success, JSON.stringify(v)).toBe(false);
		}
		expect(rowPropsSchema.safeParse({ 'bad key!': 'x' }).success).toBe(false);
		expect(rowPropsSchema.safeParse(Object.fromEntries(Array.from({ length: 51 }, (_, i) => [`p${i}`, 'x']))).success).toBe(false);
	});

	it('bulk: at most 200 rows in all', () => {
		expect(bulkRowsSchema.safeParse({}).success).toBe(true);
		expect(bulkRowsSchema.safeParse({ delete: [uuid], update: [{ id: uuid, props: { a: 'x' } }] }).success).toBe(true);
		const ids = (n: number) => Array.from({ length: n }, (_, i) => `${i.toString(16).padStart(8, '0')}-0000-4000-8000-000000000000`);
		expect(bulkRowsSchema.safeParse({ delete: ids(200) }).success).toBe(true);
		expect(bulkRowsSchema.safeParse({ delete: ids(201) }).success).toBe(false);
		expect(bulkRowsSchema.safeParse({ delete: ids(100), update: ids(101).map((id) => ({ id, props: {} })) }).success).toBe(false);
		expect(bulkRowsSchema.safeParse({ update: [{ id: uuid }] }).success).toBe(false);
	});
});
