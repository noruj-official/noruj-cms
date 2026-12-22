import type { APIRequestContext, Browser, Page as BrowserPage } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { readZipDirectory, readZipEntry } from '../src/lib/zip';
import { expectReadable, expectTextReadable } from './contrast';
import { expect, go, reload, test } from './fixtures';
import { anonymous, BASE, ME, OTHER, PNG_1PX, signedIn, uniq } from './helpers';

// Templates (built-in gallery, the user's own), the Trash extras (Restore all, sizes), HTML / plain-text export, "Download
// everything" (ZIP) and the import additions (.txt, several files). API tests first, then the screens.
//
// Restore all, the ZIP size limits and the 50-template limit act on a WHOLE account, so those tests use the second tenant
// (OTHER), never the developer's own account; what OTHER's trash held before is put back afterwards.

let me: APIRequestContext;
let other: APIRequestContext;

test.beforeAll(async () => {
	me = await signedIn(ME);
	other = await signedIn(OTHER);
});
test.afterAll(async () => {
	await me.dispose();
	await other.dispose();
});

// ---------------------------------------------------------------------------------------------- helpers

type Page = { id: string; title: string; icon: string | null; kind: 'doc' | 'database'; parent_id: string | null; content: any; schema: any; trashed_at: number | null };
type Summary = { id: string; name: string; description: string; kind: 'doc' | 'database'; icon: string | null; builtin: boolean; created_at: number | null };
type Used = { id: string; kind: 'doc' | 'database'; title: string; url: string };
type Row = { id: string; props: Record<string, unknown>; content: unknown; position: number };

async function create(ctx: APIRequestContext, data: object): Promise<Page> {
	const r = await ctx.post('/api/pages', { data });
	expect(r.status(), await r.text()).toBe(201);
	return r.json();
}
async function patch(ctx: APIRequestContext, id: string, data: object): Promise<Page> {
	const r = await ctx.patch(`/api/pages/${id}`, { data });
	expect(r.status(), await r.text()).toBe(200);
	return r.json();
}
const get = async (ctx: APIRequestContext, id: string): Promise<Page> => {
	const r = await ctx.get(`/api/pages/${id}`);
	expect(r.status(), await r.text()).toBe(200);
	return r.json();
};
const rowsOf = async (ctx: APIRequestContext, id: string): Promise<Row[]> => {
	const r = await ctx.get(`/api/pages/${id}/rows`);
	expect(r.status(), await r.text()).toBe(200);
	return r.json();
};
async function addRow(ctx: APIRequestContext, dbId: string, props: object) {
	const r = await ctx.post(`/api/pages/${dbId}/rows`, { data: { props } });
	expect(r.status(), await r.text()).toBe(201);
	return r.json();
}
const trashAndDelete = async (ctx: APIRequestContext, id: string) => {
	await ctx.delete(`/api/pages/${id}`);
	await ctx.delete(`/api/pages/${id}?permanent=1`);
};
async function upload(ctx: APIRequestContext): Promise<{ key: string; url: string }> {
	const r = await ctx.post('/api/files', { multipart: { file: { name: 'pic.png', mimeType: 'image/png', buffer: PNG_1PX } } });
	expect(r.status(), await r.text()).toBe(201);
	return r.json();
}
const search = async (ctx: APIRequestContext, q: string): Promise<{ type: string; id: string; page_id: string; title: string }[]> => {
	const r = await ctx.get(`/api/search?q=${encodeURIComponent(q)}`);
	expect(r.status(), await r.text()).toBe(200);
	return r.json();
};
const listTemplates = async (ctx: APIRequestContext): Promise<{ builtin: Summary[]; mine: Summary[] }> => {
	const r = await ctx.get('/api/templates');
	expect(r.status(), await r.text()).toBe(200);
	return r.json();
};
const templateOf = async (ctx: APIRequestContext, id: string): Promise<Summary & { payload: any }> => {
	const r = await ctx.get(`/api/templates/${id}`);
	expect(r.status(), await r.text()).toBe(200);
	return r.json();
};
async function useTemplate(ctx: APIRequestContext, id: string, body?: object): Promise<Used> {
	const r = await ctx.post(`/api/templates/${id}/use`, body === undefined ? {} : { data: body });
	expect(r.status(), await r.text()).toBe(201);
	return r.json();
}
async function saveTemplate(ctx: APIRequestContext, data: object): Promise<Summary> {
	const r = await ctx.post('/api/templates', { data });
	expect(r.status(), await r.text()).toBe(201);
	return r.json();
}
const deleteTemplate = (ctx: APIRequestContext, id: string) => ctx.delete(`/api/templates/${id}`);

const text = (t: string, ...marks: object[]) => ({ type: 'text', text: t, ...(marks.length ? { marks } : {}) });
const para = (...c: object[]) => ({ type: 'paragraph', content: c });
const doc = (...c: object[]) => ({ type: 'doc', content: c });

/** The longest piece of text in a document: a phrase search can find it by (several words, all of which must match). */
function longestText(node: any, best = ''): string {
	if (typeof node?.text === 'string' && node.text.length > best.length) best = node.text;
	for (const c of node?.content ?? []) best = longestText(c, best);
	return best;
}
const isoDay = (offsetDays = 0) => new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);

/** Pages made by a test are removed at its end; a failing test must not leave them behind either. */
const cleanup: (() => Promise<unknown>)[] = [];
test.afterEach(async () => {
	while (cleanup.length) await cleanup.pop()!().catch(() => {});
});
const track = <T extends { id: string }>(ctx: APIRequestContext, p: T): T => {
	cleanup.push(() => trashAndDelete(ctx, p.id));
	return p;
};
const trackTemplate = (ctx: APIRequestContext, t: Summary): Summary => {
	cleanup.push(() => deleteTemplate(ctx, t.id));
	return t;
};

// ---------------------------------------------------------------------------------------------- built-in templates (API)

test.describe('built-in templates', () => {
	test('the gallery lists 10 to 12 templates with a name, description, kind and icon; it needs a session', async () => {
		const { builtin, mine } = await listTemplates(me);
		expect(builtin.length).toBeGreaterThanOrEqual(10);
		expect(builtin.length).toBeLessThanOrEqual(12);
		expect(Array.isArray(mine)).toBe(true);
		for (const t of builtin) {
			expect(t).toMatchObject({ builtin: true, created_at: null });
			expect(t.id).toMatch(/^builtin-[a-z0-9-]+$/);
			expect(t.name.length).toBeGreaterThan(2);
			expect(t.description.length).toBeGreaterThan(10);
			expect(['doc', 'database']).toContain(t.kind);
		}
		const names = builtin.map((t) => t.name);
		for (const n of ['Meeting notes', 'Weekly plan', 'Daily journal', 'Project brief', 'Decision log', 'Reading list', 'Task tracker', 'Habit tracker', 'Travel plan', 'Personal CRM', 'Study notes', 'Getting started']) expect(names).toContain(n);
		expect((await (await anonymous()).get('/api/templates')).status()).toBe(401);
		expect((await (await anonymous()).post('/api/templates/builtin-meeting-notes/use', { data: {} })).status()).toBe(401);
	});

	test('every built-in template creates the right page with the right structure and rows, searchable at once', async () => {
		test.setTimeout(120_000);
		const { builtin } = await listTemplates(me);
		const today = isoDay();
		for (const t of builtin) {
			const full = await templateOf(me, t.id);
			const used = track(me, await useTemplate(me, t.id));
			expect(used, t.id).toMatchObject({ kind: t.kind, title: full.payload.title, url: `/p/${used.id}` });
			const page = await get(me, used.id);
			expect(page, t.id).toMatchObject({ kind: t.kind, title: full.payload.title, icon: full.payload.icon, parent_id: null, trashed_at: null });

			if (t.kind === 'doc') {
				expect(page.content, t.id).toEqual(full.payload.content);
				expect(page.content.content.length, t.id).toBeGreaterThan(3);
				const phrase = longestText(page.content);
				expect(phrase.split(/\s+/).length, `${t.id}: a phrase to search for`).toBeGreaterThan(3);
				expect((await search(me, phrase)).map((h) => h.id), `${t.id} is searchable by its text`).toContain(used.id);
			} else {
				expect(page.schema, t.id).toEqual(full.payload.schema);
				const rows = await rowsOf(me, used.id);
				expect(rows.length, t.id).toBe(full.payload.rows.length);
				expect(rows.length).toBeGreaterThanOrEqual(3);
				full.payload.rows.forEach((expected: { props: Record<string, unknown> }, i: number) => {
					const props = { ...expected.props };
					for (const p of full.payload.schema.properties) {
						if (p.type === 'date' && typeof props[p.id] === 'string' && /^\+\d+d$/.test(props[p.id] as string)) props[p.id] = expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/);
					}
					expect(rows[i]!.props, `${t.id} row ${i}`).toEqual(props);
				});
				const first = String(full.payload.rows[0].props.title);
				const hits = await search(me, first);
				expect(hits.some((h) => h.type === 'row' && h.page_id === used.id), `${t.id}: its rows are searchable`).toBe(true);
			}
			expect((await search(me, page.title)).some((h) => h.id === used.id), `${t.id} is searchable by title`).toBe(true);
		}
		void today;
	});

	test('the task tracker is a board-friendly database: To do / In progress / Done, a due date, a priority, relative dates', async () => {
		const used = track(me, await useTemplate(me, 'builtin-task-tracker'));
		const page = await get(me, used.id);
		const status = page.schema.properties.find((p: any) => p.name === 'Status');
		expect(status.type).toBe('select');
		expect(status.options.map((o: any) => o.name)).toEqual(['To do', 'In progress', 'Done']);
		expect(page.schema.properties.find((p: any) => p.name === 'Due').type).toBe('date');
		expect(page.schema.properties.find((p: any) => p.name === 'Priority').type).toBe('select');
		expect(page.schema.views.some((v: any) => v.type === 'board' && v.groupBy === status.id)).toBe(true);
		const rows = await rowsOf(me, used.id);
		for (const o of status.options) expect(rows.some((r) => r.props[status.id] === o.id), `a sample row is ${o.name}`).toBe(true);
		const due = page.schema.properties.find((p: any) => p.name === 'Due').id;
		const dates = rows.map((r) => r.props[due]).filter(Boolean) as string[];
		expect(dates.length).toBeGreaterThan(3);
		for (const d of dates) {
			expect(d).toMatch(/^\d{4}-\d{2}-\d{2}$/);
			expect(d >= isoDay(-1) && d <= isoDay(8), `${d} is within a week of today`).toBe(true);
		}
		expect(dates).toContain(isoDay()); // "+0d" is today (the test runs well within the same UTC day, give or take midnight)
	});

	test('the habit tracker has checkbox columns and one row per day', async () => {
		const used = track(me, await useTemplate(me, 'builtin-habit-tracker'));
		const page = await get(me, used.id);
		expect(page.schema.properties.filter((p: any) => p.type === 'checkbox').length).toBeGreaterThanOrEqual(3);
		const rows = await rowsOf(me, used.id);
		expect(rows.map((r) => r.props.title)).toEqual(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
	});

	test('documents use the editor\u2019s real blocks: headings, checklists, a callout, a toggle, a table, code and dividers', async () => {
		const seen = new Set<string>();
		const walk = (n: any) => {
			if (n?.type) seen.add(n.type);
			for (const c of n?.content ?? []) walk(c);
		};
		for (const id of ['builtin-meeting-notes', 'builtin-weekly-plan', 'builtin-project-brief', 'builtin-study-notes', 'builtin-getting-started']) walk((await templateOf(me, id)).payload.content);
		for (const type of ['heading', 'taskList', 'taskItem', 'callout', 'details', 'detailsSummary', 'detailsContent', 'table', 'tableRow', 'tableHeader', 'tableCell', 'codeBlock', 'horizontalRule']) expect(seen.has(type), type).toBe(true);
	});

	test('using a template never changes it: edits to the new page leave the template and the next page untouched', async () => {
		const before = JSON.stringify((await templateOf(me, 'builtin-meeting-notes')).payload);
		const a = track(me, await useTemplate(me, 'builtin-meeting-notes'));
		await patch(me, a.id, { title: 'Edited', content: doc(para(text('only this'))) });
		expect(JSON.stringify((await templateOf(me, 'builtin-meeting-notes')).payload)).toBe(before);
		const b = track(me, await useTemplate(me, 'builtin-meeting-notes'));
		expect(b.id).not.toBe(a.id);
		expect((await get(me, b.id)).content).toEqual(JSON.parse(before).content);
		expect((await get(me, b.id)).title).toBe('Meeting notes');

		const tracker = await templateOf(me, 'builtin-task-tracker');
		const db = track(me, await useTemplate(me, 'builtin-task-tracker'));
		const rows = await rowsOf(me, db.id);
		for (const r of rows) await me.delete(`/api/rows/${r.id}`);
		await addRow(me, db.id, { title: 'extra' });
		await patch(me, db.id, { schema: { ...(await get(me, db.id)).schema, properties: [(await get(me, db.id)).schema.properties[0]], views: [{ id: 'table', type: 'table', name: 'Table' }] } });
		expect((await templateOf(me, 'builtin-task-tracker')).payload).toEqual(tracker.payload);
		const again = track(me, await useTemplate(me, 'builtin-task-tracker'));
		expect((await rowsOf(me, again.id)).length).toBe(tracker.payload.rows.length);
		expect((await get(me, again.id)).schema).toEqual(tracker.payload.schema);
	});

	test('a page can be created inside one of your documents, and nowhere else', async () => {
		const parent = track(me, await create(me, { kind: 'doc', title: uniq('tpl parent') }));
		const child = track(me, await useTemplate(me, 'builtin-decision-log', { parent_id: parent.id }));
		expect((await get(me, child.id)).parent_id).toBe(parent.id);
		const dbChild = track(me, await useTemplate(me, 'builtin-reading-list', { parent_id: parent.id }));
		expect((await get(me, dbChild.id)).parent_id).toBe(parent.id);

		const theirs = track(other, await create(other, { kind: 'doc', title: uniq('theirs') }));
		const db = track(me, await create(me, { kind: 'database', title: uniq('a db') }));
		const trashed = await create(me, { kind: 'doc', title: uniq('trashed parent') });
		await me.delete(`/api/pages/${trashed.id}`);
		cleanup.push(() => me.delete(`/api/pages/${trashed.id}?permanent=1`));
		for (const [what, id] of [['another user\u2019s page', theirs.id], ['a database', db.id], ['a trashed page', trashed.id], ['an unknown page', '00000000-0000-4000-8000-000000000000']] as const) {
			const r = await me.post('/api/templates/builtin-weekly-plan/use', { data: { parent_id: id } });
			expect(r.status(), what).toBe(400);
		}
		// and nothing half-built was left behind
		const titles = [...(await (await me.get('/api/pages')).json()), ...(await (await me.get('/api/pages?trash=1')).json())].filter((p: { title: string }) => p.title === 'Week of …');
		expect(titles.length).toBe(0);
	});

	test('bad ids, bodies and methods are refused with a reason', async () => {
		for (const id of ['builtin-nope', 'builtin-', 'builtin-Meeting_Notes', 'nope', '00000000-0000-4000-8000-000000000000', 'builtin-meeting-notes%2F..']) {
			expect((await me.get(`/api/templates/${id}`)).status(), id).toBe(404);
			expect((await me.post(`/api/templates/${id}/use`, { data: {} })).status(), id).toBe(404);
		}
		const bad = async (body: object) => me.post('/api/templates/builtin-weekly-plan/use', { data: body });
		expect((await bad({ parent_id: 'not-a-uuid' })).status()).toBe(400);
		expect((await bad({ parent_id: 5 })).status()).toBe(400);
		expect((await bad({ extra: true })).status()).toBe(400);
		const raw = await me.post('/api/templates/builtin-weekly-plan/use', { headers: { 'content-type': 'application/json' }, data: Buffer.from('{not json') });
		expect(raw.status()).toBe(400);
		expect((await raw.json()).message).toBe('invalid JSON');
		const del = await me.delete('/api/templates/builtin-meeting-notes');
		expect(del.status()).toBe(400);
		expect((await del.json()).message).toMatch(/built-in/);
		expect((await listTemplates(me)).builtin.some((t) => t.id === 'builtin-meeting-notes')).toBe(true);
		expect((await me.put('/api/templates/builtin-meeting-notes', { data: {} })).status()).toBe(405);
	});
});

