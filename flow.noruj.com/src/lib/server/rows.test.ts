import { describe, expect, it } from 'vitest';
import type { Property } from '#lib/db/types.js';
import { MAX_ROW_BODY_CHARS, MAX_ROW_CHARS, MAX_ROW_INDEX_CHARS, clip, fold, rowIndexText, rowSearchText } from '../search-text.js';
import { checkProps, isBlankDoc, newItemId, remapIds, remapProperties, remapRowProps, withoutNulls } from './rows-pure.js';

const ROW_A = '11111111-1111-4111-8111-111111111111';
const ROW_B = '22222222-2222-4222-8222-222222222222';
const DB_OLD = '33333333-3333-4333-8333-333333333333';
const DB_NEW = '44444444-4444-4444-8444-444444444444';
/** Keys of uploads look like `<user id>/<uuid>`. */
const KEY_1 = 'user-id-one/55555555-5555-4555-8555-555555555555';
const KEY_2 = 'user-id-one/66666666-6666-4666-8666-666666666666';

const properties: Property[] = [
	{ id: 'title', name: 'Name', type: 'title' },
	{ id: 'note', name: 'Note', type: 'text' },
	{ id: 'site', name: 'Site', type: 'url' },
	{ id: 'qty', name: 'Quantity', type: 'number' },
	{
		id: 'status',
		name: 'Status',
		type: 'select',
		options: [
			{ id: 'todo', name: 'To do', color: 'gray' },
			{ id: 'done', name: 'Finished', color: 'green' }
		]
	},
	{
		id: 'tags',
		name: 'Tags',
		type: 'multi_select',
		options: [
			{ id: 'a', name: 'Alpha', color: 'blue' },
			{ id: 'b', name: 'Beta', color: 'red' }
		]
	},
	{ id: 'due', name: 'Due', type: 'date' },
	{ id: 'ok', name: 'Ok', type: 'checkbox' },
	{ id: 'todos', name: 'Todos', type: 'checklist' },
	{ id: 'rel', name: 'Related', type: 'relation', config: { databaseId: DB_OLD } },
	{ id: 'pics', name: 'Pictures', type: 'media' },
	{ id: 'made', name: 'Made', type: 'created_time' },
	{ id: 'edited', name: 'Edited', type: 'last_edited_time' }
];

function good(input: Record<string, unknown>) {
	const check = checkProps(properties, input);
	if (!check.ok) throw new Error(`expected ok, got: ${check.message}`);
	return check.value;
}
function bad(input: Record<string, unknown>): string {
	const check = checkProps(properties, input);
	if (check.ok) throw new Error(`expected a refusal, got: ${JSON.stringify(check.value.props)}`);
	return check.message;
}

