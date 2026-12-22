import { getSchema } from '@tiptap/core';
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { TableKit } from '@tiptap/extension-table';
import StarterKit from '@tiptap/starter-kit';
import { describe, expect, it } from 'vitest';
import { Callout } from '../editor/callout.js';
import { PROPERTY_TYPES } from '../schemas.js';
import type { DocNode } from './blocks.js';
import { BUILTIN_TEMPLATES, builtinById } from './builtin.js';
import { databasePayloadSchema, docPayloadSchema, MAX_TEMPLATE_BYTES, parsePayload, resolveRelativeDates } from './payload.js';
import { BUILTIN_PREFIX, isDatabasePayload, type DatabasePayload, type DocPayload } from './types.js';

// The editor's real schema (the same extensions Editor.svelte uses, minus the ones that only add behaviour). A template
// that does not fit it would be silently repaired when opened, so every document is checked node by node.
const schema = getSchema([StarterKit, TaskList, TaskItem.configure({ nested: true }), TableKit, Details, DetailsSummary, DetailsContent, Callout]);

const payloadOf = (t: (typeof BUILTIN_TEMPLATES)[number]): DocPayload | DatabasePayload =>
	t.kind === 'doc' ? { title: t.title, icon: t.icon, content: t.content } : { title: t.title, icon: t.icon, schema: t.schema, rows: t.rows };

function walk(node: DocNode, visit: (n: DocNode) => void) {
	visit(node);
	for (const c of node.content ?? []) walk(c, visit);
}