// ---------------------------------------------------------------------------------------------- user templates (API)

test.describe('your own templates', () => {
	test('a document is saved as a snapshot, listed first, and creates an identical new page; later edits change nothing', async () => {
		const u = uniq('mine');
		const source = track(me, await create(me, { kind: 'doc', title: `Source ${u}`, icon: '🧪' }));
		const content = doc({ type: 'heading', attrs: { level: 2 }, content: [text(`Plan ${u}`)] }, para(text('Remember the '), text('milk', { type: 'bold' })), { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [para(text('done'))] }] });
		await patch(me, source.id, { content });

		const saved = trackTemplate(me, await saveTemplate(me, { page_id: source.id, name: `Template ${u}`, description: 'For tests' }));
		expect(saved).toMatchObject({ name: `Template ${u}`, description: 'For tests', kind: 'doc', icon: '🧪', builtin: false });
		expect(saved.created_at).toBeGreaterThan(Date.now() - 60_000);

		const second = trackTemplate(me, await saveTemplate(me, { page_id: source.id }));
		expect(second).toMatchObject({ name: `Source ${u}`, description: '' }); // the page title is the default name
		const { mine, builtin } = await listTemplates(me);
		expect(builtin.some((t) => t.id === saved.id)).toBe(false);
		const order = mine.map((t) => t.id);
		expect(order.indexOf(second.id)).toBeLessThan(order.indexOf(saved.id)); // newest first
		expect(mine.find((t) => t.id === saved.id)).toEqual(saved);

		const full = await templateOf(me, saved.id);
		expect(full.payload).toEqual({ title: `Source ${u}`, icon: '🧪', content });

		// the snapshot is independent of the page: editing or trashing the page changes nothing
		await patch(me, source.id, { title: 'Renamed', content: doc(para(text('different'))) });
		expect((await templateOf(me, saved.id)).payload).toEqual({ title: `Source ${u}`, icon: '🧪', content });

		const used = track(me, await useTemplate(me, saved.id));
		expect(used).toMatchObject({ kind: 'doc', title: `Source ${u}` });
		const page = await get(me, used.id);
		expect(page).toMatchObject({ title: `Source ${u}`, icon: '🧪', parent_id: null, trashed_at: null });
		expect(page.content).toEqual(content);
		expect((await search(me, `Remember the milk`)).map((h) => h.id), 'the new page is searchable').toContain(used.id);

		// using it twice gives two pages; deleting the template leaves them alone
		const again = track(me, await useTemplate(me, saved.id));
		expect(again.id).not.toBe(used.id);
		expect((await deleteTemplate(me, saved.id)).status()).toBe(204);
		expect((await me.get(`/api/templates/${saved.id}`)).status()).toBe(404);
		expect((await get(me, used.id)).content).toEqual(content);
		expect((await get(me, source.id)).title).toBe('Renamed');
	});

	test('a database keeps its properties, options, views and rows (in order), and hidden values of deleted properties are left out', async () => {
		const u = uniq('dbt');
		const db = track(me, await create(me, { kind: 'database', title: `People ${u}`, icon: '👥' }));
		const base = (await get(me, db.id)).schema;
		const schema = { ...base, properties: [...base.properties, { id: 'gone', name: 'Gone', type: 'text' }, { id: 'done', name: 'Finished', type: 'checkbox' }] };
		await patch(me, db.id, { schema });
		const r1 = await addRow(me, db.id, { title: `Ada ${u}`, status: 'doing', gone: 'secret value', done: true });
		await addRow(me, db.id, { title: `Grace ${u}`, status: 'todo', due: '2030-01-02' });
		await addRow(me, db.id, { title: `Linus ${u}`, status: 'done' });
		await me.patch(`/api/rows/${r1.id}`, { data: { content: doc(para(text(`row body ${u}`))) } });
		const kept = { ...schema, properties: schema.properties.filter((p: any) => p.id !== 'gone') };
		await patch(me, db.id, { schema: kept }); // "Gone" is deleted; its values stay hidden in the rows

		const saved = trackTemplate(me, await saveTemplate(me, { page_id: db.id, name: `People template ${u}` }));
		expect(saved).toMatchObject({ kind: 'database', icon: '👥' });
		const full = await templateOf(me, saved.id);
		expect(full.payload.schema).toEqual(kept);
		expect(full.payload.rows.map((r: any) => r.props.title)).toEqual([`Ada ${u}`, `Grace ${u}`, `Linus ${u}`]);
		expect(JSON.stringify(full.payload)).not.toContain('secret value');

		const used = track(me, await useTemplate(me, saved.id));
		const page = await get(me, used.id);
		expect(page).toMatchObject({ kind: 'database', title: `People ${u}`, icon: '👥' });
		expect(page.schema).toEqual(kept);
		const rows = await rowsOf(me, used.id);
		expect(rows.map((r) => r.props)).toEqual([
			{ title: `Ada ${u}`, status: 'doing', done: true },
			{ title: `Grace ${u}`, status: 'todo', due: '2030-01-02' },
			{ title: `Linus ${u}`, status: 'done' }
		]);
		expect((await (await me.get(`/api/rows/${rows[0]!.id}`)).json()).content).toEqual(doc(para(text(`row body ${u}`)))); // the list no longer carries the bodies (Row API v2)
		expect(rows.map((r) => r.position)).toEqual([...rows.map((r) => r.position)].sort((a, b) => a - b));
		expect(new Set(rows.map((r) => r.id)).size).toBe(3); // fresh ids
		const sourceIds = new Set((await rowsOf(me, db.id)).map((r) => r.id));
		expect(rows.every((r) => !sourceIds.has(r.id))).toBe(true);
		const hits = await search(me, `Grace ${u}`);
		expect(hits.some((h) => h.type === 'row' && h.page_id === used.id)).toBe(true);
		expect(hits.filter((h) => h.type === 'row').length).toBe(2); // the source's row and the copy's
		// rows of the new page are real rows: they can be edited, and the template is not affected
		await me.patch(`/api/rows/${rows[0]!.id}`, { data: { props: { title: 'Edited' } } });
		expect((await templateOf(me, saved.id)).payload.rows[0].props.title).toBe(`Ada ${u}`);
	});

	test('names and descriptions are optional but bounded; bad input is refused', async () => {
		const empty = track(me, await create(me, { kind: 'doc', title: '' }));
		expect(trackTemplate(me, await saveTemplate(me, { page_id: empty.id })).name).toBe('Untitled');
		const longTitle = track(me, await create(me, { kind: 'doc', title: 'T'.repeat(250) }));
		expect(trackTemplate(me, await saveTemplate(me, { page_id: longTitle.id })).name.length).toBe(100);

		const p = track(me, await create(me, { kind: 'doc', title: uniq('v') }));
		const post = (data: object | string) => me.post('/api/templates', typeof data === 'string' ? { headers: { 'content-type': 'application/json' }, data: Buffer.from(data) } : { data });
		for (const [what, body] of [
			['no page', {}],
			['page id not a uuid', { page_id: 'nope' }],
			['name too long', { page_id: p.id, name: 'x'.repeat(101) }],
			['blank name', { page_id: p.id, name: '   ' }],
			['description too long', { page_id: p.id, description: 'x'.repeat(301) }],
			['unknown field', { page_id: p.id, kind: 'database' }],
			['wrong types', { page_id: p.id, name: 5 }]
		] as const) {
			expect((await post(body)).status(), what).toBe(400);
		}
		expect((await post('{nope')).status()).toBe(400);
		expect((await post({ page_id: '00000000-0000-4000-8000-000000000000' })).status()).toBe(404);
		const ok = trackTemplate(me, await saveTemplate(me, { page_id: p.id, name: '  padded  ', description: '  d  ' }));
		expect(ok).toMatchObject({ name: 'padded', description: 'd' });
	});

	test('a trashed page cannot be saved; saving does not change or trash the page', async () => {
		const p = await create(me, { kind: 'doc', title: uniq('trashed') });
		cleanup.push(() => trashAndDelete(me, p.id));
		await me.delete(`/api/pages/${p.id}`);
		expect((await me.post('/api/templates', { data: { page_id: p.id } })).status()).toBe(404);
		await me.post(`/api/pages/${p.id}/restore`);
		const before = await get(me, p.id);
		trackTemplate(me, await saveTemplate(me, { page_id: p.id }));
		expect(await get(me, p.id)).toEqual(before);
	});

	test('a database of 500 rows is fine (it is copied in chunks); 501 rows are refused, not cut', async () => {
		test.setTimeout(90_000);
		const csv = (n: number) => `Name,Qty\r\n${Array.from({ length: n }, (_, i) => `row ${i + 1},${i + 1}`).join('\r\n')}\r\n`;
		const imp = async (n: number) => {
			const r = await me.post('/api/import/csv', { multipart: { file: { name: `${uniq('rows')}.csv`, mimeType: 'text/csv', buffer: Buffer.from(csv(n)) } } });
			expect(r.status(), await r.text()).toBe(201);
			return track(me, (await r.json()) as { id: string });
		};
		const big = await imp(501);
		const refused = await me.post('/api/templates', { data: { page_id: big.id } });
		expect(refused.status()).toBe(413);
		expect((await refused.json()).message).toMatch(/501 rows.*at most 500/);

		const ok = await imp(500);
		const saved = trackTemplate(me, await saveTemplate(me, { page_id: ok.id }));
		const used = track(me, await useTemplate(me, saved.id));
		const rows = await rowsOf(me, used.id);
		expect(rows.length).toBe(500);
		expect(rows[0]!.props).toEqual({ title: 'row 1', c1: 1 });
		expect(rows[499]!.props).toEqual({ title: 'row 500', c1: 500 });
		expect(new Set(rows.map((r) => r.id)).size).toBe(500);
		expect((await search(me, 'row 250')).some((h) => h.type === 'row' && h.page_id === used.id)).toBe(true);
	});

	test('a page that would not fit in a template (1.5 MB) is refused', async () => {
		// the document alone may be 1.5 MB; the template adds its title and icon, which tips it over the same limit
		const head = '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"';
		const tail = '"}]}]}';
		// a template is stored as {"title":..,"icon":..,"content":..}: 35 bytes around an empty title, 75 around a 40-character one
		const filler = 'a'.repeat(1_500_000 - 40 - head.length - tail.length);
		const p = track(me, await create(me, { kind: 'doc', title: 'x'.repeat(40) }));
		await patch(me, p.id, { content: JSON.parse(head + filler + tail) });
		const r = await me.post('/api/templates', { data: { page_id: p.id } });
		expect(r.status()).toBe(413);
		expect((await r.json()).message).toMatch(/too large/);
		await patch(me, p.id, { title: '' });
		trackTemplate(me, await saveTemplate(me, { page_id: p.id, name: 'big but fits' })); // without the title it is just under the limit
	});

	test('at most 50 templates per account', async () => {
		test.setTimeout(90_000);
		const p = track(other, await create(other, { kind: 'doc', title: uniq('cap') }));
		const before = (await listTemplates(other)).mine.length;
		const made: string[] = [];
		cleanup.push(async () => {
			for (const id of made) await deleteTemplate(other, id);
		});
		for (let i = before; i < 50; i++) made.push((await saveTemplate(other, { page_id: p.id, name: `cap ${i}` })).id);
		const r = await other.post('/api/templates', { data: { page_id: p.id } });
		expect(r.status()).toBe(409);
		expect((await r.json()).message).toMatch(/up to 50 templates/);
		expect((await listTemplates(other)).mine.length).toBe(50);
		// deleting one makes room again
		expect((await deleteTemplate(other, made.pop()!)).status()).toBe(204);
		made.push((await saveTemplate(other, { page_id: p.id })).id);
	});

	test('templates are private: another user cannot list, read, use, delete or snapshot yours (404 everywhere)', async () => {
		const u = uniq('priv');
		const mine = track(me, await create(me, { kind: 'doc', title: `Private ${u}` }));
		await patch(me, mine.id, { content: doc(para(text(`only mine ${u}`))) });
		const t = trackTemplate(me, await saveTemplate(me, { page_id: mine.id, name: `Secret ${u}` }));

		expect((await listTemplates(other)).mine.some((x) => x.id === t.id)).toBe(false);
		expect(JSON.stringify(await listTemplates(other))).not.toContain(u);
		expect((await other.get(`/api/templates/${t.id}`)).status()).toBe(404);
		expect((await other.post(`/api/templates/${t.id}/use`, { data: {} })).status()).toBe(404);
		expect((await other.delete(`/api/templates/${t.id}`)).status()).toBe(404);
		expect((await other.post('/api/templates', { data: { page_id: mine.id } })).status()).toBe(404);
		// still there, still usable by its owner
		expect((await templateOf(me, t.id)).name).toBe(`Secret ${u}`);
		const used = track(me, await useTemplate(me, t.id));
		expect((await get(me, used.id)).content).toEqual(doc(para(text(`only mine ${u}`))));
		// and the other way round
		const theirs = track(other, await create(other, { kind: 'doc', title: `Theirs ${u}` }));
		const theirT = await saveTemplate(other, { page_id: theirs.id });
		cleanup.push(() => deleteTemplate(other, theirT.id));
		expect((await me.get(`/api/templates/${theirT.id}`)).status()).toBe(404);
		expect((await me.delete(`/api/templates/${theirT.id}`)).status()).toBe(404);
		expect((await listTemplates(me)).mine.some((x) => x.id === theirT.id)).toBe(false);
		expect((await anonymous().then((a) => a.get(`/api/templates/${t.id}`))).status()).toBe(401);
	});

	test('deleting needs a valid id; a created page can sit under one of your documents', async () => {
		expect((await me.delete('/api/templates/not-a-uuid')).status()).toBe(404);
		expect((await me.delete('/api/templates/00000000-0000-4000-8000-000000000000')).status()).toBe(404);
		const src = track(me, await create(me, { kind: 'doc', title: uniq('src') }));
		const parent = track(me, await create(me, { kind: 'doc', title: uniq('par') }));
		const t = trackTemplate(me, await saveTemplate(me, { page_id: src.id }));
		const used = track(me, await useTemplate(me, t.id, { parent_id: parent.id }));
		expect((await get(me, used.id)).parent_id).toBe(parent.id);
		const theirs = track(other, await create(other, { kind: 'doc', title: uniq('t') }));
		expect((await me.post(`/api/templates/${t.id}/use`, { data: { parent_id: theirs.id } })).status()).toBe(400);
	});
});