describe('checkProps: values per type', () => {
	it('accepts a valid value of every writable type and canonicalises it', () => {
		const v = good({
			title: 'Hello',
			note: 'text',
			site: 'https://example.test',
			qty: 12.5,
			status: 'done',
			tags: ['a', 'b', 'a'],
			due: '2026-03-04',
			ok: true,
			todos: [{ text: 'one' }, { id: 'abc12345', text: 'two', done: true }],
			rel: [ROW_A.toUpperCase(), ROW_A, ROW_B],
			pics: [`file:${KEY_1}`, `file:${KEY_1}`]
		});
		expect(v.props.title).toBe('Hello');
		expect(v.props.qty).toBe(12.5);
		expect(v.props.tags).toEqual(['a', 'b']);
		expect(v.props.due).toBe('2026-03-04');
		expect(v.props.ok).toBe(true);
		const todos = v.props.todos as { id: string; text: string; done: boolean }[];
		expect(todos).toHaveLength(2);
		expect(todos[0]).toMatchObject({ text: 'one', done: false });
		expect(todos[0]!.id).toMatch(/^[a-z0-9_-]+$/i); // an id was made
		expect(todos[1]).toEqual({ id: 'abc12345', text: 'two', done: true });
		expect(v.props.rel).toEqual([ROW_A, ROW_B]); // lower-cased and de-duplicated
		expect(v.props.pics).toEqual([`file:${KEY_1}`]);
	});

	it('collects the relation ids and media keys that the server must still verify', () => {
		const v = good({ rel: [ROW_A, ROW_B], pics: [`file:${KEY_1}`, `file:${KEY_2}`], note: 'x' });
		expect(v.relations).toHaveLength(1);
		expect(v.relations[0]!.property.id).toBe('rel');
		expect(v.relations[0]!.property.config?.databaseId).toBe(DB_OLD);
		expect(v.relations[0]!.ids).toEqual([ROW_A, ROW_B]);
		expect(v.media).toHaveLength(1);
		expect(v.media[0]!.keys).toEqual([KEY_1, KEY_2]);
	});

	it('null clears a cell of any type, including the title', () => {
		const v = good({ title: null, note: null, qty: null, status: null, tags: null, rel: null, pics: null, todos: null });
		for (const value of Object.values(v.props)) expect(value).toBeNull();
		expect(v.relations).toEqual([]);
		expect(v.media).toEqual([]);
	});

	it('empty values collapse to null', () => {
		const v = good({ note: '', status: '', tags: [], ok: false, todos: [], rel: [], pics: [], due: '' });
		for (const key of ['status', 'tags', 'ok', 'todos', 'rel', 'pics', 'due']) expect(v.props[key]).toBeNull();
	});

	it('refuses unknown properties and names them', () => {
		expect(bad({ nope: 1 })).toBe('unknown property: nope');
	});

	it('refuses computed properties', () => {
		expect(bad({ made: '2026-01-01' })).toMatch(/"Made".*computed/);
		expect(bad({ edited: null })).toMatch(/"Edited".*computed/); // even null: the cell does not exist
	});

	it('names the property in every refusal', () => {
		expect(bad({ qty: 'seven' })).toMatch(/^"Quantity" /);
		expect(bad({ qty: Number.POSITIVE_INFINITY })).toMatch(/^"Quantity" /);
		expect(bad({ qty: Number.NaN })).toMatch(/^"Quantity" /);
		expect(bad({ status: 'missing' })).toMatch(/^"Status" .*unknown option/);
		expect(bad({ status: 5 })).toMatch(/^"Status" /);
		expect(bad({ tags: ['a', 'zzz'] })).toMatch(/^"Tags" .*unknown option/);
		expect(bad({ tags: 'a' })).toMatch(/^"Tags" /);
		expect(bad({ due: 'tomorrow' })).toMatch(/^"Due" /);
		expect(bad({ due: '2026-02-30' })).toMatch(/^"Due" /);
		expect(bad({ due: '2026-05-05/2026-05-01' })).toMatch(/^"Due" /); // start after end
		expect(bad({ ok: 'yes' })).toMatch(/^"Ok" /);
		expect(bad({ todos: 'x' })).toMatch(/^"Todos" /);
		expect(bad({ todos: [{ done: true }] })).toMatch(/^"Todos" /);
		expect(bad({ todos: [{ text: 'a', id: 'bad id!' }] })).toMatch(/^"Todos" /);
		expect(bad({ rel: ['not-a-uuid'] })).toMatch(/^"Related" /);
		expect(bad({ rel: [5] })).toMatch(/^"Related" /);
		expect(bad({ pics: ['https://x.test/a.png'] })).toMatch(/^"Pictures" /);
		expect(bad({ pics: ['file:'] })).toMatch(/^"Pictures" /);
		expect(bad({ title: 5 })).toMatch(/^"Name" /);
		expect(bad({ note: ['a'] })).toMatch(/^"Note" /);
	});

	it('enforces the length limits', () => {
		expect(bad({ note: 'x'.repeat(10_001) })).toMatch(/^"Note" /);
		expect(bad({ site: 'x'.repeat(2_001) })).toMatch(/^"Site" /);
		expect(bad({ todos: [{ text: 'x'.repeat(201) }] })).toMatch(/^"Todos" /);
		expect(bad({ rel: Array.from({ length: 101 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`) })).toMatch(/^"Related" /);
		expect(bad({ pics: Array.from({ length: 21 }, (_, i) => `file:user-id-one/${String(i).padStart(8, '0')}-0000-4000-8000-000000000000`) })).toMatch(/^"Pictures" /);
		expect(good({ note: 'x'.repeat(10_000) }).props.note).toHaveLength(10_000);
	});

	it('refuses the whole write when one value is bad (nothing half-checked is returned)', () => {
		const check = checkProps(properties, { note: 'fine', qty: 'bad' });
		expect(check.ok).toBe(false);
	});

	it('the id made for a checklist item is short and url-safe', () => {
		expect(newItemId()).toMatch(/^[0-9a-f]{8}$/);
		expect(newItemId()).not.toBe(newItemId());
	});
});

describe('withoutNulls', () => {
	it('drops cleared cells and keeps everything else, including false-like values that survived', () => {
		expect(withoutNulls({ a: null, b: 'x', c: 0, d: ['k'], e: true })).toEqual({ b: 'x', c: 0, d: ['k'], e: true });
		expect(withoutNulls({})).toEqual({});
	});
});

describe('isBlankDoc', () => {
	it('treats a missing document, an empty document and empty paragraphs as blank', () => {
		expect(isBlankDoc(null)).toBe(true);
		expect(isBlankDoc(undefined)).toBe(true);
		expect(isBlankDoc('text')).toBe(true);
		expect(isBlankDoc({ type: 'doc' })).toBe(true);
		expect(isBlankDoc({ type: 'doc', content: [] })).toBe(true);
		expect(isBlankDoc({ type: 'doc', content: [{ type: 'paragraph' }] })).toBe(true);
		expect(isBlankDoc({ type: 'doc', content: [{ type: 'paragraph' }, { type: 'paragraph', content: [] }] })).toBe(true);
	});

	it('is not blank as soon as something is in it', () => {
		expect(isBlankDoc({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hi' }] }] })).toBe(false);
		expect(isBlankDoc({ type: 'doc', content: [{ type: 'heading', attrs: { level: 1 } }] })).toBe(false);
		expect(isBlankDoc({ type: 'doc', content: [{ type: 'horizontalRule' }] })).toBe(false);
		expect(isBlankDoc({ type: 'doc', content: 'weird' })).toBe(false);
		expect(isBlankDoc({ type: 'doc', content: [null] })).toBe(false);
	});
});

describe('copying a database: id remapping', () => {
	const map = new Map([[ROW_A, 'new-a']]);

	it('remapIds replaces mapped ids and keeps the others', () => {
		expect(remapIds([ROW_A, ROW_B], map)).toEqual(['new-a', ROW_B]);
		expect(remapIds([], map)).toEqual([]);
	});

	it('remapProperties points a relation at the copy of its target', () => {
		const out = remapProperties(properties, new Map([[DB_OLD, DB_NEW]]));
		expect(out.changed).toBe(true);
		expect(out.properties.find((p) => p.id === 'rel')?.config?.databaseId).toBe(DB_NEW);
		expect(out.properties.find((p) => p.id === 'note')).toBe(properties.find((p) => p.id === 'note')); // untouched ones are the same objects
		expect(properties.find((p) => p.id === 'rel')?.config?.databaseId).toBe(DB_OLD); // the input is not mutated
	});

	it('remapProperties leaves a relation to a database that was not copied alone', () => {
		const out = remapProperties(properties, new Map([['other', DB_NEW]]));
		expect(out.changed).toBe(false);
		expect(out.properties.find((p) => p.id === 'rel')?.config?.databaseId).toBe(DB_OLD);
	});

	it('remapRowProps returns only the relation cells whose ids changed', () => {
		const dbMap = new Map([[DB_OLD, DB_NEW]]);
		expect(remapRowProps(properties, { rel: [ROW_A, ROW_B], note: 'x' }, dbMap, map)).toEqual({ rel: ['new-a', ROW_B] });
		expect(remapRowProps(properties, { rel: [ROW_B] }, dbMap, map)).toBeNull(); // nothing to change
		expect(remapRowProps(properties, { note: 'x' }, dbMap, map)).toBeNull(); // no relation value
		expect(remapRowProps(properties, { rel: 'weird' }, dbMap, map)).toBeNull(); // wrong shape is left to the schema checks
		expect(remapRowProps(properties, { rel: [ROW_A] }, new Map(), map)).toBeNull(); // the target database was not copied
	});
});

describe('row search text', () => {
	it('indexes the NAMES of chosen options, never their ids', () => {
		const text = rowSearchText(properties, { title: 'Task', status: 'done', tags: ['a', 'b'] });
		expect(text).toContain('Finished');
		expect(text).toContain('Alpha');
		expect(text).toContain('Beta');
		expect(text).not.toMatch(/\bdone\b/); // the id of the option
		expect(text).not.toMatch(/\bto do\b/i); // the name of an option that is not chosen
	});

	it('indexes title, text, url, date, number, checklist text and the body', () => {
		const text = rowSearchText(
			properties,
			{ title: 'T', note: 'N', site: 'https://s.test', due: '2026-03-04', qty: 42, todos: [{ id: 'x', text: 'buy milk', done: false }] },
			'the body text'
		);
		for (const part of ['T', 'N', 'https://s.test', '2026-03-04', '42', 'buy milk', 'the body text']) expect(text).toContain(part);
	});

	it('skips values that no longer fit their property instead of throwing', () => {
		const odd = { title: 5, note: ['x'], qty: 'seven', status: { a: 1 }, tags: 'a', todos: [null, 5, { text: 7 }, { text: 'ok' }], due: 12 } as Record<string, unknown>;
		expect(() => rowSearchText(properties, odd)).not.toThrow();
		expect(rowSearchText(properties, odd)).toBe('ok');
	});

	it('skips stale option ids (the option was deleted)', () => {
		expect(rowSearchText(properties, { status: 'gone', tags: ['gone', 'a'] })).toBe('Alpha');
	});

	it('does not index computed, relation, media or checkbox values', () => {
		expect(rowSearchText(properties, { rel: [ROW_A], pics: [`file:${KEY_1}`], ok: true, made: '2026-01-01' })).toBe('');
	});

	it('squashes whitespace', () => {
		expect(rowSearchText(properties, { title: ' a \n\n b ', note: 'c' }, '  d \t e ')).toBe('a b c d e');
	});

	it('bounds the property part and the body part separately', () => {
		const text = rowSearchText(properties, { title: 'a'.repeat(30_000) }, 'b'.repeat(30_000));
		const [head, tail] = text.split(' ');
		expect(head).toHaveLength(MAX_ROW_CHARS);
		expect(tail).toHaveLength(MAX_ROW_BODY_CHARS);
	});

	it('works with a body only and with properties only', () => {
		expect(rowSearchText(properties, {}, 'only body')).toBe('only body');
		expect(rowSearchText(properties, { title: 'only title' })).toBe('only title');
		expect(rowSearchText(properties, {})).toBe('');
	});

	it('rowIndexText is folded and never longer than the hard cap', () => {
		expect(rowIndexText(properties, { title: 'HELLO', status: 'done' }, 'Écoute')).toBe(fold('HELLO Finished Écoute'));
		// "İ" lower-cases to two code units, so folding can lengthen a text: the cap must hold afterwards
		const long = rowIndexText(properties, { title: 'İ'.repeat(25_000) }, 'İ'.repeat(25_000));
		expect(long.length).toBeLessThanOrEqual(MAX_ROW_INDEX_CHARS);
	});

	it('finds a folded needle in the index text', () => {
		const text = rowIndexText(properties, { title: 'Café' }, '');
		expect(text.includes(fold('CAFÉ'))).toBe(true);
		expect(text.includes(fold('Cafe\u0301'))).toBe(true); // the decomposed spelling matches too
	});
});

describe('clip', () => {
	it('never leaves half of a surrogate pair at the end', () => {
		const s = 'ab😀cd'; // the emoji is two code units at index 2 and 3
		expect(clip(s, 3)).toBe('ab');
		expect(clip(s, 4)).toBe('ab😀');
		expect(clip(s, 100)).toBe(s);
	});
});