describe('built-in templates', () => {
	it('there are 10 to 15, with unique ids and names, a one-line description and an icon', () => {
		expect(BUILTIN_TEMPLATES.length).toBeGreaterThanOrEqual(10);
		expect(BUILTIN_TEMPLATES.length).toBeLessThanOrEqual(15);
		expect(new Set(BUILTIN_TEMPLATES.map((t) => t.id)).size).toBe(BUILTIN_TEMPLATES.length);
		expect(new Set(BUILTIN_TEMPLATES.map((t) => t.name)).size).toBe(BUILTIN_TEMPLATES.length);
		for (const t of BUILTIN_TEMPLATES) {
			expect(t.id.startsWith(BUILTIN_PREFIX), t.id).toBe(true);
			expect(t.description.length, t.id).toBeGreaterThan(10);
			expect(t.description.length, t.id).toBeLessThanOrEqual(120);
			expect(t.description.includes('\n'), t.id).toBe(false);
			expect(t.icon, t.id).toBeTruthy();
			expect(builtinById(t.id)).toBe(t);
		}
		expect(builtinById('builtin-nope')).toBeUndefined();
	});

	it('includes the required templates', () => {
		const names = BUILTIN_TEMPLATES.map((t) => t.name);
		for (const n of ['Meeting notes', 'Weekly plan', 'Daily journal', 'Project brief', 'Decision log', 'Reading list', 'Task tracker', 'Habit tracker', 'Travel plan', 'Personal CRM', 'Study notes', 'Getting started', 'Lab Build Log', 'Architecture Spec (ADR)', 'Project / Issue Board']) {
			expect(names).toContain(n);
		}
		const kinds = Object.fromEntries(BUILTIN_TEMPLATES.map((t) => [t.name, t.kind]));
		for (const n of ['Reading list', 'Task tracker', 'Habit tracker', 'Personal CRM', 'Project / Issue Board']) expect(kinds[n], n).toBe('database');
		for (const n of ['Meeting notes', 'Weekly plan', 'Daily journal', 'Project brief', 'Decision log', 'Travel plan', 'Study notes', 'Getting started', 'Lab Build Log', 'Architecture Spec (ADR)']) expect(kinds[n], n).toBe('doc');
	});

	it('every payload passes the same validation as a saved user template, and is small', () => {
		for (const t of BUILTIN_TEMPLATES) {
			const payload = payloadOf(t);
			const parsed = (isDatabasePayload(payload) ? databasePayloadSchema : docPayloadSchema).safeParse(payload);
			expect(parsed.success, `${t.id}: ${parsed.success ? '' : JSON.stringify(parsed.error.issues)}`).toBe(true);
			expect(JSON.stringify(payload).length, t.id).toBeLessThan(MAX_TEMPLATE_BYTES / 10);
			expect(parsePayload(t.kind, JSON.stringify(payload)), t.id).not.toBeNull();
		}
	});

	it('every document is valid in the real editor schema (nothing would be repaired on open)', () => {
		for (const t of BUILTIN_TEMPLATES) {
			if (t.kind !== 'doc') continue;
			const node = schema.nodeFromJSON(t.content);
			expect(() => node.check(), t.id).not.toThrow();
			expect(node.toJSON(), `${t.id} round-trips through the editor schema unchanged in shape`).toMatchObject({ type: 'doc' });
			expect(node.childCount, t.id).toBeGreaterThan(3);
		}
	});

	it('the schema check really rejects a broken document (control)', () => {
		const broken = { type: 'doc', content: [{ type: 'details', attrs: { open: false }, content: [{ type: 'detailsContent', content: [{ type: 'paragraph' }] }] }] };
		expect(() => schema.nodeFromJSON(broken).check()).toThrow();
		const badTable = { type: 'doc', content: [{ type: 'table', content: [{ type: 'paragraph' }] }] };
		expect(() => schema.nodeFromJSON(badTable).check()).toThrow();
	});

	it('documents use headings, checklists, callouts, toggles, tables, code and dividers between them', () => {
		const seen = new Set<string>();
		const levels = new Set<number>();
		for (const t of BUILTIN_TEMPLATES) {
			if (t.kind !== 'doc') continue;
			walk(t.content as unknown as DocNode, (n) => {
				seen.add(n.type);
				if (n.type === 'heading') levels.add(Number(n.attrs?.level));
			});
		}
		for (const type of ['heading', 'taskList', 'taskItem', 'callout', 'details', 'detailsSummary', 'detailsContent', 'table', 'tableHeader', 'tableCell', 'codeBlock', 'horizontalRule', 'bulletList', 'orderedList', 'blockquote']) {
			expect(seen.has(type), type).toBe(true);
		}
		expect([...levels].every((l) => l >= 1 && l <= 3)).toBe(true);
	});

	it('no document contains links, images, scripts or markup', () => {
		for (const t of BUILTIN_TEMPLATES) {
			const json = JSON.stringify(t);
			expect(json, t.id).not.toMatch(/javascript:|<script|<img|onerror|"image"|"href"/i);
			expect(json, t.id).not.toMatch(/appflowy/i);
		}
	});

	it('databases: types, option ids, groupings and row values are consistent', () => {
		const dbs = BUILTIN_TEMPLATES.filter((t) => t.kind === 'database');
		expect(dbs.length).toBeGreaterThanOrEqual(4);
		for (const t of dbs) {
			if (t.kind !== 'database') continue;
			const props = new Map(t.schema.properties.map((p) => [p.id, p]));
			expect(t.rows.length, t.id).toBeGreaterThanOrEqual(3);
			expect(t.schema.properties.filter((p) => p.type === 'title').length).toBe(1);
			for (const p of t.schema.properties) {
				expect(PROPERTY_TYPES).toContain(p.type);
				if (p.type === 'select') {
					expect(p.options?.length, `${t.id}.${p.id}`).toBeGreaterThanOrEqual(2);
					expect(new Set(p.options!.map((o) => o.id)).size).toBe(p.options!.length);
				}
			}
			for (const v of t.schema.views) if (v.type === 'board') expect(props.get(v.groupBy ?? '')?.type, `${t.id} board groups by a select`).toBe('select');
			for (const r of t.rows) {
				expect(typeof r.props.title, t.id).toBe('string');
				for (const [k, v] of Object.entries(r.props)) {
					const p = props.get(k);
					expect(p, `${t.id}: unknown property ${k}`).toBeDefined();
					if (p!.type === 'select') expect(p!.options!.map((o) => o.id), `${t.id}.${k}`).toContain(v);
					if (p!.type === 'checkbox') expect(typeof v).toBe('boolean');
					if (p!.type === 'number') expect(typeof v).toBe('number');
					if (p!.type === 'date') expect(String(v), `${t.id}.${k}`).toMatch(/^(\+\d{1,3}d|\d{4}-\d{2}-\d{2})$/);
					if (p!.type === 'url') expect(String(v)).toMatch(/^https:\/\//);
				}
			}
		}
	});

	it('the task tracker is board-friendly: To do / In progress / Done, a due date and a priority', () => {
		const t = builtinById('builtin-task-tracker')!;
		expect(t.kind).toBe('database');
		if (t.kind !== 'database') return;
		const status = t.schema.properties.find((p) => p.name === 'Status')!;
		expect(status.type).toBe('select');
		expect(status.options!.map((o) => o.name)).toEqual(['To do', 'In progress', 'Done']);
		expect(t.schema.properties.find((p) => p.name === 'Due')?.type).toBe('date');
		expect(t.schema.properties.find((p) => p.name === 'Priority')?.type).toBe('select');
		expect(t.schema.views.some((v) => v.type === 'board' && v.groupBy === status.id)).toBe(true);
		for (const o of status.options!) expect(t.rows.some((r) => r.props.status === o.id), `a sample row is ${o.name}`).toBe(true);
	});

	it('the habit tracker has checkbox columns', () => {
		const t = builtinById('builtin-habit-tracker')!;
		if (t.kind !== 'database') throw new Error('a database');
		expect(t.schema.properties.filter((p) => p.type === 'checkbox').length).toBeGreaterThanOrEqual(3);
	});
});

describe('relative dates', () => {
	const today = new Date('2026-03-10T12:00:00Z');
	const base = (rows: DatabasePayload['rows']): DatabasePayload => ({
		title: 't',
		icon: null,
		schema: {
			properties: [
				{ id: 'title', name: 'Name', type: 'title' },
				{ id: 'due', name: 'Due', type: 'date' },
				{ id: 'text', name: 'Text', type: 'text' }
			],
			views: [{ id: 'table', type: 'table', name: 'Table' }]
		},
		rows
	});

	it('+Nd becomes today plus N days in date properties only', () => {
		const rows = resolveRelativeDates(base([{ props: { title: 'a', due: '+0d' } }, { props: { title: 'b', due: '+3d', text: '+3d' } }, { props: { title: 'c', due: '2027-01-02' } }, { props: { title: 'd' } }]), today);
		expect(rows.map((r) => r.props)).toEqual([{ title: 'a', due: '2026-03-10' }, { title: 'b', due: '2026-03-13', text: '+3d' }, { title: 'c', due: '2027-01-02' }, { title: 'd' }]);
	});

	it('does not change the template it reads', () => {
		const payload = base([{ props: { title: 'a', due: '+1d' } }]);
		resolveRelativeDates(payload, today);
		expect(payload.rows[0]!.props.due).toBe('+1d');
	});

	it('every date token of a built-in template resolves to a real date', () => {
		for (const t of BUILTIN_TEMPLATES) {
			if (t.kind !== 'database') continue;
			for (const r of resolveRelativeDates(t, today)) for (const [k, v] of Object.entries(r.props)) if (t.schema.properties.find((p) => p.id === k)?.type === 'date') expect(String(v)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
		}
	});
});

describe('payload validation', () => {
	it('a damaged or foreign payload is rejected, not trusted', () => {
		expect(parsePayload('doc', 'not json')).toBeNull();
		expect(parsePayload('doc', '{"title":"x","icon":null}')).toBeNull();
		expect(parsePayload('doc', '{"title":"x","icon":null,"content":{"type":"doc"},"extra":1}')).toBeNull();
		expect(parsePayload('database', '{"title":"x","icon":null,"content":{"type":"doc"}}')).toBeNull();
		const ok = { title: 'x', icon: null, content: { type: 'doc', content: [] } };
		expect(parsePayload('doc', JSON.stringify(ok))).toEqual(ok);
	});

	it('database rows may only use properties of the schema', () => {
		const schema = { properties: [{ id: 'title', name: 'Name', type: 'title' }], views: [{ id: 'table', type: 'table', name: 'Table' }] };
		expect(parsePayload('database', JSON.stringify({ title: 'x', icon: null, schema, rows: [{ props: { title: 'a' } }] }))).not.toBeNull();
		expect(parsePayload('database', JSON.stringify({ title: 'x', icon: null, schema, rows: [{ props: { nope: 'a' } }] }))).toBeNull();
	});

	it('at most 500 rows', () => {
		const schema = { properties: [{ id: 'title', name: 'Name', type: 'title' }], views: [{ id: 'table', type: 'table', name: 'Table' }] };
		const rows = (n: number) => Array.from({ length: n }, () => ({ props: { title: 'a' } }));
		expect(parsePayload('database', JSON.stringify({ title: 'x', icon: null, schema, rows: rows(500) }))).not.toBeNull();
		expect(parsePayload('database', JSON.stringify({ title: 'x', icon: null, schema, rows: rows(501) }))).toBeNull();
	});
});