// ---------------------------------------------------------------------------------------------- the trash (API)

type TrashItem = { id: string; parent_id: string | null; kind: 'doc' | 'database'; title: string; icon: string | null; trashed_at: number; descendants: number; rows: number };
const trashOf = async (ctx: APIRequestContext): Promise<{ items: TrashItem[]; total_pages: number }> => {
	const r = await ctx.get('/api/trash/items');
	expect(r.status(), await r.text()).toBe(200);
	return r.json();
};
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function trash(ctx: APIRequestContext, id: string) {
	const r = await ctx.delete(`/api/pages/${id}`);
	expect(r.ok(), await r.text()).toBe(true);
}
async function restoreAll(ctx: APIRequestContext): Promise<{ restored: number; items: number }> {
	const r = await ctx.post('/api/trash/restore-all');
	expect(r.status(), await r.text()).toBe(200);
	return r.json();
}
/**
 * "Restore all" and the limits below act on a WHOLE account, so those tests use the second tenant, never the developer's
 * own. This brings back whatever OTHER's trash held (so a test starts from an empty trash) and puts it back at the end.
 */
async function startWithEmptyTrash(ctx: APIRequestContext) {
	const before = (await trashOf(ctx)).items.map((i) => i.id);
	if (before.length) await restoreAll(ctx);
	cleanup.unshift(async () => {
		for (const id of before) await ctx.delete(`/api/pages/${id}`);
	});
}

test.describe('the trash: details and "Restore all"', () => {
	test('each entry says when it was trashed, how many pages went with it and how many rows it holds', async () => {
		const u = uniq('trashlist');
		const t0 = Date.now();
		const parent = track(me, await create(me, { kind: 'doc', title: `P ${u}`, icon: '🧺' }));
		await create(me, { kind: 'doc', title: `C1 ${u}`, parent_id: parent.id });
		const c2 = await create(me, { kind: 'doc', title: `C2 ${u}`, parent_id: parent.id });
		await create(me, { kind: 'doc', title: `G ${u}`, parent_id: c2.id });
		const early = await create(me, { kind: 'doc', title: `Early ${u}`, parent_id: parent.id });
		await trash(me, early.id); // trashed on its own, a moment before its parent
		await sleep(20);
		await trash(me, parent.id);
		await sleep(20);
		const db = track(me, await create(me, { kind: 'database', title: `D ${u}` }));
		for (const t of ['one', 'two', 'three']) await addRow(me, db.id, { title: t });
		await trash(me, db.id);
		const empty = track(me, await create(me, { kind: 'database', title: `E ${u}` }));
		await trash(me, empty.id);
		const t1 = Date.now();

		const { items, total_pages } = await trashOf(me);
		const byId = new Map(items.map((i) => [i.id, i]));
		expect(byId.get(parent.id)).toEqual({ id: parent.id, parent_id: null, kind: 'doc', title: `P ${u}`, icon: '🧺', trashed_at: expect.any(Number), descendants: 3, rows: 0 });
		expect(byId.get(early.id), 'a page trashed earlier keeps its own entry').toMatchObject({ parent_id: parent.id, descendants: 0, rows: 0 });
		expect(byId.get(db.id)).toMatchObject({ kind: 'database', descendants: 0, rows: 3 });
		expect(byId.get(empty.id)).toMatchObject({ kind: 'database', rows: 0 });
		for (const id of [parent.id, early.id, db.id, empty.id]) {
			expect(byId.get(id)!.trashed_at, 'a timestamp from this test').toBeGreaterThanOrEqual(t0 - 2000);
			expect(byId.get(id)!.trashed_at).toBeLessThanOrEqual(t1 + 2000);
		}
		// the children that went with the parent are not entries of their own
		expect(items.filter((i) => i.title.endsWith(u)).map((i) => i.title).sort()).toEqual([`D ${u}`, `E ${u}`, `Early ${u}`, `P ${u}`]);
		// newest first
		const order = items.map((i) => i.id);
		expect(order.indexOf(empty.id)).toBeLessThan(order.indexOf(db.id));
		expect(order.indexOf(db.id)).toBeLessThan(order.indexOf(parent.id));
		expect(order.indexOf(parent.id)).toBeLessThan(order.indexOf(early.id));
		// nobody else sees them (and I see none of theirs: every row below is mine), and a signed-out request sees nothing
		expect(JSON.stringify(await trashOf(other))).not.toContain(u);
		const theirs = track(other, await create(other, { kind: 'doc', title: `Theirs ${u}` }));
		await trash(other, theirs.id);
		expect(JSON.stringify(await trashOf(me)), 'another account\u2019s trash is not in mine').not.toContain(theirs.id);
		expect(JSON.stringify(await trashOf(other))).toContain(theirs.id);
		expect((await (await anonymous()).get('/api/trash/items')).status()).toBe(401);

		// total_pages counts every trashed page (entries and what is inside them)
		expect(total_pages).toBeGreaterThanOrEqual(items.reduce((n, i) => n + 1 + i.descendants, 0));
	});

	test('"Restore all" brings back everything with its parent links, rows and search entries; an empty trash restores nothing', async () => {
		await startWithEmptyTrash(other);
		expect(await restoreAll(other)).toEqual({ restored: 0, items: 0 });
		const word = uniq('zq').replace(/-/g, '');
		const a = track(other, await create(other, { kind: 'doc', title: `A ${word}` }));
		const a1 = await create(other, { kind: 'doc', title: `A1 ${word}`, parent_id: a.id });
		const a2 = await create(other, { kind: 'doc', title: `A2 ${word}`, parent_id: a1.id });
		const b = track(other, await create(other, { kind: 'doc', title: `B ${word}` }));
		const b1 = await create(other, { kind: 'doc', title: `B1 ${word}`, parent_id: b.id });
		const d = track(other, await create(other, { kind: 'database', title: `D ${word}` }));
		await addRow(other, d.id, { title: `row ${word} one` });
		await addRow(other, d.id, { title: `row ${word} two` });
		const e = track(other, await create(other, { kind: 'doc', title: `E ${word}` }));
		await trash(other, b1.id); // on its own first ...
		await sleep(20);
		await trash(other, b.id); // ... then its parent, a moment later: two different timestamps
		for (const p of [a, d, e]) await trash(other, p.id);

		const listed = await trashOf(other);
		expect(listed.items.map((i) => i.id).sort()).toEqual([a.id, b.id, b1.id, d.id, e.id].sort());
		expect(listed.total_pages).toBe(7);
		expect(listed.items.find((i) => i.id === a.id)!.descendants).toBe(2);
		expect(listed.items.find((i) => i.id === d.id)!.rows).toBe(2);
		expect((await search(other, word)).map((h) => h.id), 'trashed pages are not found by search').not.toContain(a.id);

		expect(await restoreAll(other)).toEqual({ restored: 7, items: 5 });
		expect(await trashOf(other)).toEqual({ items: [], total_pages: 0 });
		for (const [p, parent] of [[a, null], [a1, a.id], [a2, a1.id], [b, null], [b1, b.id], [d, null], [e, null]] as const) {
			const live = await get(other, p.id);
			expect(live.trashed_at, p.title).toBeNull();
			expect(live.parent_id, `${p.title} is back under its parent`).toBe(parent);
		}
		expect((await rowsOf(other, d.id)).length).toBe(2);
		const ids = ((await (await other.get('/api/pages')).json()) as { id: string }[]).map((p) => p.id);
		for (const p of [a, a1, a2, b, b1, d, e]) expect(ids, `${p.title} is in the page list`).toContain(p.id);
		expect((await search(other, word)).map((h) => h.id), 'and searchable again').toEqual(expect.arrayContaining([a.id, a1.id, b.id, d.id, e.id]));
		expect(await restoreAll(other), 'a second run has nothing left to do').toEqual({ restored: 0, items: 0 });
	});

	test('"Restore all" and the trash list never touch another account\u2019s pages', async () => {
		const mineTrashed = track(me, await create(me, { kind: 'doc', title: uniq('mine trashed') }));
		await trash(me, mineTrashed.id);
		// Safety net: if "Restore all" ever acted on the wrong account, what it brought back in the developer's account goes back to the trash.
		const before = (await trashOf(me)).items.map((i) => i.id);
		cleanup.unshift(async () => {
			const now = new Set((await trashOf(me)).items.map((i) => i.id));
			for (const id of before) if (!now.has(id)) await me.delete(`/api/pages/${id}`);
		});

		await startWithEmptyTrash(other);
		const theirs = track(other, await create(other, { kind: 'doc', title: uniq('theirs trashed') }));
		await trash(other, theirs.id);
		expect((await restoreAll(other)).restored).toBe(1);
		expect((await get(other, theirs.id)).trashed_at).toBeNull();

		const mine = await trashOf(me);
		expect(mine.items.map((i) => i.id), 'my trash is untouched by the other account\u2019s Restore all').toContain(mineTrashed.id);
		expect((await get(me, mineTrashed.id)).trashed_at).not.toBeNull();
		expect(mine.items.length).toBeGreaterThanOrEqual(before.length);
		expect(JSON.stringify(mine)).not.toContain(theirs.id);
	});

	test('the endpoints need a session and the right method', async () => {
		const anon = await anonymous();
		expect((await anon.post('/api/trash/restore-all')).status()).toBe(401);
		expect((await anon.get('/api/trash/items')).status()).toBe(401);
		expect((await me.get('/api/trash/restore-all')).status()).toBe(405);
		expect((await me.delete('/api/trash/restore-all')).status()).toBe(405);
		expect((await me.post('/api/trash/items')).status()).toBe(405);
		// a cross-site form post cannot restore anything
		expect((await other.post('/api/trash/restore-all', { headers: { Origin: 'https://evil.test' } })).status()).toBe(403);
	});
});

