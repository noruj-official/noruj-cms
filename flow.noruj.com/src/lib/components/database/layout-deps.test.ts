import { describe, expect, it } from 'vitest';
import type { DatabaseSchema, View } from '#lib/db/types.js';
import { applyLayout, newViewFor } from './layout-deps.js';
import { idSequence } from './schema-ops.js';

const base = (): DatabaseSchema => ({
	properties: [{ id: 'title', name: 'Name', type: 'title' }],
	views: [{ id: 'v1', type: 'table', name: 'Table' }]
});
const withStatus = (): DatabaseSchema => ({
	properties: [
		{ id: 'title', name: 'Name', type: 'title' },
		{ id: 'st', name: 'Stage', type: 'select', options: [{ id: 'a', name: 'A', color: 'gray' }] },
		{ id: 'due', name: 'Due', type: 'date' }
	],
	views: [{ id: 'v1', type: 'table', name: 'Table' }]
});
const ids = () => idSequence(['p1', 'o1', 'o2', 'o3', 'p2']);

describe('applyLayout: board', () => {
	it('creates a Status select with To do / In progress / Done when there is no select property', () => {
		const s = base();
		const r = applyLayout(s, s.views[0]!, 'board', ids());
		expect(r.view.type).toBe('board');
		expect(r.created).toHaveLength(1);
		const status = r.schema.properties.find((p) => p.id === 'p1')!;
		expect(status).toMatchObject({ name: 'Status', type: 'select' });
		expect(status.options!.map((o) => o.name)).toEqual(['To do', 'In progress', 'Done']);
		expect(new Set(status.options!.map((o) => o.id)).size).toBe(3);
		expect(r.view.groupBy).toBe('p1');
	});

	it('uses the first existing select property and creates nothing', () => {
		const s = withStatus();
		const r = applyLayout(s, s.views[0]!, 'board', ids());
		expect(r.created).toEqual([]);
		expect(r.schema.properties).toEqual(s.properties);
		expect(r.view.groupBy).toBe('st');
	});

	it('keeps a valid groupBy (even a checkbox) and drops a dangling one', () => {
		const s = withStatus();
		s.properties.push({ id: 'ok', name: 'Done?', type: 'checkbox' });
		const keep = applyLayout(s, { ...s.views[0]!, groupBy: 'ok' }, 'board', ids());
		expect(keep.view.groupBy).toBe('ok');
		expect(keep.created).toEqual([]);
		const bad = applyLayout(s, { ...s.views[0]!, groupBy: 'ghost', groupOrder: ['x'] }, 'board', ids());
		expect(bad.view.groupBy).toBe('st');
		expect(bad.view.groupOrder).toBeUndefined();
	});

	it('does not reuse the name Status when it is taken by another property', () => {
		const s = base();
		s.properties.push({ id: 'x', name: 'status', type: 'text' });
		const r = applyLayout(s, s.views[0]!, 'board', ids());
		expect(r.schema.properties.map((p) => p.name)).toEqual(['Name', 'status', 'Status 2']);
	});

	it('does not reuse a property id that already exists', () => {
		const s = base();
		s.properties.push({ id: 'p1', name: 'Other', type: 'text' });
		const r = applyLayout(s, s.views[0]!, 'board', ids());
		expect(new Set(r.schema.properties.map((p) => p.id)).size).toBe(r.schema.properties.length);
	});
});

describe('applyLayout: calendar', () => {
	it('creates a Date property when there is none', () => {
		const s = base();
		const r = applyLayout(s, s.views[0]!, 'calendar', ids());
		expect(r.created.map((p) => p.type)).toEqual(['date']);
		expect(r.schema.properties.find((p) => p.id === 'p1')).toMatchObject({ name: 'Date', type: 'date' });
		expect(r.view).toMatchObject({ type: 'calendar', dateProp: 'p1' });
	});

	it('uses the first existing date property', () => {
		const s = withStatus();
		const r = applyLayout(s, s.views[0]!, 'calendar', ids());
		expect(r.created).toEqual([]);
		expect(r.view.dateProp).toBe('due');
	});

	it('replaces a dateProp that is not a date property', () => {
		const s = withStatus();
		const r = applyLayout(s, { ...s.views[0]!, dateProp: 'st' }, 'calendar', ids());
		expect(r.view.dateProp).toBe('due');
	});
});

describe('applyLayout: other layouts and purity', () => {
	it('table, list and gallery need nothing', () => {
		for (const type of ['table', 'list', 'gallery'] as const) {
			const s = base();
			const r = applyLayout(s, s.views[0]!, type, ids());
			expect(r.created).toEqual([]);
			expect(r.schema).toEqual(s);
			expect(r.view.type).toBe(type);
		}
	});

	it('keeps everything the view had (filters, sorts, hidden columns, other layouts\u2019 settings)', () => {
		const s = withStatus();
		const v: View = { id: 'v1', type: 'table', name: 'Mine', sorts: [{ prop: 'due', dir: 'desc' }], hidden: ['due'], widths: { title: 300 }, dateProp: 'due', cardSize: 'lg' };
		const r = applyLayout(s, v, 'board', ids());
		expect(r.view).toEqual({ ...v, type: 'board', groupBy: 'st' });
		const back = applyLayout(r.schema, r.view, 'table', ids());
		expect(back.view).toEqual({ ...v, type: 'table', groupBy: 'st' });
	});

	it('never changes its inputs and gives the same answer for the same ids', () => {
		const s = base();
		const v = s.views[0]!;
		const frozen = JSON.stringify([s, v]);
		const a = applyLayout(s, v, 'board', ids());
		const b = applyLayout(s, v, 'board', ids());
		expect(JSON.stringify([s, v])).toBe(frozen);
		expect(a).toEqual(b);
	});

	it('newViewFor builds a fresh view of the wanted layout', () => {
		const r = newViewFor(base(), 'nv', 'Board', 'board', ids());
		expect(r.view).toMatchObject({ id: 'nv', name: 'Board', type: 'board', groupBy: 'p1' });
	});
});