test.describe('whole-account limits (the second tenant)', () => {
	test.describe.configure({ mode: 'serial' });
	let root: Page;
	const copies: Page[] = [];

	test.beforeAll(async () => {
		test.setTimeout(300_000);
		root = await create(other, { kind: 'doc', title: uniq('big tree') });
		for (let batch = 0; batch < 20; batch++) {
			const n = batch < 19 ? 25 : 24; // 499 children: 500 pages with the root
			await Promise.all(Array.from({ length: n }, (_, i) => create(other, { kind: 'doc', title: `n${batch * 25 + i}`, parent_id: root.id })));
		}
	});
	test.afterAll(async () => {
		test.setTimeout(240_000);
		for (const c of copies) await trashAndDelete(other, c.id);
		await trashAndDelete(other, root.id);
	});

	test('"Restore all" refuses a trash of more than 500 pages, restores nothing then, and works at exactly 500', async () => {
		test.setTimeout(120_000);
		await startWithEmptyTrash(other);
		await trash(other, root.id); // 500 pages
		const extra = track(other, await create(other, { kind: 'doc', title: uniq('one more') }));
		await trash(other, extra.id); // 501
		expect((await trashOf(other)).total_pages).toBe(501);

		const refused = await other.post('/api/trash/restore-all');
		expect(refused.status()).toBe(413);
		expect((await refused.json()).message).toMatch(/501 pages.*up to 500/);
		expect((await trashOf(other)).total_pages, 'nothing was restored').toBe(501);
		expect((await get(other, root.id)).trashed_at).not.toBeNull();

		expect((await other.delete(`/api/pages/${extra.id}?permanent=1`)).status()).toBe(204);
		expect(await restoreAll(other)).toEqual({ restored: 500, items: 1 });
		expect((await get(other, root.id)).trashed_at).toBeNull();
	});

	test('"Download everything" refuses more than 1,000 files with a clear 413, for the check and the download alike', async () => {
		test.setTimeout(120_000);
		for (let i = 0; i < 2; i++) {
			const r = await other.post(`/api/pages/${root.id}/duplicate`, { data: {} });
			expect(r.status(), await r.text()).toBe(201);
			copies.push(await r.json());
		}
		for (const url of ['/api/export/zip?check=1', '/api/export/zip']) {
			const r = await other.get(url);
			expect(r.status(), url).toBe(413);
			expect(r.headers()['content-type']).toMatch(/application\/json/);
			expect(r.headers()['content-disposition']).toBeUndefined();
			const { message } = await r.json();
			expect(message).toMatch(/You have [\d,]+ pages\./);
			expect(message).toContain('1,000 files and 50 MB');
			expect(message).toMatch(/one by one|full backup/);
		}
		// the same account can still export a page on its own
		expect((await other.get(`/api/pages/${root.id}/export?format=html`)).status()).toBe(200);
	});

	test('"Download everything" refuses more than 50 MB of text with a clear 413', async () => {
		test.setTimeout(240_000);
		for (const c of copies.splice(0)) await trashAndDelete(other, c.id); // back below 1,000 pages: the size is what is being tested
		await trashAndDelete(other, root.id);
		root = await create(other, { kind: 'doc', title: uniq('big tree') }); // the afterAll hook removes it
		const head = '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"';
		const tail = '"}]}]}';
		const big = track(other, await create(other, { kind: 'doc', title: uniq('1.4 MB') }));
		await patch(other, big.id, { content: JSON.parse(head + 'a'.repeat(1_400_000) + tail) });
		for (let i = 0; i < 36; i++) {
			const r = await other.post(`/api/pages/${big.id}/duplicate`, { data: { include_children: false } });
			expect(r.status(), await r.text()).toBe(201);
			track(other, (await r.json()) as Page);
		}
		for (const url of ['/api/export/zip?check=1', '/api/export/zip']) {
			const r = await other.get(url);
			expect(r.status(), url).toBe(413);
			expect((await r.json()).message).toMatch(/hold about \d+ MB of text\. The download holds up to 1,000 files and 50 MB/);
		}
	});
});

// ---------------------------------------------------------------------------------------------- HTML and plain-text export (API)

/** A document with every kind of block and mark the editor has, plus text that tries to break out of the HTML. */
function richDoc(imageUrl: string, linkedPage: string) {
	return doc(
		{ type: 'heading', attrs: { level: 1 }, content: [text('Top <heading>')] },
		para(text('Plain '), text('bold', { type: 'bold' }), text(' '), text('em', { type: 'italic' }), text(' '), text('gone', { type: 'strike' }), text(' '), text('under', { type: 'underline' }), text(' '), text('mono', { type: 'code' }), text(' '), text('hi', { type: 'highlight', attrs: { color: 'yellow' } })),
		para(text('a bad link', { type: 'link', attrs: { href: 'javascript:alert(1)' } }), text(' and a good '), text('link', { type: 'link', attrs: { href: 'https://example.com/?a=1&b=2' } }), text(' <img src=x onerror=alert(1)> "q" \'s\' &amp;')),
		{ type: 'bulletList', content: [{ type: 'listItem', content: [para(text('bullet one')), { type: 'bulletList', content: [{ type: 'listItem', content: [para(text('nested bullet'))] }] }] }] },
		{ type: 'orderedList', attrs: { start: 3 }, content: [{ type: 'listItem', content: [para(text('third'))] }] },
		{ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false }, content: [para(text('todo item'))] }, { type: 'taskItem', attrs: { checked: true }, content: [para(text('done item'))] }] },
		{ type: 'blockquote', content: [para(text('a quote'))] },
		{ type: 'callout', attrs: { icon: '💡' }, content: [para(text('callout text'))] },
		{ type: 'details', attrs: { open: true }, content: [{ type: 'detailsSummary', content: [text('Toggle title')] }, { type: 'detailsContent', content: [para(text('toggle body'))] }] },
		{ type: 'codeBlock', attrs: { language: 'ts' }, content: [text('let a = "<b>";\nlet b = 2;')] },
		{ type: 'horizontalRule' },
		{ type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableHeader', content: [para(text('Head one'))] }, { type: 'tableHeader', content: [para(text('Head two'))] }] }, { type: 'tableRow', content: [{ type: 'tableCell', content: [para(text('cell a'))] }, { type: 'tableCell', content: [para(text('cell b'))] }] }] },
		{ type: 'image', attrs: { src: imageUrl, alt: 'my picture' } },
		{ type: 'image', attrs: { src: 'https://evil.test/track.png', alt: 'remote picture' } },
		para(text('see '), { type: 'pageMention', attrs: { id: linkedPage } }, text(' and '), { type: 'pageMention', attrs: { id: '00000000-0000-4000-8000-000000000000' } }),
		{ type: 'subPage', attrs: { id: linkedPage } },
		{ type: 'mysteryBlock', content: [{ type: 'mysteryInline', attrs: { label: 'Mystery chip' } }, text(' text inside the mystery')] }
	);
}

async function richPage(ctx: APIRequestContext, title: string) {
	const image = await upload(ctx);
	const target = track(ctx, await create(ctx, { kind: 'doc', title: 'Roadmap <b>Q3</b>' }));
	const page = track(ctx, await create(ctx, { kind: 'doc', title }));
	await patch(ctx, page.id, { content: richDoc(image.url, target.id) });
	return { page, image, target };
}

test.describe('export: HTML and plain text', () => {
	test('HTML is a complete, escaped document with every block, served as a download that cannot run anything', async () => {
		const title = '<script>alert(1)</script> & "quotes"';
		const { page, image } = await richPage(me, title);
		const r = await me.get(`/api/pages/${page.id}/export?format=html`);
		expect(r.status(), await r.text()).toBe(200);
		const h = r.headers();
		expect(h['content-type']).toBe('text/html; charset=utf-8');
		expect(h['content-disposition']).toMatch(/^attachment; filename\*=UTF-8''[^;"\r\n]+\.html$/);
		expect(h['content-security-policy']).toBe("default-src 'none'; sandbox");
		expect(h['x-content-type-options']).toBe('nosniff');
		expect(h['cache-control']).toBe('no-store');
		const html = await r.text();

		expect(html.startsWith('<!doctype html>')).toBe(true);
		expect(html).toContain('<meta charset="utf-8">');
		expect(html).toContain('<title>&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;quotes&quot;</title>');
		expect(html).toContain('<h1 class="page-title">&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;quotes&quot;</h1>');
		expect(html.match(/<script/gi), 'no script element').toBeNull();
		expect(html).not.toMatch(/<[a-z][^>]*\son[a-z]+\s*=/i); // no inline event handler on any real tag (the escaped text of the document may say "onerror=")
		expect(html).not.toMatch(/javascript:/i);
		expect(html).not.toContain('evil.test'); // a remote image is not fetched or linked
		expect(html).not.toMatch(/<(iframe|object|embed|link|base|form|meta http-equiv)/i);
		expect(html.match(/<style>/g)?.length, 'one inline stylesheet').toBe(1);
		for (const attr of html.match(/\s(?:href|src)="[^"]*"/g)!) expect(attr.trim(), 'only the user\u2019s own images and http(s) links').toMatch(/^(?:href="https:\/\/example\.com\/\?a=1&amp;b=2"|src="\/api\/files\/[^"]+")$/);

		for (const piece of [
			'<h2>Top &lt;heading&gt;</h2>',
			'<strong>bold</strong>', '<em>em</em>', '<s>gone</s>', '<u>under</u>', '<code>mono</code>', '<mark class="hl-yellow">hi</mark>',
			'<a href="https://example.com/?a=1&amp;b=2" rel="noopener noreferrer nofollow">link</a>',
			'&lt;img src=x onerror=alert(1)&gt; &quot;q&quot; &#39;s&#39; &amp;amp;',
			'<li><p>nested bullet</p>', '<ol start="3">',
			'<input type="checkbox" disabled><div>', '<input type="checkbox" disabled checked>',
			'<blockquote>', '<aside class="callout">', '💡', '<details open><summary>Toggle title</summary>', 'toggle body',
			'<pre><code class="language-ts">let a = &quot;&lt;b&gt;&quot;;\nlet b = 2;</code></pre>', '<hr>',
			'<th><p>Head one</p>', '<td><p>cell b</p>', `<img src="${image.url}" alt="my picture" loading="lazy">`,
			'[image: remote picture]', 'Mystery chip', 'text inside the mystery'
		]) {
			expect(html, piece).toContain(piece);
		}
		expect(html).not.toContain('bad link</a>'); // a javascript: link is text, not a link
		expect(html).toContain('a bad link');
		// links to pages read as the page's title (escaped); one to a page that is not the user's own stays "[page]"
		expect(html.match(/<span class="chip">Roadmap &lt;b&gt;Q3&lt;\/b&gt;<\/span>/g)?.length, 'a mention and a sub-page card').toBe(2);
		expect(html).toContain('<span class="chip">[page]</span>');
	});

	test('the HTML file opens as a plain page: nothing runs, nothing is loaded from elsewhere, the text is intact', async ({ page }) => {
		const title = '<script>alert(1)</script> & "quotes"';
		const { page: source } = await richPage(me, title);
		const html = await (await me.get(`/api/pages/${source.id}/export?format=html`)).text();
		const dialogs: string[] = [];
		const requests: string[] = [];
		page.on('dialog', (d) => {
			dialogs.push(d.message());
			void d.dismiss();
		});
		page.on('request', (r) => requests.push(r.url()));
		await page.setContent(html);
		const facts = await page.evaluate(() => ({
			scripts: document.querySelectorAll('script, iframe, object, embed, link, base, form').length,
			handlers: [...document.querySelectorAll('*')].filter((e) => [...e.attributes].some((a) => /^on/i.test(a.name))).length,
			title: document.querySelector('h1.page-title')!.textContent,
			docTitle: document.title,
			badLinks: [...document.querySelectorAll('a')].filter((a) => !/^https?:|^mailto:/.test(a.getAttribute('href') ?? '')).length,
			checks: [...document.querySelectorAll<HTMLInputElement>('input[type=checkbox]')].map((c) => [c.checked, c.disabled]),
			headings: [...document.querySelectorAll('h2')].map((e) => e.textContent),
			rows: document.querySelectorAll('table tr').length,
			text: document.body.innerText
		}));
		expect(dialogs).toEqual([]);
		expect(requests.filter((u) => !u.startsWith('about:') && !u.startsWith('data:'))).toEqual([]); // images are relative to the app, so a bare file loads nothing
		expect(facts).toMatchObject({ scripts: 0, handlers: 0, title, docTitle: title, badLinks: 0, checks: [[false, true], [true, true]], headings: ['Top <heading>'], rows: 2 });
		expect(facts.text).toContain('<img src=x onerror=alert(1)>');
		expect(facts.text).toContain('toggle body');
	});

	test('plain text keeps the structure readable without any markup, and never writes links that could run', async () => {
		const { page } = await richPage(me, 'Plain <b>text</b> export');
		const r = await me.get(`/api/pages/${page.id}/export?format=txt`);
		expect(r.status(), await r.text()).toBe(200);
		const h = r.headers();
		expect(h['content-type']).toBe('text/plain; charset=utf-8');
		expect(h['content-disposition']).toMatch(/^attachment; filename\*=UTF-8''[^;"\r\n]+\.txt$/);
		expect(h['content-security-policy']).toBe("default-src 'none'; sandbox");
		expect(h['x-content-type-options']).toBe('nosniff');
		const body = await r.text();
		const lines = body.split('\n');
		expect(lines[0]).toBe('Plain <b>text</b> export');
		expect(lines[1]).toBe('='.repeat(lines[0]!.length));
		for (const line of [
			'Top <heading>', 'Plain bold em gone under mono hi',
			'a bad link and a good link (https://example.com/?a=1&b=2) <img src=x onerror=alert(1)> "q" \'s\' &amp;',
			'- bullet one', '  - nested bullet', '3. third', '[ ] todo item', '[x] done item', '> a quote', '> 💡 callout text', '+ Toggle title', '  toggle body',
			'    let a = "<b>";', '    let b = 2;', 'Head one', 'cell b', '[image: my picture]', '[image: remote picture]', 'Mystery chip'
		]) {
			expect(body, line).toContain(line);
		}
		expect(body).toContain('see Roadmap <b>Q3</b> and [page]');
		expect(body).not.toContain('javascript:');
		expect(body).not.toContain('evil.test');
		expect(body.endsWith('\n')).toBe(true);
		expect(body.endsWith('\n\n')).toBe(false);
	});

	test('odd documents (unknown nodes, text where a list belongs, 200 levels deep) are exported, never an error', async () => {
		let deep: any = para(text('deepest text'));
		for (let i = 0; i < 200; i++) deep = { type: 'blockquote', content: [deep] };
		const p = track(me, await create(me, { kind: 'doc', title: uniq('odd') }));
		const content = {
			type: 'doc',
			content: [
				{ type: 'futureWidget', attrs: { title: 'Widget title' } },
				{ type: 'futureBlock', content: [para(text('inside a future block'))] },
				{ type: 'bulletList', content: [para(text('a paragraph where a list item belongs')), { type: 'listItem' }] },
				{ type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell' }, para(text('stray'))] }, para(text('stray row'))] },
				{ type: 'paragraph', content: [{ type: 'text', text: 'ok' }, { type: 'unknownInline', content: [{ type: 'text', text: 'inline kid' }] }, { type: 'text', text: 5 }, null, 7, 'x'] },
				{ type: 'image', attrs: { src: 42, alt: { a: 1 } } },
				{ type: 'details', content: [{ type: 'detailsContent', content: [para(text('no summary'))] }] },
				{ type: 'codeBlock', content: [{ type: 'hardBreak' }, text('after break')] },
				deep
			]
		};
		const r = await me.patch(`/api/pages/${p.id}`, { data: { content } });
		expect(r.status(), await r.text()).toBe(200);
		for (const format of ['html', 'txt']) {
			const out = await me.get(`/api/pages/${p.id}/export?format=${format}`);
			expect(out.status(), `${format}: ${await out.text()}`).toBe(200);
			const body = await out.text();
			for (const piece of ['Widget title', 'inside a future block', 'a paragraph where a list item belongs', 'stray', 'inline kid', 'no summary', 'after break', 'deepest text']) expect(body, `${format}: ${piece}`).toContain(piece);
			expect(body).not.toContain('[object Object]');
			expect(body).not.toContain('undefined');
		}
	});

	test('formats are checked: a database is CSV only, a document has no CSV, anything else is refused', async () => {
		const d = track(me, await create(me, { kind: 'doc', title: uniq('fmt doc') }));
		const db = track(me, await create(me, { kind: 'database', title: uniq('fmt db') }));
		for (const format of ['html', 'txt', 'md']) {
			const r = await me.get(`/api/pages/${db.id}/export?format=${format}`);
			expect(r.status(), `database as ${format}`).toBe(400);
			expect((await r.json()).message).toBe('databases export as CSV (format=csv)');
		}
		const csv = await me.get(`/api/pages/${d.id}/export?format=csv`);
		expect(csv.status()).toBe(400);
		expect((await csv.json()).message).toMatch(/Markdown, HTML or plain text/);
		for (const format of ['pdf', 'HTML', 'docx', '']) expect((await me.get(`/api/pages/${d.id}/export?format=${encodeURIComponent(format)}`)).status(), `format=${format}`).toBe(400);
		const bad = await me.get(`/api/pages/${d.id}/export?format=pdf`);
		expect((await bad.json()).message).toBe('format must be md, html, txt or csv');
		// no format: a document is Markdown, a database is CSV, as before
		expect((await me.get(`/api/pages/${d.id}/export`)).headers()['content-type']).toBe('text/markdown; charset=utf-8');
		expect((await me.get(`/api/pages/${db.id}/export`)).headers()['content-type']).toBe('text/csv; charset=utf-8');
	});

	test('only your own live pages can be exported: another user\u2019s, a trashed one and a missing one are 404; signed out is 401', async () => {
		const mine = track(me, await create(me, { kind: 'doc', title: uniq('private export') }));
		await patch(me, mine.id, { content: doc(para(text('only for me'))) });
		for (const format of ['html', 'txt']) {
			expect((await other.get(`/api/pages/${mine.id}/export?format=${format}`)).status(), `${format} by another user`).toBe(404);
			expect((await (await anonymous()).get(`/api/pages/${mine.id}/export?format=${format}`)).status(), `${format} signed out`).toBe(401);
			expect((await me.get(`/api/pages/00000000-0000-4000-8000-000000000000/export?format=${format}`)).status()).toBe(404);
			expect((await me.get(`/api/pages/not-an-id/export?format=${format}`)).status()).toBe(404);
		}
		// a link to someone else's page does not leak its title either
		const theirs = track(other, await create(other, { kind: 'doc', title: `Their secret ${uniq('s')}` }));
		const linking = track(me, await create(me, { kind: 'doc', title: uniq('links to theirs') }));
		await patch(me, linking.id, { content: doc(para(text('see '), { type: 'pageMention', attrs: { id: theirs.id } })) });
		for (const format of ['html', 'txt']) {
			const body = await (await me.get(`/api/pages/${linking.id}/export?format=${format}`)).text();
			expect(body).not.toContain('Their secret');
			expect(body).toContain('[page]');
		}
		await trash(me, mine.id);
		for (const format of ['html', 'txt']) expect((await me.get(`/api/pages/${mine.id}/export?format=${format}`)).status(), `${format} of a trashed page`).toBe(404);
	});
});

// ---------------------------------------------------------------------------------------------- "Download everything" (API)

test.describe('export: everything as a ZIP', () => {
	test('is a valid STORE-only ZIP: one .md per document, one .csv per database, images in files/, trashed pages left out', async () => {
		const u = uniq('zip');
		const img = await upload(other);
		const uuid = img.key.split('/')[1]!;
		const notes = track(other, await create(other, { kind: 'doc', title: `Notes ${u}` }));
		await patch(other, notes.id, { content: doc({ type: 'heading', attrs: { level: 2 }, content: [text(`Heading ${u}`)] }, para(text('Body with '), text('bold', { type: 'bold' })), { type: 'image', attrs: { src: img.url, alt: 'pic' } }) });
		for (let i = 0; i < 2; i++) track(other, await create(other, { kind: 'doc', title: `Same ${u}` }));
		track(other, await create(other, { kind: 'doc', title: `../../${u}/..\\evil:name*?` }));
		const table = track(other, await create(other, { kind: 'database', title: `Table ${u}` }));
		await addRow(other, table.id, { title: 'Plain row' });
		await addRow(other, table.id, { title: 'Has, comma "and quotes"\nand a line break' });
		const gone = await create(other, { kind: 'doc', title: `Gone ${u}` });
		cleanup.push(() => trashAndDelete(other, gone.id));
		await trash(other, gone.id);
		const mine = track(me, await create(me, { kind: 'doc', title: `Mine ${u}` }));
		await patch(me, mine.id, { content: doc(para(text(`secret of ${u} only me`))) });

		const check = await other.get('/api/export/zip?check=1');
		expect(check.status(), await check.text()).toBe(200);
		const plan = await check.json();
		expect(plan).toMatchObject({ files: expect.any(Number), pages: expect.any(Number), images: expect.any(Number), bytes: expect.any(Number) });
		expect(plan.files).toBe(plan.pages + plan.images);
		expect(plan.images).toBeGreaterThanOrEqual(1);

		const r = await other.get('/api/export/zip');
		expect(r.status()).toBe(200);
		const h = r.headers();
		expect(h['content-type']).toBe('application/zip');
		expect(h['content-disposition']).toMatch(/^attachment; filename\*=UTF-8''[^;"\r\n]+-everything-\d{4}-\d{2}-\d{2}\.zip$/);
		expect(h['content-security-policy']).toBe("default-src 'none'; sandbox");
		expect(h['x-content-type-options']).toBe('nosniff');
		expect(h['cache-control']).toBe('no-store');
		const zip = new Uint8Array(await r.body());
		const entries = readZipDirectory(zip);
		const names = entries.map((e) => e.name);
		expect(new Set(names.map((n) => n.toLowerCase())).size, 'no duplicate names').toBe(names.length);
		for (const e of entries) {
			expect(e.method, `${e.name} is stored, not compressed`).toBe(0);
			expect(e.flags & 0x0800, `${e.name} has its UTF-8 name flagged`).toBe(0x0800);
			expect(e.name, 'a safe relative name').toMatch(/^(?:files\/)?[^/\\:*?"<>|\r\n\0]+\.(?:md|csv|png|jpg|gif|webp|avif|bin)$/);
			expect(e.name.split('/').every((seg) => seg !== '' && seg !== '.' && seg !== '..'), `${e.name} has no empty, "." or ".." segment`).toBe(true);
		}
		const read = (name: string) => new TextDecoder().decode(readZipEntry(zip, entries.find((e) => e.name === name)!)); // verifies the CRC

		for (const n of [`Notes ${u}.md`, `Same ${u}.md`, `Same ${u} (2).md`, `Table ${u}.csv`]) expect(names, n).toContain(n);
		expect(names.some((n) => n.includes(u) && n.includes('evil')), 'the hostile title became a plain file name').toBe(true);
		expect(names.filter((n) => n.includes(`Gone ${u}`)), 'trashed pages are left out').toEqual([]);
		expect(names.filter((n) => n.includes(`Mine ${u}`)), 'another account\u2019s pages are not in it').toEqual([]);

		const md = read(`Notes ${u}.md`);
		expect(md).toContain(`Heading ${u}`);
		expect(md).toContain('**bold**');
		expect(md).toContain(`![pic](files/${uuid}.png)`);
		expect(md).not.toContain('/api/files/');
		const png = entries.find((e) => e.name === `files/${uuid}.png`)!;
		expect(png, 'the image is in files/').toBeDefined();
		expect(Buffer.from(readZipEntry(zip, png)).equals(PNG_1PX)).toBe(true);

		const csv = read(`Table ${u}.csv`);
		const header = (await get(other, table.id)).schema.properties.map((p: { name: string }) => p.name);
		expect(csv.startsWith(header[0])).toBe(true);
		expect(csv).toContain('Plain row');
		expect(csv).toContain('"Has, comma ""and quotes""\nand a line break"');
		for (const e of entries) expect(new TextDecoder().decode(readZipEntry(zip, e)).includes(`secret of ${u}`), `${e.name} holds none of the other account\u2019s text`).toBe(false);
	});

	test('needs a session; a signed-out request is 401 for both the check and the download', async () => {
		const anon = await anonymous();
		expect((await anon.get('/api/export/zip')).status()).toBe(401);
		expect((await anon.get('/api/export/zip?check=1')).status()).toBe(401);
		expect((await me.post('/api/export/zip')).status()).toBe(405);
	});

	test('a link to another page leaves a placeholder the Markdown exporter defines; nothing else is invented', async () => {
		const u = uniq('zlinks');
		const target = track(other, await create(other, { kind: 'doc', title: `Target ${u}` }));
		const p = track(other, await create(other, { kind: 'doc', title: `Linker ${u}` }));
		await patch(other, p.id, { content: doc(para(text('go to '), { type: 'pageMention', attrs: { id: target.id } })) });
		const zip = new Uint8Array(await (await other.get('/api/export/zip')).body());
		const entries = readZipDirectory(zip);
		const md = new TextDecoder().decode(readZipEntry(zip, entries.find((e) => e.name === `Linker ${u}.md`)!));
		expect(md).toContain('go to ');
		expect(md).toContain(target.id);
	});
});

// ---------------------------------------------------------------------------------------------- import: .txt (API)

test.describe('import: plain text', () => {
	const importTxt = (ctx: APIRequestContext, body: string | Buffer, name = 'notes.txt', parent?: string) =>
		ctx.post('/api/import/text', { multipart: { file: { name, mimeType: 'text/plain', buffer: Buffer.isBuffer(body) ? body : Buffer.from(body) }, ...(parent ? { parent_id: parent } : {}) } });

	test('a text file becomes a document: the name is the title, each block of lines a paragraph, and nothing is read as Markdown', async () => {
		const u = uniq('txt');
		const r = await importTxt(me, `First line of one\r\nsecond line of one\r\n\r\n\r\n# not a heading **not bold** [x](javascript:alert(1))\r\n\r\n   \r\nLast ${u}\r\n`, `My notes ${u}.txt`);
		expect(r.status(), await r.text()).toBe(201);
		const out = await r.json();
		expect(out).toMatchObject({ title: `My notes ${u}`, kind: 'doc', url: `/p/${out.id}`, warnings: [], paragraphs: 3 });
		track(me, out as { id: string });
		const page = await get(me, out.id);
		expect(page).toMatchObject({ title: `My notes ${u}`, kind: 'doc', parent_id: null });
		expect(page.content).toEqual(
			doc(
				para(text('First line of one'), { type: 'hardBreak' }, text('second line of one')),
				para(text('# not a heading **not bold** [x](javascript:alert(1))')),
				para(text(`Last ${u}`))
			)
		);
		expect((await search(me, `Last ${u}`)).map((h) => h.id), 'searchable at once').toContain(out.id);
		expect((await search(me, `My notes ${u}`)).map((h) => h.id)).toContain(out.id);
	});

	test('a raw body works too; the title falls back; the page can go under one of your documents, and nowhere else', async () => {
		const raw = await me.post('/api/import/text?filename=' + encodeURIComponent('..\\..\\Raw upload.txt'), { headers: { 'Content-Type': 'text/plain' }, data: 'raw body' });
		expect(raw.status(), await raw.text()).toBe(201);
		const a = track(me, (await raw.json()) as { id: string; title: string });
		expect(a.title).toBe('Raw upload');
		const unnamed = await me.post('/api/import/text', { headers: { 'Content-Type': 'text/plain' }, data: 'no name' });
		const b = track(me, (await unnamed.json()) as { id: string; title: string });
		expect(b.title).toBe('Imported text');

		const parent = track(me, await create(me, { kind: 'doc', title: uniq('txt parent') }));
		const ok = await importTxt(me, 'child', 'c.txt', parent.id);
		expect(ok.status(), await ok.text()).toBe(201);
		expect((await get(me, track(me, (await ok.json()) as { id: string }).id)).parent_id).toBe(parent.id);
		const theirs = track(other, await create(other, { kind: 'doc', title: uniq('theirs') }));
		const db = track(me, await create(me, { kind: 'database', title: uniq('db') }));
		for (const [what, id] of [['another user\u2019s page', theirs.id], ['a database', db.id], ['not an id', 'nope']] as const) expect((await importTxt(me, 'x', 'n.txt', id)).status(), what).toBe(400);
		expect((await other.post(`/api/import/text?filename=a.txt&parent_id=${parent.id}`, { headers: { 'Content-Type': 'text/plain' }, data: 'x' })).status()).toBe(400);
	});

	test('limits: empty, binary, over 2 MB, no file, signed out, cross-site', async () => {
		const empty = await importTxt(me, '');
		expect(empty.status()).toBe(400);
		expect((await empty.json()).message).toBe('The file is empty.');
		expect((await importTxt(me, ' \r\n\t\r\n')).status(), 'only blanks').toBe(400);
		expect((await importTxt(me, Buffer.from([0x50, 0x4b, 3, 4, 0, 0, 0, 0, 1, 2, 3]))).status(), 'a zip').toBe(415);
		const big = await importTxt(me, 'a'.repeat(2_000_001));
		expect(big.status()).toBe(413);
		expect((await big.json()).message).toBe('file too large (max 2 MB)');
		const edge = await importTxt(me, 'a'.repeat(1_400_000)); // under the limits: one long paragraph is fine
		expect(edge.status(), await edge.text()).toBe(201);
		track(me, (await edge.json()) as { id: string });
		expect((await me.post('/api/import/text', { multipart: { other: 'x' } })).status()).toBe(400);
		expect((await me.post('/api/import/text', { data: { text: 'x' } })).status()).toBe(415);
		expect((await (await anonymous()).post('/api/import/text', { multipart: { file: { name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('x') } } })).status()).toBe(401);
		expect((await me.post('/api/import/text?filename=a.txt', { headers: { Origin: 'https://evil.test', 'Content-Type': 'text/plain' }, data: 'x' })).status()).toBe(403);
		expect((await me.get('/api/import/text')).status()).toBe(405);
	});

	test('a file with 30,000 paragraphs is cut at a safe size with a warning, not an error', async () => {
		test.setTimeout(60_000);
		const lines = Array.from({ length: 30_000 }, (_, i) => `p${i}`).join('\n\n');
		const r = await importTxt(me, lines, 'many.txt');
		expect(r.status(), await r.text()).toBe(201);
		const out = await r.json();
		track(me, out as { id: string });
		expect(out.warnings[0]).toMatch(/more paragraphs than a page can hold/);
		expect(out.paragraphs).toBeGreaterThan(1000);
	});
});

// ---------------------------------------------------------------------------------------------- browser: helpers

/** A second signed-in browser context (for tests that must act as another user). Same console-error watch as the `app` fixture. */
async function openAs(browser: Browser, email: string, colorScheme: 'light' | 'dark') {
	const jar = await signedIn(email);
	const ctx = await browser.newContext({ baseURL: BASE, colorScheme, storageState: await jar.storageState() });
	await jar.dispose();
	const page = await ctx.newPage();
	const problems: string[] = [];
	page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
	page.on('console', (m) => {
		if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(`console: ${m.text()}`);
	});
	return { page, problems, close: () => ctx.close() };
}
/** Form controls and every piece of text inside <main> (dialogs included) keep a readable contrast. */
async function expectAllReadable(page: BrowserPage, scheme: 'dark' | 'light', minChecked = 5) {
	await expectReadable(page, scheme);
	await expectTextReadable(page, scheme, 'main', minChecked);
}
const fitsWidth = (page: BrowserPage) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
/** The id of the page the browser has navigated to (waits for the navigation to finish). */
async function openedPageId(page: BrowserPage): Promise<string> {
	await page.waitForURL(/\/p\/[0-9a-f-]{36}$/);
	return /\/p\/([0-9a-f-]{36})/.exec(page.url())![1]!;
}
const templateCard = (page: BrowserPage, name: string) => page.getByTestId('template-card').filter({ has: page.getByTestId('template-name-text').filter({ hasText: name }) });
/** The pages the "Several files" list links to; they are removed when the test ends. */
async function trackImported(page: BrowserPage) {
	const ids = await page.getByTestId('import-file-link').evaluateAll((as) => as.map((a) => /\/p\/([0-9a-f-]{36})/.exec(a.getAttribute('href') ?? '')?.[1] ?? ''));
	for (const id of ids) track(me, { id });
	return ids;
}
const TOO_BIG_MESSAGE = 'You have 1,500 pages. The download holds up to 1,000 files and 50 MB. Export the pages you need one by one from their menu, or use the full backup (.json).';

// ---------------------------------------------------------------------------------------------- browser: Templates

test.describe('templates screen', () => {
	test('the sidebar link opens a gallery of 12 cards that can be filtered by kind and searched', async ({ app }) => {
		await go(app, '/');
		await app.getByTestId('templates-link').click();
		await expect(app).toHaveURL(/\/templates$/);
		await expect(app.getByRole('heading', { name: 'Templates', level: 1 })).toBeVisible();
		const cards = app.getByTestId('builtin-templates').getByTestId('template-card');
		await expect(cards).toHaveCount(12);
		for (const c of await cards.all()) {
			await expect(c.getByTestId('template-name-text')).not.toBeEmpty();
			await expect(c.getByTestId('template-description-text')).not.toBeEmpty();
			await expect(c.getByTestId('template-kind')).toHaveText(/^(Document|Database)$/);
			await expect(c.getByTestId('use-template')).toBeVisible();
			await expect(c.getByTestId('preview-template')).toHaveAccessibleName(/^Preview .+/);
			await expect(c.getByTestId('delete-template')).toHaveCount(0); // built-in ones cannot be deleted
		}
		await expect(app.getByTestId('my-templates')).toBeVisible();

		await app.getByTestId('template-filter-database').click();
		await expect(app.getByTestId('template-filter-database')).toHaveAttribute('aria-pressed', 'true');
		await expect(cards).toHaveCount(4);
		for (const c of await cards.all()) await expect(c).toHaveAttribute('data-kind', 'database');
		await app.getByTestId('template-filter-doc').click();
		await expect(cards).toHaveCount(8);
		for (const c of await cards.all()) await expect(c).toHaveAttribute('data-kind', 'doc');
		await app.getByTestId('template-filter-all').click();
		await expect(cards).toHaveCount(12);

		await app.getByTestId('template-search').fill('habit tracker');
		await expect(cards).toHaveCount(1);
		await expect(cards.first().getByTestId('template-name-text')).toHaveText('Habit tracker');
		await app.getByTestId('template-search').fill('zzzz nothing like this');
		await expect(cards).toHaveCount(0);
		await expect(app.getByTestId('no-builtin-match')).toBeVisible();
		await app.getByTestId('template-search').fill('');
		await expect(cards).toHaveCount(12);
	});

	test('a card opens a preview with the keyboard; Escape, the cross, Close and the backdrop close it and the focus comes back', async ({ app }) => {
		await go(app, '/templates');
		const open = templateCard(app, 'Meeting notes').getByTestId('preview-template');
		await open.focus();
		await app.keyboard.press('Enter');
		const dialog = app.getByTestId('template-preview-dialog');
		await expect(dialog).toBeVisible();
		await expect(app.getByRole('dialog')).toHaveAccessibleName('Meeting notes');
		const body = app.getByTestId('template-preview-body');
		await expect(body).toContainText('Agenda');
		await expect(body).toContainText('Action items');
		expect(await dialog.evaluate((d) => d.contains(document.activeElement)), 'the focus is inside the dialog').toBe(true);
		await app.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
		await expect(open).toBeFocused();

		await open.click();
		await app.getByTestId('preview-close').click();
		await expect(dialog).toBeHidden();
		await open.click();
		await app.getByTestId('preview-cancel').click();
		await expect(dialog).toBeHidden();
		await open.click();
		await app.getByLabel('Close preview').first().click({ position: { x: 4, y: 4 } }); // the backdrop
		await expect(dialog).toBeHidden();
	});

	test('the preview of a database shows its columns and sample rows; a preview is only text, nothing in it can be used', async ({ app }) => {
		await go(app, '/templates');
		await templateCard(app, 'Task tracker').getByTestId('preview-template').click();
		const body = app.getByTestId('template-preview-body');
		for (const t of ['Task', 'Status', 'Due', 'Priority', 'To do', 'In progress', 'Done', 'sample rows']) await expect(body).toContainText(t);
		await expect(body.locator('input, textarea, select, button, a, [contenteditable], img, iframe, script')).toHaveCount(0);
		await app.keyboard.press('Escape');
		await templateCard(app, 'Meeting notes').getByTestId('preview-template').click();
		await expect(app.getByTestId('template-preview-body').locator('input, textarea, select, button, a, [contenteditable], img, iframe, script')).toHaveCount(0);
	});

	test('"Use template" on a card creates the page, opens it, and lists it in the sidebar; the template is unchanged', async ({ app }) => {
		await go(app, '/templates');
		await templateCard(app, 'Decision log').getByTestId('use-template').click();
		const id = track(me, { id: await openedPageId(app) }).id;
		await expect(app.getByTestId('title')).toHaveValue('Decision log');
		await expect(app.locator('.tiptap')).toContainText('Log');
		const expected = (await templateOf(me, 'builtin-decision-log')).payload;
		const page = await get(me, id);
		expect(page).toMatchObject({ kind: 'doc', title: 'Decision log', icon: expected.icon, parent_id: null });
		expect(page.content).toEqual(expected.content);
		await expect(app.getByTestId('tree').getByText('Decision log').first()).toBeVisible();
	});

	test('"Use template" in the preview works the same, for a database too', async ({ app }) => {
		await go(app, '/templates');
		await templateCard(app, 'Task tracker').getByTestId('preview-template').click();
		await app.getByTestId('preview-use').click();
		const id = track(me, { id: await openedPageId(app) }).id;
		const page = await get(me, id);
		expect(page).toMatchObject({ kind: 'database', title: (await templateOf(me, 'builtin-task-tracker')).payload.title }); // the page is named by the template's own title ("Tasks"), not the card's name
		expect((await rowsOf(me, id)).length).toBe(6);
		await expect(app.getByTestId('title')).toHaveValue(page.title);
	});

	test('opened with ?parent=, the new page is created inside that document; a bad ?parent is ignored', async ({ app }) => {
		const parent = track(me, await create(me, { kind: 'doc', title: uniq('Holder') }));
		await go(app, `/templates?parent=${parent.id}`);
		await expect(app.getByTestId('template-parent-note')).toContainText(parent.title);
		await templateCard(app, 'Reading list').getByTestId('use-template').click();
		const id = track(me, { id: await openedPageId(app) }).id;
		expect((await get(me, id)).parent_id).toBe(parent.id);
		await go(app, '/templates?parent=not-an-id');
		await expect(app.getByTestId('template-parent-note')).toHaveCount(0);
		await go(app, `/templates?parent=${'0'.repeat(8)}-0000-4000-8000-${'0'.repeat(12)}`);
		await expect(app.getByTestId('template-card').first()).toBeVisible();
	});

	test('a failure is said in words, the screen stays where it is and the button works again', async ({ app }) => {
		await app.route('**/api/templates/*/use', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Internal Error' }) }));
		await go(app, '/templates');
		await templateCard(app, 'Weekly plan').getByTestId('use-template').click();
		await expect(app.getByTestId('template-error')).toContainText('Could not use “Weekly plan”');
		await expect(app).toHaveURL(/\/templates$/);
		await expect(templateCard(app, 'Weekly plan').getByTestId('use-template')).toBeEnabled();
	});

	test('"Save a page as template": search, pick, name, save; it is under My templates after a reload, can be previewed and used, and is deleted only after a question', async ({ app }) => {
		test.setTimeout(90_000);
		const u = uniq('Saved');
		const content = doc({ type: 'heading', attrs: { level: 2 }, content: [text(`Plan ${u}`)] }, para(text(`Body ${u}`)));
		const src = track(me, await create(me, { kind: 'doc', title: `Source ${u}`, icon: '🎯' }));
		await patch(me, src.id, { content });
		await go(app, '/templates');
		await app.getByTestId('save-as-template').click();
		const dialog = app.getByTestId('save-template-dialog');
		await expect(dialog).toBeVisible();
		await expect(app.getByTestId('template-page-search')).toBeFocused();
		await expect(app.getByTestId('save-template-confirm')).toBeDisabled();
		await app.getByTestId('template-page-search').fill(`Source ${u}`);
		const options = app.getByTestId('template-page-option');
		await expect(options).toHaveCount(1);
		await expect(app.getByTestId('template-name')).toHaveCount(0); // nothing picked yet
		await options.check();
		await expect(app.getByTestId('template-name')).toHaveValue(`Source ${u}`); // the page title is the default name
		await app.getByTestId('template-name').fill(`My plan ${u}`);
		await app.getByTestId('template-description').fill('Kept for later');
		await expect(app.getByTestId('save-template-confirm')).toBeEnabled();
		await app.getByTestId('save-template-confirm').click();
		await expect(dialog).toBeHidden();
		await expect(app.getByTestId('template-note')).toContainText(`Saved “My plan ${u}” as a template.`);
		const saved = (await listTemplates(me)).mine.find((t) => t.name === `My plan ${u}`);
		expect(saved, 'saved on the server').toBeDefined();
		trackTemplate(me, saved!);
		expect(saved).toMatchObject({ kind: 'doc', description: 'Kept for later', icon: '🎯' });

		const mine = app.getByTestId('my-templates').getByTestId('template-card').filter({ hasText: `My plan ${u}` });
		await expect(mine).toHaveCount(1);
		await expect(mine.getByTestId('template-description-text')).toHaveText('Kept for later');
		await expect(mine.getByTestId('template-kind')).toHaveText('Document');
		await expect(app.getByTestId('no-my-templates')).toHaveCount(0);
		await reload(app);
		await expect(mine).toHaveCount(1); // read from the server again

		await mine.getByTestId('preview-template').click(); // my templates load their snapshot when asked
		await expect(app.getByTestId('template-preview-body')).toContainText(`Body ${u}`);
		await app.getByTestId('preview-cancel').click();

		await mine.getByTestId('use-template').click();
		const id = track(me, { id: await openedPageId(app) }).id;
		await expect(app.getByTestId('title')).toHaveValue(`Source ${u}`);
		expect((await get(me, id)).content).toEqual(content);

		await go(app, '/templates');
		await mine.getByTestId('delete-template').click();
		const confirm = app.getByTestId('confirm-dialog');
		await expect(confirm).toContainText(`My plan ${u}`);
		await app.getByTestId('confirm-cancel').click();
		await expect(confirm).toBeHidden();
		await expect(mine).toHaveCount(1);
		expect((await listTemplates(me)).mine.some((t) => t.id === saved!.id), 'cancelling deletes nothing').toBe(true);
		await mine.getByTestId('delete-template').click();
		await app.keyboard.press('Escape');
		await expect(confirm).toBeHidden();
		await expect(mine).toHaveCount(1);
		await mine.getByTestId('delete-template').click();
		await app.getByTestId('confirm-ok').click();
		await expect(mine).toHaveCount(0);
		await expect(app.getByTestId('template-note')).toContainText(`Deleted the template “My plan ${u}”`);
		expect((await listTemplates(me)).mine.some((t) => t.id === saved!.id)).toBe(false);
		expect((await get(me, id)).trashed_at, 'pages made from it stay').toBeNull();
	});

	test('the save dialog: Escape and Cancel close it, a search with no match says so, and a refusal from the server is shown without closing it', async ({ app }) => {
		const src = track(me, await create(me, { kind: 'doc', title: uniq('Refused') }));
		await go(app, '/templates');
		const open = app.getByTestId('save-as-template');
		await open.click();
		await expect(app.getByTestId('save-template-dialog')).toBeVisible();
		await app.keyboard.press('Escape');
		await expect(app.getByTestId('save-template-dialog')).toBeHidden();
		await expect(open).toBeFocused();

		await open.click();
		await app.getByTestId('template-page-search').fill('zzzz no page has this title');
		await expect(app.getByTestId('template-page-none')).toHaveText('No page matches.');
		await app.getByTestId('save-template-cancel').click();
		await expect(app.getByTestId('save-template-dialog')).toBeHidden();

		await app.route('**/api/templates', (route) => (route.request().method() === 'POST' ? route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ message: 'You can keep up to 50 templates. Delete one first.' }) }) : route.fallback()));
		await open.click();
		await app.getByTestId('template-page-search').fill(src.title);
		await app.getByTestId('template-page-option').check();
		await app.getByTestId('save-template-confirm').click();
		await expect(app.getByTestId('save-template-error')).toHaveText('You can keep up to 50 templates. Delete one first.');
		await expect(app.getByTestId('save-template-dialog')).toBeVisible();
		await expect(app.getByTestId('save-template-confirm')).toBeEnabled();
	});

	test('the templates of one account are not shown to another', async ({ app, browser }) => {
		const u = uniq('Hidden');
		const theirs = track(other, await create(other, { kind: 'doc', title: `Theirs ${u}` }));
		trackTemplate(other, await saveTemplate(other, { page_id: theirs.id, name: `Their template ${u}` }));
		await go(app, '/templates');
		await expect(app.getByTestId('template-card').first()).toBeVisible();
		await expect(app.getByText(`Their template ${u}`)).toHaveCount(0);
		const o = await openAs(browser, OTHER, 'light');
		try {
			await go(o.page, '/templates');
			await expect(o.page.getByTestId('my-templates').getByTestId('template-card').filter({ hasText: `Their template ${u}` })).toHaveCount(1);
		} finally {
			expect(o.problems).toEqual([]);
			await o.close();
		}
	});

	test('on a phone: one column, no sideways scrolling, and the dialogs fit the screen', async ({ app }) => {
		await app.setViewportSize({ width: 375, height: 800 });
		await go(app, '/templates');
		const cards = app.getByTestId('builtin-templates').getByTestId('template-card');
		await expect(cards).toHaveCount(12);
		expect(await fitsWidth(app)).toBe(true);
		const a = (await cards.nth(0).boundingBox())!;
		const b = (await cards.nth(1).boundingBox())!;
		expect(b.y, 'cards are stacked').toBeGreaterThan(a.y + a.height - 2);
		expect(Math.abs(a.x - b.x)).toBeLessThan(2);
		expect(a.x + a.width).toBeLessThanOrEqual(375);

		for (const open of [() => templateCard(app, 'Task tracker').getByTestId('preview-template').click(), () => templateCard(app, 'Project brief').getByTestId('preview-template').click(), () => app.getByTestId('save-as-template').click()]) {
			await open();
			const box = (await app.getByRole('dialog').boundingBox())!;
			expect(box.x).toBeGreaterThanOrEqual(0);
			expect(box.x + box.width).toBeLessThanOrEqual(375);
			expect(box.y + box.height).toBeLessThanOrEqual(800);
			expect(await fitsWidth(app)).toBe(true);
			await app.keyboard.press('Escape');
			await expect(app.getByRole('dialog')).toHaveCount(0);
		}
	});

	for (const scheme of ['dark', 'light'] as const) {
		test.describe(`${scheme} mode`, () => {
			test.use({ colorScheme: scheme });

			test('the gallery, both kinds of preview, the save dialog and the delete question are readable', async ({ app }) => {
				test.setTimeout(90_000);
				const u = uniq('Contrast');
				const src = track(me, await create(me, { kind: 'doc', title: `Source ${u}` }));
				trackTemplate(me, await saveTemplate(me, { page_id: src.id, name: `Mine ${u}`, description: 'A template for the contrast check' }));
				await go(app, '/templates');
				await expect(app.getByTestId('template-card').first()).toBeVisible();
				await expectAllReadable(app, scheme, 40);

				await templateCard(app, 'Meeting notes').getByTestId('preview-template').click();
				await expect(app.getByTestId('template-preview-body')).toContainText('Agenda');
				await expectAllReadable(app, scheme, 40);
				await app.keyboard.press('Escape');

				await templateCard(app, 'Task tracker').getByTestId('preview-template').click();
				await expect(app.getByTestId('template-preview-body')).toContainText('In progress');
				await expectAllReadable(app, scheme, 40);
				await app.keyboard.press('Escape');

				await app.getByTestId('save-as-template').click();
				await app.getByTestId('template-page-search').fill(`Source ${u}`);
				await app.getByTestId('template-page-option').check();
				await expect(app.getByTestId('template-name')).toBeVisible();
				await expectAllReadable(app, scheme, 40);
				await app.keyboard.press('Escape');

				await app.getByTestId('my-templates').getByTestId('template-card').filter({ hasText: `Mine ${u}` }).getByTestId('delete-template').click();
				await expect(app.getByTestId('confirm-dialog')).toBeVisible();
				await expectAllReadable(app, scheme, 40);
				await app.getByTestId('confirm-cancel').click();
			});
		});
	}
});

// ---------------------------------------------------------------------------------------------- browser: Trash

test.describe('trash screen: details and "Restore all"', () => {
	const trashedDoc = async (title: string) => {
		const p = track(me, await create(me, { kind: 'doc', title }));
		await trash(me, p.id);
		return p;
	};
	const inTrash = async (id: string) => ((await (await me.get('/api/pages?trash=1')).json()) as { id: string }[]).some((p) => p.id === id);

	test('each row says when it was deleted and what it holds; the summary counts items and pages; Restore still works', async ({ app }) => {
		const u = uniq('Sizes');
		const parent = track(me, await create(me, { kind: 'doc', title: `Parent ${u}` }));
		const c1 = await create(me, { kind: 'doc', title: `C1 ${u}`, parent_id: parent.id });
		await create(me, { kind: 'doc', title: `C2 ${u}`, parent_id: parent.id });
		await create(me, { kind: 'doc', title: `G ${u}`, parent_id: c1.id });
		await trash(me, parent.id);
		const db = track(me, await create(me, { kind: 'database', title: `Table ${u}` }));
		await addRow(me, db.id, { title: 'a' });
		await addRow(me, db.id, { title: 'b' });
		await trash(me, db.id);
		const empty = track(me, await create(me, { kind: 'database', title: `Empty ${u}` }));
		await trash(me, empty.id);
		const lone = await trashedDoc(`Lone ${u}`);

		await go(app, '/trash');
		const row = (t: string) => app.getByTestId('trash-list').locator('li').filter({ hasText: t });
		await expect(row(`Parent ${u}`).getByTestId('trash-size')).toHaveText('Document · 4 pages');
		await expect(row(`Table ${u}`).getByTestId('trash-size')).toHaveText('Database · 2 rows');
		await expect(row(`Empty ${u}`).getByTestId('trash-size')).toHaveText('Database · no rows');
		await expect(row(`Lone ${u}`).getByTestId('trash-size')).toHaveText('Document');
		await expect(row(`C1 ${u}`), 'pages that went with their parent are not rows of their own').toHaveCount(0);
		await expect(row(`Lone ${u}`).getByTestId('trashed-at')).toHaveText(/^Deleted (just now|\d+ minutes? ago)$/);
		await expect(row(`Lone ${u}`).getByTestId('trashed-at')).toHaveAttribute('title', /\d/);
		await expect(app.getByTestId('trash-summary')).toHaveText(/^[\d,]+ items? · [\d,]+ pages? in total\./);
		await expect(app.getByTestId('trash-empty')).toHaveCount(0);
		await expect(app.getByTestId('restore-all')).toBeVisible();
		await expect(app.getByTestId('empty-trash')).toBeVisible();

		await row(`Lone ${u}`).getByTestId('restore').click();
		await expect(row(`Lone ${u}`)).toHaveCount(0, { timeout: 20_000 }); // a big account: the page list and the trash list are both read after the click
		expect((await get(me, lone.id)).trashed_at).toBeNull();
	});

	test('"Restore all" asks in the app\u2019s own dialog; Cancel and Escape change nothing; Confirm sends exactly one request and says what came back', async ({ app }) => {
		const title = uniq('Keep me');
		const p = await trashedDoc(title);
		const native: string[] = [];
		app.on('dialog', (d) => native.push(d.message()));
		// Restoring the developer\u2019s whole trash for real is not something a test may do: the confirm step is answered by a stand-in.
		const posts: string[] = [];
		await app.route('**/api/trash/restore-all', async (route) => {
			posts.push(route.request().method());
			await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ restored: 3, items: 2 }) });
		});
		await go(app, '/trash');
		await expect(app.getByTestId('trash-list').locator('li').filter({ hasText: title })).toHaveCount(1);

		await app.getByTestId('restore-all').click();
		const dialog = app.getByTestId('trash-dialog');
		await expect(dialog).toBeVisible();
		await expect(dialog).toContainText('Restore everything?');
		await expect(dialog).toContainText(/All [\d,]+ pages? in the trash/);
		await expect(app.getByTestId('trash-dialog-confirm')).toHaveText('Restore all');
		await expect(app.getByTestId('trash-dialog-confirm'), 'a safe action does not look dangerous').not.toHaveClass(/bg-red/);
		await app.getByTestId('trash-dialog-cancel').click();
		await expect(dialog).toBeHidden();
		await app.getByTestId('restore-all').click();
		await app.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
		expect(posts).toEqual([]);

		await app.getByTestId('restore-all').click();
		await app.getByTestId('trash-dialog-confirm').click();
		await expect(dialog).toBeHidden();
		await expect.poll(() => posts).toEqual(['POST']);
		await expect(app.getByTestId('restore-all-result')).toHaveText('Restored 3 pages from 2 items.');
		expect(await inTrash(p.id), 'the stand-in did not restore anything').toBe(true);
		expect(native, 'the browser\u2019s own confirm() was never used').toEqual([]);

		// "Empty trash" still has its red confirm button
		await app.getByTestId('empty-trash').click();
		await expect(app.getByTestId('trash-dialog-confirm')).toHaveClass(/bg-red/);
		await app.getByTestId('trash-dialog-cancel').click();
	});

	test('a refusal from the server is shown in words and the list stays as it was', async ({ app }) => {
		const p = await trashedDoc(uniq('Still here'));
		await app.route('**/api/trash/restore-all', (route) => route.fulfill({ status: 413, contentType: 'application/json', body: JSON.stringify({ message: 'The trash holds 700 pages; "Restore all" handles up to 500 at a time. Restore or delete some of them first.' }) }));
		await go(app, '/trash');
		await app.getByTestId('restore-all').click();
		await app.getByTestId('trash-dialog-confirm').click();
		await expect(app.getByTestId('trash-error')).toContainText('handles up to 500 at a time');
		await expect(app.getByTestId('restore-all-result')).toHaveCount(0);
		await expect(app.getByTestId('restore-all')).toBeEnabled();
		expect(await inTrash(p.id)).toBe(true);
	});

	test('Restore all on a real trash (the second account): everything comes back, then the screen says "Trash is empty"', async ({ browser }) => {
		test.setTimeout(90_000);
		await startWithEmptyTrash(other);
		const u = uniq('RA');
		const a = track(other, await create(other, { kind: 'doc', title: `First ${u}` }));
		const child = await create(other, { kind: 'doc', title: `Child ${u}`, parent_id: a.id });
		const b = track(other, await create(other, { kind: 'database', title: `Second ${u}` }));
		await addRow(other, b.id, { title: 'row' });
		await trash(other, a.id);
		await trash(other, b.id);
		const o = await openAs(browser, OTHER, 'light');
		try {
			await go(o.page, '/trash');
			await expect(o.page.getByTestId('trash-list').locator('li')).toHaveCount(2);
			await expect(o.page.getByTestId('trash-summary')).toContainText('2 items · 3 pages in total');
			await o.page.getByTestId('restore-all').click();
			await expect(o.page.getByTestId('trash-dialog')).toContainText('All 3 pages in the trash (2 items)');
			await o.page.getByTestId('trash-dialog-confirm').click();
			await expect(o.page.getByTestId('restore-all-result')).toHaveText('Restored 3 pages from 2 items.');
			await expect(o.page.getByTestId('trash-empty')).toContainText('Trash is empty');
			await expect(o.page.getByTestId('trash-summary')).toHaveText('Nothing here.');
			await expect(o.page.getByTestId('restore-all')).toHaveCount(0);
			await expect(o.page.getByTestId('empty-trash')).toHaveCount(0);
			for (const p of [a, child, b]) expect((await get(other, p.id)).trashed_at, p.title).toBeNull();
			expect((await get(other, child.id)).parent_id).toBe(a.id);
			await expect(o.page.getByTestId('tree').getByText(`First ${u}`).first()).toBeVisible(); // back in the sidebar
			await reload(o.page);
			await expect(o.page.getByTestId('trash-empty')).toBeVisible();
		} finally {
			expect(o.problems, 'browser errors').toEqual([]);
			await o.close();
		}
	});

	test('on a phone: the buttons wrap, long titles are cut, nothing scrolls sideways, and the dialog fits', async ({ app }) => {
		const p = await trashedDoc('x'.repeat(120));
		void p;
		await app.setViewportSize({ width: 375, height: 800 });
		await go(app, '/trash');
		await expect(app.getByTestId('trash-list').locator('li').first()).toBeVisible();
		expect(await fitsWidth(app)).toBe(true);
		for (const id of ['restore-all', 'empty-trash']) {
			const box = (await app.getByTestId(id).boundingBox())!;
			expect(box.x, id).toBeGreaterThanOrEqual(0);
			expect(box.x + box.width, id).toBeLessThanOrEqual(375);
		}
		const row = app.getByTestId('trash-list').locator('li').first();
		for (const id of ['restore', 'delete-forever']) {
			const box = (await row.getByTestId(id).boundingBox())!;
			expect(box.x + box.width, id).toBeLessThanOrEqual(375);
		}
		await app.getByTestId('restore-all').click();
		const box = (await app.getByTestId('trash-dialog').boundingBox())!;
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.x + box.width).toBeLessThanOrEqual(375);
		await app.getByTestId('trash-dialog-cancel').click();
	});

	for (const scheme of ['dark', 'light'] as const) {
		test.describe(`${scheme} mode`, () => {
			test.use({ colorScheme: scheme });

			test('the rows, the Restore all dialog and the empty state are readable', async ({ app, browser }) => {
				test.setTimeout(90_000);
				const title = uniq('Readable');
				await trashedDoc(title);
				await go(app, '/trash');
				await expect(app.getByTestId('trash-list').locator('li').filter({ hasText: title })).toHaveCount(1);
				await expectAllReadable(app, scheme);
				await app.getByTestId('restore-all').click();
				await expect(app.getByTestId('trash-dialog')).toBeVisible();
				await expectAllReadable(app, scheme);
				await app.getByTestId('trash-dialog-cancel').click();
				await app.getByTestId('empty-trash').click();
				await expect(app.getByTestId('trash-dialog')).toBeVisible();
				await expectAllReadable(app, scheme);
				await app.getByTestId('trash-dialog-cancel').click();

				await startWithEmptyTrash(other);
				const o = await openAs(browser, OTHER, scheme);
				try {
					await go(o.page, '/trash');
					await expect(o.page.getByTestId('trash-empty')).toBeVisible();
					await expectAllReadable(o.page, scheme, 3);
				} finally {
					expect(o.problems, 'browser errors').toEqual([]);
					await o.close();
				}
			});
		});
	}
});

// ---------------------------------------------------------------------------------------------- browser: Settings

test.describe('settings: download everything, .txt and several files', () => {
	test('"Download everything" saves a ZIP with the account\u2019s own pages and says what it is downloading (second account)', async ({ browser }) => {
		test.setTimeout(90_000);
		const u = uniq('Everything');
		const d = track(other, await create(other, { kind: 'doc', title: `Doc ${u}` }));
		await patch(other, d.id, { content: doc(para(text(`ZIP body ${u}`))) });
		const o = await openAs(browser, OTHER, 'light');
		try {
			await go(o.page, '/settings');
			await expect(o.page.getByTestId('export-section')).toContainText('Download everything');
			const [download] = await Promise.all([o.page.waitForEvent('download'), o.page.getByTestId('download-everything').click()]);
			expect(download.suggestedFilename()).toMatch(/-everything-\d{4}-\d{2}-\d{2}\.zip$/);
			await expect(o.page.getByTestId('download-everything-note')).toContainText(/Downloading [\d,]+ pages? and [\d,]+ images?/);
			await expect(o.page.getByTestId('download-everything-error')).toHaveCount(0);
			const zip = new Uint8Array(readFileSync((await download.path())!));
			const entries = readZipDirectory(zip);
			const name = entries.find((e) => e.name === `Doc ${u}.md`);
			expect(name, 'the page is in the ZIP').toBeDefined();
			expect(new TextDecoder().decode(readZipEntry(zip, name!))).toContain(`ZIP body ${u}`);
			await expect(o.page).toHaveURL(/\/settings$/); // a download, not a navigation
			await expect(o.page.getByTestId('download-everything')).toBeEnabled();
		} finally {
			expect(o.problems, 'browser errors').toEqual([]);
			await o.close();
		}
	});

	test('a download that would be too big is explained in words, and nothing is downloaded', async ({ app }) => {
		await app.route('**/api/export/zip?check=1', (route) => route.fulfill({ status: 413, contentType: 'application/json', body: JSON.stringify({ message: TOO_BIG_MESSAGE }) }));
		let downloads = 0;
		app.on('download', () => downloads++);
		await go(app, '/settings');
		await app.getByTestId('download-everything').click();
		await expect(app.getByTestId('download-everything-error')).toHaveText(TOO_BIG_MESSAGE);
		await expect(app.getByTestId('download-everything-note')).toHaveCount(0);
		await expect(app.getByTestId('download-everything')).toBeEnabled();
		await app.waitForTimeout(300);
		expect(downloads).toBe(0);
	});

	test('the Export section keeps its backup button and the note that images are not inside the JSON file', async ({ app }) => {
		await go(app, '/settings');
		await expect(app.getByTestId('download-backup')).toBeVisible();
		await expect(app.getByTestId('download-everything')).toBeVisible();
		await expect(app.getByTestId('export-section')).toContainText('images themselves are not inside the file');
		await expect(app.getByTestId('export-section')).toContainText('1,000 files and 50 MB');
	});

	test('the document picker also takes a .txt file: paragraphs, nothing read as Markdown, and it opens', async ({ app }) => {
		const u = uniq('notes');
		await go(app, '/settings');
		await app.getByTestId('import-markdown').setInputFiles({ name: `${u}.txt`, mimeType: 'text/plain', buffer: Buffer.from('# first line\n**not bold**\n\nsecond paragraph') });
		await expect(app.getByTestId('import-markdown-result')).toContainText(`Imported “${u}”`);
		await app.getByTestId('import-markdown-link').click();
		const id = track(me, { id: await openedPageId(app) }).id;
		await expect(app.getByTestId('title')).toHaveValue(u);
		await expect(app.locator('.tiptap')).toContainText('# first line');
		await expect(app.locator('.tiptap')).toContainText('**not bold**');
		expect((await get(me, id)).content.content.map((n: { type: string }) => n.type)).toEqual(['paragraph', 'paragraph']);
	});

	test('several files at once: each one gets its own result, unsupported and empty ones are explained, and the rest still import', async ({ app }) => {
		test.setTimeout(90_000);
		const u = uniq('multi');
		await go(app, '/settings');
		await app.getByTestId('import-files').setInputFiles([
			{ name: `Alpha ${u}.md`, mimeType: 'text/markdown', buffer: Buffer.from(`# Alpha heading ${u}\n\nbody text`) },
			{ name: `Beta ${u}.txt`, mimeType: 'text/plain', buffer: Buffer.from('line one\nline two\n\nsecond paragraph') },
			{ name: `Gamma ${u}.csv`, mimeType: 'text/csv', buffer: Buffer.from('Name,Qty\nx,1\ny,2\n') },
			{ name: `Delta ${u}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') },
			{ name: `Empty ${u}.txt`, mimeType: 'text/plain', buffer: Buffer.from('') }
		]);
		const results = app.getByTestId('import-file-result');
		await expect(results).toHaveCount(5, { timeout: 30_000 });
		await expect(app.getByTestId('import-files-progress')).toHaveCount(0);
		const ids = await trackImported(app);
		expect(ids.filter(Boolean)).toHaveLength(3);
		const expected = ['ok', 'ok', 'ok', 'error', 'error'];
		for (let i = 0; i < 5; i++) await expect(results.nth(i)).toHaveAttribute('data-status', expected[i]!);
		await expect(results.nth(0)).toContainText(`Alpha ${u}.md`);
		await expect(results.nth(0)).toContainText(`Imported “Alpha heading ${u}”`);
		await expect(results.nth(1)).toContainText(`Imported “Beta ${u}” (document).`);
		await expect(results.nth(2)).toContainText(`Imported “Gamma ${u}” (2 rows, 2 columns).`);
		await expect(results.nth(3).getByTestId('import-file-error')).toContainText('This type of file cannot be imported');
		await expect(results.nth(4).getByTestId('import-file-error')).toHaveText(/empty/i);
		await expect(app.getByTestId('import-file-link')).toHaveCount(3);

		const [alpha, beta, gamma] = await Promise.all(ids.map((id) => get(me, id)));
		expect(alpha).toMatchObject({ kind: 'doc', title: `Alpha heading ${u}` });
		expect(beta).toMatchObject({ kind: 'doc', title: `Beta ${u}` });
		expect(beta!.content).toEqual(doc(para(text('line one'), { type: 'hardBreak' }, text('line two')), para(text('second paragraph'))));
		expect(gamma).toMatchObject({ kind: 'database', title: `Gamma ${u}` });
		expect((await rowsOf(me, ids[2]!)).map((r) => r.props.title)).toEqual(['x', 'y']);

		// the links open the pages
		await results.nth(1).getByTestId('import-file-link').click();
		await expect(app).toHaveURL(new RegExp(`/p/${ids[1]}$`));
		await expect(app.getByTestId('title')).toHaveValue(`Beta ${u}`);
	});

	test('more than 20 files are refused before anything is sent; a file over 2 MB is refused on its own; the others import', async ({ app }) => {
		test.setTimeout(90_000);
		const posts: string[] = [];
		app.on('request', (r) => {
			if (r.method() === 'POST' && r.url().includes('/api/import/')) posts.push(r.url());
		});
		await go(app, '/settings');
		const many = Array.from({ length: 21 }, (_, i) => ({ name: `f${i}.txt`, mimeType: 'text/plain', buffer: Buffer.from(`file ${i}`) }));
		await app.getByTestId('import-files').setInputFiles(many);
		await expect(app.getByTestId('import-files-error')).toHaveText('You picked 21 files; up to 20 can be imported at once.');
		await expect(app.getByTestId('import-file-result')).toHaveCount(0);
		await app.waitForTimeout(300);
		expect(posts, 'nothing was sent').toEqual([]);

		const u = uniq('limits');
		await app.getByTestId('import-files').setInputFiles([
			{ name: `ok ${u}.md`, mimeType: 'text/markdown', buffer: Buffer.from('# fine') },
			{ name: `big ${u}.md`, mimeType: 'text/markdown', buffer: Buffer.alloc(2_100_000, 97) },
			{ name: `ok ${u}.txt`, mimeType: 'text/plain', buffer: Buffer.from('fine too') }
		]);
		const results = app.getByTestId('import-file-result');
		await expect(results).toHaveCount(3);
		await expect(app.getByTestId('import-files-error'), 'the earlier refusal is gone').toHaveCount(0);
		await trackImported(app);
		await expect(results.nth(0)).toHaveAttribute('data-status', 'ok');
		await expect(results.nth(1)).toHaveAttribute('data-status', 'error');
		await expect(results.nth(1).getByTestId('import-file-error')).toContainText('the limit is 2 MB');
		await expect(results.nth(2)).toHaveAttribute('data-status', 'ok');
		expect(posts.length, 'the big file was never sent').toBe(2);
	});

	test('a failing file does not stop the ones after it', async ({ app }) => {
		const u = uniq('flaky');
		let n = 0;
		await app.route('**/api/import/markdown', (route) => (++n === 1 ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Internal Error' }) }) : route.fallback()));
		await go(app, '/settings');
		await app.getByTestId('import-files').setInputFiles([
			{ name: `one ${u}.md`, mimeType: 'text/markdown', buffer: Buffer.from('# one') },
			{ name: `two ${u}.md`, mimeType: 'text/markdown', buffer: Buffer.from('# two') }
		]);
		const results = app.getByTestId('import-file-result');
		await expect(results).toHaveCount(2);
		await trackImported(app);
		await expect(results.nth(0)).toHaveAttribute('data-status', 'error');
		await expect(results.nth(1)).toHaveAttribute('data-status', 'ok');
	});

	test('on a phone: the export buttons and the results list fit, nothing scrolls sideways', async ({ app }) => {
		await app.setViewportSize({ width: 375, height: 800 });
		await app.route('**/api/export/zip?check=1', (route) => route.fulfill({ status: 413, contentType: 'application/json', body: JSON.stringify({ message: TOO_BIG_MESSAGE }) }));
		await go(app, '/settings');
		await app.getByTestId('download-everything').click();
		await expect(app.getByTestId('download-everything-error')).toBeVisible();
		await app.getByTestId('import-files').setInputFiles([
			{ name: `${'long-name-'.repeat(8)}.md`, mimeType: 'text/markdown', buffer: Buffer.from('# long') },
			{ name: 'unsupported.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') }
		]);
		await expect(app.getByTestId('import-file-result')).toHaveCount(2);
		await trackImported(app);
		expect(await fitsWidth(app)).toBe(true);
		for (const id of ['download-backup', 'download-everything']) {
			const box = (await app.getByTestId(id).boundingBox())!;
			expect(box.x + box.width, id).toBeLessThanOrEqual(375);
		}
	});

	for (const scheme of ['dark', 'light'] as const) {
		test.describe(`${scheme} mode`, () => {
			test.use({ colorScheme: scheme });

			test('the new buttons, the several-files list and the download error are readable', async ({ app }) => {
				test.setTimeout(90_000);
				await app.route('**/api/export/zip?check=1', (route) => route.fulfill({ status: 413, contentType: 'application/json', body: JSON.stringify({ message: TOO_BIG_MESSAGE }) }));
				await go(app, '/settings');
				await app.getByTestId('download-everything').click();
				await expect(app.getByTestId('download-everything-error')).toBeVisible();
				await app.getByTestId('import-files').setInputFiles([
					{ name: `ok ${uniq('c')}.md`, mimeType: 'text/markdown', buffer: Buffer.from('# fine\n\nbody') },
					{ name: 'unsupported.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') }
				]);
				await expect(app.getByTestId('import-file-result')).toHaveCount(2);
				await trackImported(app);
				await expectAllReadable(app, scheme, 20);
			});
		});
	}
});
