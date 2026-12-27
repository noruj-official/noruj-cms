import { readFileSync } from 'node:fs';
import type { APIRequestContext, Page } from '@playwright/test';
import { expectReadable, expectTextReadable } from './contrast';
import { expect, go, reload, test } from './fixtures';
import { ME, OTHER, PNG_1PX, signedIn, uniq } from './helpers';

let me: APIRequestContext;
let other: APIRequestContext;
const made: string[] = [];
const madeOther: string[] = [];
const madeTemplates: string[] = [];

test.beforeAll(async () => {
	me = await signedIn(ME);
	other = await signedIn(OTHER);
});
test.afterAll(async () => {
	for (const id of made) {
		await me.delete(`/api/pages/${id}`).catch(() => {});
		await me.delete(`/api/pages/${id}?permanent=1`).catch(() => {});
	}
	for (const id of madeOther) {
		await other.delete(`/api/pages/${id}`).catch(() => {});
		await other.delete(`/api/pages/${id}?permanent=1`).catch(() => {});
	}
	for (const id of madeTemplates) {
		await me.delete(`/api/templates/${id}`).catch(() => {});
	}
	await me.dispose();
	await other.dispose();
});

async function ok<T = unknown>(r: { status(): number; text(): Promise<string>; json(): Promise<unknown> }, expected = [200, 201]): Promise<T> {
	expect(expected, `${r.status()} ${await r.text()}`).toContain(r.status());
	return (r.status() === 204 ? undefined : await r.json()) as T;
}

type Json = Record<string, unknown>;
type ServerRow = { id: string; props: Record<string, unknown>; icon: string | null; cover: string | null; content?: unknown; position: number; created_at: number; updated_at: number };
type Schema = { properties: { id: string; name: string; type: string; options?: { id: string; name: string; color: string }[] }[]; views: Json[] };
const TABLE = { id: 'v1', type: 'table', name: 'Table' };

/** A database with the given properties (after the title), rows and views. A relation whose databaseId is "self" points at this database. */
async function makeDb(ctx: APIRequestContext, bag: string[], props: Json[], rows: Json[] = [], views: Json[] = [TABLE]) {
	const db = await ok<{ id: string; title: string }>(await ctx.post('/api/pages', { data: { kind: 'database', title: uniq('Port') } }));
	bag.push(db.id);
	const own = props.map((p) => ((p.config as Json | undefined)?.databaseId === 'self' ? { ...p, config: { ...(p.config as Json), databaseId: db.id } } : p));
	await ok(await ctx.patch(`/api/pages/${db.id}`, { data: { schema: { properties: [{ id: 'title', name: 'Name', type: 'title' }, ...own], views } } }));
	const ids: string[] = [];
	for (const r of rows) ids.push((await ok<{ id: string }>(await ctx.post(`/api/pages/${db.id}/rows`, { data: { props: r } }))).id);
	return { dbId: db.id, title: db.title, ids };
}
const rowsOf = async (dbId: string, ctx = me) => ok<ServerRow[]>(await ctx.get(`/api/pages/${dbId}/rows`));
const rowOf = async (id: string, ctx = me) => ok<ServerRow>(await ctx.get(`/api/rows/${id}`));
const schemaOf = async (dbId: string, ctx = me) => (await ok<{ schema: Schema }>(await ctx.get(`/api/pages/${dbId}`))).schema;
const csv = (data: string) => ({ headers: { 'Content-Type': 'text/csv' }, data });
const upload = (name: string, content: string | Buffer, extra: Record<string, string> = {}) => ({
	multipart: { file: { name, mimeType: 'text/csv', buffer: Buffer.isBuffer(content) ? content : Buffer.from(content) }, ...extra }
});
const messageOf = async (r: { json(): Promise<unknown> }) => ((await r.json()) as { message?: string }).message ?? '';

/** A small RFC 4180 reader, written here so the test does not trust the application's own parser to check the application's own output. */
function readCsv(text: string): string[][] {
	const out: string[][] = [];
	let row: string[] = [];
	let field = '';
	let quoted = false;
	for (let i = 0; i < text.length; i++) {
		const c = text[i]!;
		if (quoted) {
			if (c !== '"') field += c;
			else if (text[i + 1] === '"') {
				field += '"';
				i++;
			} else quoted = false;
		} else if (c === '"') quoted = true;
		else if (c === ',') {
			row.push(field);
			field = '';
		} else if (c === '\r' && text[i + 1] === '\n') {
			// the \n that follows ends the record
		} else if (c === '\n') {
			row.push(field);
			out.push(row);
			row = [];
			field = '';
		} else field += c;
	}
	if (field !== '' || row.length > 0) out.push([...row, field]);
	return out;
}

async function exported(ctx: APIRequestContext, dbId: string, query = 'format=csv') {
	const r = await ctx.get(`/api/pages/${dbId}/export?${query}`);
	expect(r.status(), await r.text()).toBe(200);
	return { text: await r.text(), headers: r.headers() };
}

test.describe('CSV v2 & database templates v2', () => {
	test('CSV import infers url type and imports into an existing database with tenant isolation', async ({ app }) => {
		// 1. New DB from CSV with URL column
		const csv1 = 'Name,Website,Count\nAlpha,https://example.com,10\nBeta,mailto:hi@example.com,20\n';
		const created = await ok<{ id: string }>(await me.post('/api/import/csv?filename=links.csv', csv(csv1)));
		made.push(created.id);
		const page = await ok<{ schema: { properties: { name: string; type: string }[] } }>(await me.get(`/api/pages/${created.id}`));
		expect(page.schema.properties.find((p) => p.name === 'Website')?.type).toBe('url');
		expect(page.schema.properties.find((p) => p.name === 'Count')?.type).toBe('number');

		// 2. Tenant isolation: other user cannot import into my database
		const iso = await other.post(`/api/pages/${created.id}/import/csv?filename=more.csv`, csv('Name,Count\nEvil,99\n'));
		expect(iso.status()).toBe(404);

		// 3. Import into existing database via UI (adds new column 'Notes' + 1 row); the dialog shows what will happen first
		await go(app, `/p/${created.id}`);
		await expect(app.getByTestId('row')).toHaveCount(2);

		await app.getByTestId('db-properties').click();
		await app.getByTestId('db-import-csv-input').setInputFiles({
			name: 'extra.csv',
			mimeType: 'text/csv',
			buffer: Buffer.from('Name,Count,Notes\nGamma,30,Imported note\n')
		});
		await expect(app.getByTestId('db-import-dialog')).toBeVisible();
		await expect(app.getByTestId('row')).toHaveCount(2); // nothing is written before "Import"
		await app.getByTestId('db-import-confirm').click();
		await expect(app.getByTestId('row')).toHaveCount(3);
		await reload(app);
		await expect(app.getByTestId('row')).toHaveCount(3);
	});

	test('database template v2 preserves row icon, cover, and body content', async () => {
		const title = uniq('TplDb');
		const db = await ok<{ id: string }>(await me.post('/api/pages', { data: { kind: 'database', title } }));
		made.push(db.id);
		const uniqueBody = uniq('TplBody');
		await ok(
			await me.post(`/api/pages/${db.id}/rows`, {
				data: {
					props: { title: 'Row A' },
					icon: '🚀',
					cover: 'ocean',
					content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: uniqueBody }] }] }
				}
			})
		);

		const tpl = await ok<{ id: string }>(await me.post('/api/templates', { data: { page_id: db.id, name: uniq('MyTpl') } }));
		madeTemplates.push(tpl.id);

		const used = await ok<{ id: string }>(await me.post(`/api/templates/${tpl.id}/use`, { data: {} }));
		made.push(used.id);

		const newRows = await ok<{ id: string; icon: string | null; cover: string | null; has_content: boolean }[]>(await me.get(`/api/pages/${used.id}/rows`));
		expect(newRows).toHaveLength(1);
		expect(newRows[0]?.icon).toBe('🚀');
		expect(newRows[0]?.cover).toBe('ocean');
		expect(newRows[0]?.has_content).toBe(true);

		const full = await ok<{ content: unknown }>(await me.get(`/api/rows/${newRows[0]!.id}`));
		expect(JSON.stringify(full.content)).toContain(uniqueBody);
	});
});

test.describe('CSV export', () => {
	test('all rows and the selected view hold what the table shows, as text, in the view column order', async ({ app }) => {
		const { dbId, title, ids } = await makeDb(
			me,
			made,
			[
				{ id: 'qty', name: 'Qty', type: 'number' },
				{
					id: 'status',
					name: 'Status',
					type: 'select',
					options: [
						{ id: 'todo', name: 'To do', color: 'blue' },
						{ id: 'done', name: 'Done', color: 'green' }
					]
				},
				{
					id: 'tags',
					name: 'Tags',
					type: 'multi_select',
					options: [
						{ id: 't1', name: 'red, hot', color: 'red' },
						{ id: 't2', name: 'cold', color: 'blue' }
					]
				},
				{ id: 'when', name: 'When', type: 'date' },
				{ id: 'ok', name: 'Ok', type: 'checkbox' },
				{ id: 'site', name: 'Site', type: 'url' },
				{ id: 'todos', name: 'Todos', type: 'checklist' },
				{ id: 'made', name: 'Made', type: 'created_time' },
				{ id: 'edited', name: 'Edited', type: 'last_edited_time' },
				{ id: 'rel', name: 'Rel', type: 'relation', config: { databaseId: 'self' } },
				{ id: 'notes', name: 'Notes', type: 'text' }
			],
			[
				{
					title: 'Alpha',
					qty: 5,
					status: 'todo',
					tags: ['t1', 't2'],
					when: '2026-01-05',
					ok: true,
					site: 'https://a.test',
					todos: [
						{ id: 'i1', text: 'one', done: true },
						{ id: 'i2', text: 'two', done: false }
					],
					notes: 'plain'
				},
				{ title: 'Beta, "quoted"', qty: 20, status: 'done', notes: 'line1\nline2' },
				{ title: 'Gamma', qty: 12, notes: 'x' },
				{ title: 'Delta' }
			],
			[
				TABLE,
				{
					id: 'v2',
					type: 'table',
					name: 'Big first',
					filter: { id: 'root', op: 'and', items: [{ id: 'f1', prop: 'qty', op: 'gte', value: 10 }] },
					sorts: [{ prop: 'qty', dir: 'desc' }],
					hidden: ['notes', 'made'],
					order: ['status', 'qty']
				}
			]
		);
		await ok(await me.patch(`/api/rows/${ids[0]}`, { data: { props: { rel: [ids[1]] } } }));
		const server = await Promise.all(ids.map((id) => rowOf(id)));

		// ---- every row, every property, in schema order
		const all = await exported(me, dbId);
		expect(all.headers['content-type']).toContain('text/csv');
		expect(all.headers['content-disposition']).toContain('attachment');
		expect(all.headers['x-content-type-options']).toBe('nosniff');
		expect(decodeURIComponent(all.headers['content-disposition']!)).toContain(`${title}.csv`);
		const table = readCsv(all.text);
		expect(table[0]).toEqual(['Name', 'Qty', 'Status', 'Tags', 'When', 'Ok', 'Site', 'Todos', 'Made', 'Edited', 'Rel', 'Notes']);
		expect(table).toHaveLength(5);
		const [alpha, beta, gamma, delta] = table.slice(1) as [string[], string[], string[], string[]];
		expect(alpha.slice(0, 8)).toEqual(['Alpha', '5', 'To do', 'red, hot; cold', '2026-01-05', 'true', 'https://a.test', '[x] one\n[ ] two']);
		expect(alpha[8]).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/); // created / last edited come from the row, they are not blank
		expect(new Date(alpha[8]!).getTime()).toBe(server[0]!.created_at);
		expect(new Date(alpha[9]!).getTime()).toBe(server[0]!.updated_at);
		expect(alpha[10]).toBe('Beta, "quoted"'); // a relation exports the title of the linked row, not its id
		expect(alpha[11]).toBe('plain');
		expect(beta.slice(0, 8)).toEqual(['Beta, "quoted"', '20', 'Done', '', '', 'false', '', '']);
		expect(beta[10]).toBe('');
		expect(beta[11]).toBe('line1\nline2');
		expect(gamma.slice(0, 3)).toEqual(['Gamma', '12', '']);
		expect(delta.slice(0, 3)).toEqual(['Delta', '', '']);
		expect(delta[5]).toBe('false');
		expect(all.text).not.toContain(ids[1]!); // ids never leak into the file
		expect(all.text.endsWith('\r\n')).toBe(true);

		// ---- one view: its filter, its sort, no hidden properties, its property order
		const view = await exported(me, dbId, 'format=csv&view=v2');
		expect(decodeURIComponent(view.headers['content-disposition']!)).toContain(`${title} - Big first.csv`);
		const sub = readCsv(view.text);
		expect(sub[0]).toEqual(['Name', 'Status', 'Qty', 'Tags', 'When', 'Ok', 'Site', 'Todos', 'Edited', 'Rel']);
		expect(sub.slice(1).map((r) => [r[0], r[1], r[2]])).toEqual([
			['Beta, "quoted"', 'Done', '20'],
			['Gamma', '', '12']
		]);
		expect(view.text).not.toContain('Alpha');
		expect(view.text).not.toContain('Delta');
		expect(view.text).not.toContain('line1'); // the Notes column is hidden in this view

		// the unfiltered first view exports everything
		expect(readCsv((await exported(me, dbId, 'format=csv&view=v1')).text)).toHaveLength(5);

		// ---- bad requests
		const unknown = await me.get(`/api/pages/${dbId}/export?format=csv&view=nope`);
		expect(unknown.status()).toBe(400);
		expect(await messageOf(unknown)).toMatch(/unknown view/);
		expect((await me.get(`/api/pages/${dbId}/export?format=csv&view=a%20b%2Fc`)).status()).toBe(400);
		expect((await other.get(`/api/pages/${dbId}/export?format=csv`)).status()).toBe(404);
		expect((await other.get(`/api/pages/${dbId}/export?format=csv&view=v2`)).status()).toBe(404);

		// ---- the two menu links download exactly that
		await go(app, `/p/${dbId}`);
		await expect(app.getByTestId('row')).toHaveCount(4);
		await app.getByTestId('db-properties').click();
		const [allDownload] = await Promise.all([app.waitForEvent('download'), app.getByTestId('db-export-csv').click()]);
		expect(allDownload.suggestedFilename()).toBe(`${title}.csv`);
		expect(readCsv(readFileSync((await allDownload.path())!, 'utf8'))).toEqual(table);

		await app.keyboard.press('Escape');
		await app.getByTestId('db-tab-v2').click();
		await expect(app.getByTestId('row')).toHaveCount(2);
		await app.getByTestId('db-properties').click();
		const [viewDownload] = await Promise.all([app.waitForEvent('download'), app.getByTestId('db-export-csv-view').click()]);
		expect(viewDownload.suggestedFilename()).toBe(`${title} - Big first.csv`);
		expect(readCsv(readFileSync((await viewDownload.path())!, 'utf8'))).toEqual(sub);
	});

	test('cells that start like a spreadsheet formula are neutralised on the way out and restored on the way back in', async () => {
		const rows = [
			{ title: '=cmd|calc', notes: '+1+1', x: '@SUM(1)' },
			{ title: '+1', notes: '-2-3' },
			{ title: '@here', notes: '\tTAB', x: '\rCR' },
			{ title: "'=already", notes: '-' },
			{ title: 'safe = plain', qty: -5, status: 'evil', todos: [{ id: 'i1', text: '=cmd', done: false }], notes: 'a-b' }
		];
		const { dbId } = await makeDb(
			me,
			made,
			[
				{ id: 'qty', name: 'Qty', type: 'number' },
				{ id: 'status', name: 'Status', type: 'select', options: [{ id: 'evil', name: '=EVIL()', color: 'red' }] },
				{ id: 'todos', name: 'Todos', type: 'checklist' },
				{ id: 'notes', name: 'Notes', type: 'text' },
				{ id: 'x', name: '=Name', type: 'text' }
			],
			rows
		);
		const { text } = await exported(me, dbId);
		const table = readCsv(text);
		expect(table[0]).toEqual(['Name', 'Qty', 'Status', 'Todos', 'Notes', "'=Name"]);
		const byTitle = (title: string) => table.slice(1).find((r) => r[0] === title)!;
		expect(table).toHaveLength(6);
		expect(table[1]!.slice(0, 1).concat(table[1]!.slice(4))).toEqual(["'=cmd|calc", "'+1+1", "'@SUM(1)"]);
		expect(table[2]![0]).toBe("'+1");
		expect(table[2]![4]).toBe("'-2-3");
		expect(table[3]![0]).toBe("'@here");
		expect(table[3]![4]).toBe("'\tTAB");
		expect(table[3]![5]).toBe("'\rCR");
		expect(table[4]![0]).toBe("''=already"); // an apostrophe in front is doubled so that it cannot be mistaken for the guard
		expect(table[4]![4]).toBe("'-");
		const safe = byTitle('safe = plain');
		expect(safe.slice(0, 5)).toEqual(['safe = plain', '-5', "'=EVIL()", '[ ] =cmd', 'a-b']); // a real number is not a formula, text with a dash inside is untouched
		// the rule, stated once for every cell: nothing but a number may start with = + - @ tab or CR
		for (const record of table) {
			record.forEach((cell, c) => {
				if (c === 1 && /^-?\d+(\.\d+)?$/.test(cell)) return;
				expect(cell, JSON.stringify(cell)).not.toMatch(/^[=+\-@\t\r]/);
			});
		}

		// importing the file again restores the original text (the guard is not kept as an apostrophe)
		const back = await ok<{ id: string; rows: number }>(await me.post('/api/import/csv?filename=guard.csv', csv(text)));
		made.push(back.id);
		expect(back.rows).toBe(5);
		const schema = await schemaOf(back.id);
		expect(schema.properties.map((p) => p.name)).toEqual(['Name', 'Qty', 'Status', 'Todos', 'Notes', '=Name']);
		const idOf = (name: string) => schema.properties.find((p) => p.name === name)!.id;
		const imported = await rowsOf(back.id);
		const find = (title: string) => imported.find((r) => r.props.title === title)!;
		expect(imported.map((r) => r.props.title).sort()).toEqual(rows.map((r) => r.title).sort());
		expect(find('=cmd|calc').props[idOf('Notes')]).toBe('+1+1');
		expect(find('=cmd|calc').props[idOf('=Name')]).toBe('@SUM(1)');
		expect(find('+1').props[idOf('Notes')]).toBe('-2-3');
		expect(find('@here').props[idOf('Notes')]).toBe('\tTAB');
		expect(find('@here').props[idOf('=Name')]).toBe('\rCR');
		expect(find("'=already").props[idOf('Notes')]).toBe('-');
		expect(find('safe = plain').props[idOf('Qty')]).toBe(-5);
		expect(find('safe = plain').props[idOf('Status')]).toBe('=EVIL()');
		expect(schema.properties.find((p) => p.name === 'Qty')!.type).toBe('number');
	});
});

test.describe('CSV import', () => {
	const PREVIEW_CSV =
		'name,QTY,Zip,When,Done,Site,Todo,remarks\nA,1,01234,2026-01-01,true,https://a.test,x,hello\nB,2,02345,2026-01-02,false,mailto:b@a.test,y,\nC,3,0999,,,,,\n';

	async function importTarget() {
		return makeDb(
			me,
			made,
			[
				{ id: 'qty', name: 'Qty', type: 'number' },
				{ id: 'remarks', name: 'Remarks', type: 'text' },
				{ id: 'todo', name: 'Todo', type: 'checklist' }
			],
			[{ title: 'Existing' }, { title: 'Existing 2' }]
		);
	}

	test('the preview reports type inference and matches without writing anything', async () => {
		const { dbId } = await importTarget();
		const r = await ok<{
			rows: number;
			existing_rows: number;
			row_limit: number;
			columns: { index: number; name: string; inferred: string; samples: string[]; match: { id: string; name: string; type: string } | null }[];
		}>(await me.post(`/api/pages/${dbId}/import/csv?preview=1`, upload('p.csv', PREVIEW_CSV)));
		expect([r.rows, r.existing_rows, r.row_limit]).toEqual([3, 2, 5000]);
		expect(r.columns.map((c) => [c.name, c.inferred])).toEqual([
			['name', 'text'],
			['QTY', 'number'],
			['Zip', 'text'], // a leading zero is an identifier, not a number
			['When', 'date'],
			['Done', 'checkbox'],
			['Site', 'url'],
			['Todo', 'text'],
			['remarks', 'text']
		]);
		expect(r.columns.map((c) => c.match?.id ?? null)).toEqual(['title', 'qty', null, null, null, null, null, 'remarks']); // by name, any case; a checklist cannot be filled from text
		expect(r.columns[2]!.samples).toEqual(['01234', '02345', '0999']);
		expect(r.columns[1]!.match).toEqual({ id: 'qty', name: 'Qty', type: 'number' });
		expect((await rowsOf(dbId)).map((x) => x.props.title)).toEqual(['Existing', 'Existing 2']);
		expect((await schemaOf(dbId)).properties).toHaveLength(4);

		// a new database: the same answer minus the matches, and nothing is created
		const fresh = await ok<{ rows: number; existing_rows?: number; columns: { match: unknown }[] }>(await me.post('/api/import/csv?preview=1', upload('p.csv', PREVIEW_CSV)));
		expect(fresh.rows).toBe(3);
		expect(fresh.existing_rows).toBeUndefined();
		expect(fresh.columns.every((c) => c.match === null)).toBe(true);
	});

	test('the preview refuses what it cannot read, and other accounts cannot use it', async () => {
		const { dbId } = await importTarget();
		const url = `/api/pages/${dbId}/import/csv?preview=1`;
		expect((await other.post(url, upload('p.csv', PREVIEW_CSV))).status()).toBe(404);
		expect((await me.post('/api/pages/00000000-0000-4000-8000-000000000000/import/csv?preview=1', upload('p.csv', PREVIEW_CSV))).status()).toBe(404);
		const empty = await me.post(`${url}&filename=e.csv`, csv(''));
		expect(empty.status()).toBe(400);
		expect(await messageOf(empty)).toMatch(/empty/i);
		const binary = await me.post(url, upload('p.csv', PNG_1PX));
		expect(binary.status()).toBe(415);
		expect(await messageOf(binary)).toMatch(/binary/);
		const doc = await ok<{ id: string }>(await me.post('/api/pages', { data: { kind: 'doc', title: uniq('Doc') } }));
		made.push(doc.id);
		expect((await me.post(`/api/pages/${doc.id}/import/csv?preview=1`, upload('p.csv', PREVIEW_CSV))).status()).toBe(400);
		expect((await me.post(url, { headers: { 'Content-Type': 'application/json' }, data: '{}' })).status()).toBe(415);
		const wide = `${Array.from({ length: 31 }, (_, i) => `c${i}`).join(',')}\n`;
		expect((await me.post(url, upload('wide.csv', wide))).status()).toBe(413);
		expect((await rowsOf(dbId)).length).toBe(2);
	});

	test('the import dialog: cancel writes nothing; every column goes to a property, a new property of a chosen type, or nowhere', async ({ app }) => {
		const { dbId } = await makeDb(
			me,
			made,
			[
				{ id: 'qty', name: 'Qty', type: 'number' },
				{ id: 'remarks', name: 'Remarks', type: 'text' },
				{ id: 'todo', name: 'Todo', type: 'checklist' }
			],
			[{ title: 'Existing' }]
		);
		const file = { name: 'people.csv', mimeType: 'text/csv', buffer: Buffer.from('Name,Qty,Notes,Extra,Skipme\nAnn,3,hello,x; y,zzz\nBob,oops,world,y,zzz\n') };
		await go(app, `/p/${dbId}`);
		await expect(app.getByTestId('row')).toHaveCount(1);
		const dialog = app.getByTestId('db-import-dialog');

		// cancel: nothing is written
		await app.getByTestId('db-properties').click();
		await app.getByTestId('db-import-csv-input').setInputFiles(file);
		await expect(dialog).toBeVisible();
		await expect(app.getByTestId('db-import-summary')).toContainText('2 rows will be added to this database (1 now, at most 5,000)');
		await expect(dialog.getByTestId('db-import-column')).toHaveCount(5);
		await expect(dialog.getByTestId('db-import-column-name')).toHaveText(['Name', 'Qty', 'Notes', 'Extra', 'Skipme']);
		await expect(dialog.getByTestId('db-import-inferred').nth(1)).toHaveText('Looks like: Text'); // 3 and "oops"
		// defaults: the property with the same name, else a new property
		await expect(app.getByTestId('db-import-target-0')).toHaveValue('title');
		await expect(app.getByTestId('db-import-target-1')).toHaveValue('qty');
		await expect(app.getByTestId('db-import-target-2')).toHaveValue('new');
		await expect(app.getByTestId('db-import-type-2')).toHaveValue('text');
		// the target menu offers properties that can be filled from text, not the checklist
		await expect(app.getByTestId('db-import-target-2').locator('option')).toHaveText(['New property', 'Skip this column', 'Name', 'Qty', 'Remarks']);
		await app.getByTestId('db-import-cancel').click();
		await expect(dialog).toBeHidden();
		expect(await rowsOf(dbId)).toHaveLength(1);

		// two columns into one property: refused before anything is sent
		await app.getByTestId('db-properties').click();
		await app.getByTestId('db-import-csv-input').setInputFiles(file);
		await expect(dialog).toBeVisible();
		await app.getByTestId('db-import-target-2').selectOption('qty');
		await expect(dialog.getByRole('alert')).toContainText('Two columns go to “Qty”');
		await expect(app.getByTestId('db-import-confirm')).toBeDisabled();

		// the real mapping
		await app.getByTestId('db-import-target-2').selectOption('remarks');
		await expect(dialog.getByRole('alert')).toHaveCount(0);
		await app.getByTestId('db-import-type-3').selectOption('multi_select');
		await app.getByTestId('db-import-target-4').selectOption('skip');
		await expect(app.getByTestId('db-import-type-4')).toHaveCount(0); // a skipped column has no type
		await expect(app.getByTestId('db-import-confirm')).toBeEnabled();
		await app.getByTestId('db-import-confirm').click();
		const result = app.getByTestId('db-import-result');
		await expect(result).toContainText('Imported 2 rows and 1 new property.');
		await expect(result).toContainText('1 value did not fit the type of its column and was left empty.');
		await expect(app.getByTestId('db-import-cancel')).toHaveText('Close');
		await expect(app.getByTestId('row')).toHaveCount(3); // the grid already shows them
		await app.getByTestId('db-import-cancel').click();
		await expect(dialog).toBeHidden();

		const schema = await schemaOf(dbId);
		expect(schema.properties.map((p) => p.name)).toEqual(['Name', 'Qty', 'Remarks', 'Todo', 'Extra']);
		const extra = schema.properties.find((p) => p.name === 'Extra')!;
		expect(extra.type).toBe('multi_select');
		expect(extra.options!.map((o) => o.name)).toEqual(['x', 'y']);
		const rows = await rowsOf(dbId);
		expect(rows).toHaveLength(3);
		const ann = rows.find((r) => r.props.title === 'Ann')!;
		const bob = rows.find((r) => r.props.title === 'Bob')!;
		expect(ann.props.qty).toBe(3);
		expect(ann.props.remarks).toBe('hello');
		expect(ann.props[extra.id]).toEqual(extra.options!.map((o) => o.id));
		expect(bob.props.qty).toBeUndefined(); // "oops" is not a number: left empty, counted, said so
		expect(bob.props.remarks).toBe('world');
		expect(bob.props[extra.id]).toEqual([extra.options![1]!.id]);
		expect(JSON.stringify(rows)).not.toContain('zzz'); // the skipped column went nowhere
		await reload(app);
		await expect(app.getByTestId('row')).toHaveCount(3);
	});

	test('the mapping API names what is wrong, and a good mapping is applied exactly', async () => {
		const { dbId } = await importTarget();
		const post = (name: string, body: string, mapping?: unknown, extra: Record<string, string> = {}) =>
			me.post(`/api/pages/${dbId}/import/csv`, upload(name, body, mapping === undefined ? extra : { mapping: typeof mapping === 'string' ? mapping : JSON.stringify(mapping), ...extra }));
		const fails = async (r: Awaited<ReturnType<typeof post>>, status: number, message: RegExp) => {
			expect(r.status(), await r.text()).toBe(status);
			expect(await messageOf(r)).toMatch(message);
		};
		const body = 'Name,Amount,Skipme,Label\nR1,7,zzz,hot; cold\nR2,x,zzz,hot\n';
		await fails(await post('m.csv', body, [{ target: 'title' }]), 400, /mapping has 1 entries but the file has 4 columns/);
		await fails(await post('m.csv', body, [{ target: 'title' }, { target: 'nope' }, { target: 'skip' }, { target: 'skip' }]), 400, /no property "nope"/);
		await fails(await post('m.csv', body, [{ target: 'title' }, { target: 'todo' }, { target: 'skip' }, { target: 'skip' }]), 400, /checklist property cannot be filled/);
		await fails(await post('m.csv', body, [{ target: 'title' }, { target: 'qty' }, { target: 'qty' }, { target: 'skip' }]), 400, /Two columns are mapped to "Qty"/);
		await fails(await post('m.csv', body, '{not json'), 400, /mapping must be JSON/);
		await fails(await post('m.csv', body, [{ target: 'title' }, { target: 'qty', evil: true }, { target: 'skip' }, { target: 'skip' }]), 400, /mapping/);
		await fails(await post('m.csv', body, [{ target: 'title' }, { target: 'new', type: 'checklist' }, { target: 'skip' }, { target: 'skip' }]), 400, /mapping/);
		await fails(await post('m.csv', 'Name,Amount\nR1,1,extra value\n', [{ target: 'title' }, { target: 'qty' }]), 400, /more values than the header/);
		expect((await rowsOf(dbId)).length).toBe(2); // every refusal left the database alone

		const good = await ok<{ rows: number; added_properties: number; skipped: number; warnings: string[] }>(
			await post('m.csv', body, [{ target: 'title' }, { target: 'qty' }, { target: 'skip' }, { target: 'new', type: 'multi_select' }])
		);
		expect([good.rows, good.added_properties, good.skipped]).toEqual([2, 1, 1]);
		expect(good.warnings.join(' ')).toMatch(/1 value did not fit/);
		const schema = await schemaOf(dbId);
		const label = schema.properties.find((p) => p.name === 'Label')!;
		expect(label.type).toBe('multi_select');
		expect(label.options!.map((o) => o.name)).toEqual(['hot', 'cold']);
		const rows = await rowsOf(dbId);
		expect(rows).toHaveLength(4);
		const r1 = rows.find((r) => r.props.title === 'R1')!;
		const r2 = rows.find((r) => r.props.title === 'R2')!;
		expect(r1.props.qty).toBe(7);
		expect(r2.props.qty).toBeUndefined();
		expect(r1.props[label.id]).toEqual(label.options!.map((o) => o.id));
		expect(r2.props[label.id]).toEqual([label.options![0]!.id]);
		expect(schema.properties.some((p) => p.name === 'Skipme')).toBe(false);

		// without a mapping the columns are matched by name; unknown ones become new properties of the inferred type
		const byName = await ok<{ added_properties: number }>(await me.post(`/api/pages/${dbId}/import/csv`, upload('n.csv', 'name,qty,Fresh\nR3,9,2026-02-01\n')));
		expect(byName.added_properties).toBe(1);
		expect((await schemaOf(dbId)).properties.find((p) => p.name === 'Fresh')!.type).toBe('date');
		expect((await rowsOf(dbId)).find((r) => r.props.title === 'R3')!.props.qty).toBe(9);

		// a locked database takes no import; another account does not see the database at all
		await ok(await me.put(`/api/pages/${dbId}/settings`, { data: { locked: true } }));
		await fails(await post('l.csv', 'Name\nLocked\n'), 423, /locked/);
		await ok(await me.put(`/api/pages/${dbId}/settings`, { data: { locked: false } }));
		expect((await other.post(`/api/pages/${dbId}/import/csv`, upload('o.csv', 'Name\nIntruder\n'))).status()).toBe(404);
		expect((await rowsOf(dbId)).some((r) => r.props.title === 'Intruder' || r.props.title === 'Locked')).toBe(false);
	});

	test('a new database can be imported with a type chosen per column; values that do not fit are left empty and counted', async () => {
		const file = 'Name,Code,When,Flag\nA,A1,2026-02-30,yes\nB,2,2026-03-01,true\n';
		const types = encodeURIComponent(JSON.stringify([null, 'number', 'date', 'checkbox']));
		const r = await ok<{ id: string; rows: number; skipped: number; warnings: string[] }>(await me.post(`/api/import/csv?filename=typed.csv&types=${types}`, csv(file)));
		made.push(r.id);
		expect([r.rows, r.skipped]).toEqual([2, 3]);
		expect(r.warnings.join(' ')).toMatch(/3 values did not fit the type of their column and were left empty/);
		const schema = await schemaOf(r.id);
		expect(schema.properties.map((p) => [p.name, p.type])).toEqual([
			['Name', 'title'],
			['Code', 'number'],
			['When', 'date'],
			['Flag', 'checkbox']
		]);
		const rows = await rowsOf(r.id);
		const a = rows.find((x) => x.props.title === 'A')!;
		const b = rows.find((x) => x.props.title === 'B')!;
		expect(a.props).toEqual({ title: 'A' });
		expect(b.props).toEqual({ title: 'B', c1: 2, c2: '2026-03-01', c3: true });

		// the same file with no types: all three columns stay text because a value breaks each rule
		const plain = await ok<{ id: string; skipped: number }>(await me.post('/api/import/csv?filename=plain.csv', csv(file)));
		made.push(plain.id);
		expect(plain.skipped).toBe(0);
		expect((await schemaOf(plain.id)).properties.map((p) => p.type)).toEqual(['title', 'text', 'text', 'text']);

		for (const [types, message] of [
			[JSON.stringify([null]), /types has 1 entries but the file has 4 columns/],
			[JSON.stringify([null, 'select', null, null]), /types/],
			['{nope', /types must be JSON/]
		] as const) {
			const bad = await me.post(`/api/import/csv?filename=bad.csv&types=${encodeURIComponent(types)}`, csv(file));
			expect(bad.status(), types).toBe(400);
			expect(await messageOf(bad)).toMatch(message);
		}
	});

	test('a database holds at most 5,000 rows: the file is refused with a clear 413 and nothing is half-imported', async ({ app }) => {
		test.setTimeout(150_000);
		const lines = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `r${from + i},${from + i}`).join('\n');
		const header = 'Name,N\n';

		// a new database from 5,001 rows
		const over = await me.post('/api/import/csv?filename=toomany.csv', csv(`${header}${lines(5001)}\n`));
		expect(over.status()).toBe(413);
		expect(await messageOf(over)).toMatch(/more than 5000 rows/);

		// 4,999 rows are fine
		const created = await ok<{ id: string; rows: number }>(await me.post('/api/import/csv?filename=cap.csv', csv(`${header}${lines(4999)}\n`)));
		made.push(created.id);
		expect(created.rows).toBe(4999);

		// two more would make 5,001: refused in words, nothing added
		const tooMany = await me.post(`/api/pages/${created.id}/import/csv?filename=more.csv`, csv('Name,N\nx,1\ny,2\n'));
		expect(tooMany.status()).toBe(413);
		expect(await messageOf(tooMany)).toMatch(/at most 5,000 rows.*4,999.*adds 2/);
		expect((await rowsOf(created.id)).length).toBe(4999);

		// one more makes exactly 5,000
		const exact = await ok<{ rows: number }>(await me.post(`/api/pages/${created.id}/import/csv?filename=one.csv`, csv('Name,N\nlast,1\n')));
		expect(exact.rows).toBe(1);
		expect((await rowsOf(created.id)).length).toBe(5000);
		const full = await me.post(`/api/pages/${created.id}/import/csv?filename=one-too-many.csv`, csv('Name,N\nover,1\n'));
		expect(full.status()).toBe(413);

		// the dialog says so before anything is sent and does not allow the import
		await go(app, `/p/${created.id}`);
		await app.getByTestId('db-properties').click();
		await app.getByTestId('db-import-csv-input').setInputFiles({ name: 'three.csv', mimeType: 'text/csv', buffer: Buffer.from('Name,N\na,1\nb,2\nc,3\n') });
		await expect(app.getByTestId('db-import-dialog')).toBeVisible();
		await expect(app.getByTestId('db-import-over')).toHaveText('This would make 5,003 rows; a database holds at most 5,000.');
		await expect(app.getByTestId('db-import-confirm')).toBeDisabled();
		await app.getByTestId('db-import-cancel').click();
		expect((await rowsOf(created.id)).length).toBe(5000);
	});
});

test.describe('backup', () => {
	test('the backup JSON round trips a database with its rows, icon, cover and body, and holds nothing of another account', async () => {
		test.setTimeout(120_000);
		const { dbId, title } = await makeDb(other, madeOther, [
			{ id: 'qty', name: 'Qty', type: 'number' },
			{ id: 'notes', name: 'Notes', type: 'text' }
		]);
		const body = uniq('BackupBody');
		const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
		const made3: string[] = [];
		for (const data of [
			{ props: { title: 'With everything', qty: 3, notes: 'n' }, icon: '🚀', cover: 'ocean', content: doc(body) },
			{ props: { title: 'Cover only', qty: 4 }, cover: 'sunset' },
			{ props: { title: 'Plain' } }
		]) {
			made3.push((await ok<{ id: string }>(await other.post(`/api/pages/${dbId}/rows`, { data }))).id);
		}
		const live = await Promise.all(made3.map((id) => rowOf(id, other)));

		// something that only ME owns, so the backup of the other account must not contain it
		const mine = await makeDb(me, made, [], [{ title: uniq('OnlyMine') }]);
		const marker = (await rowsOf(mine.dbId))[0]!.props.title as string;

		const res = await other.get('/api/export/backup');
		expect(res.status()).toBe(200);
		expect(res.headers()['content-disposition']).toContain('attachment');
		const raw = await res.text();
		const backup = JSON.parse(raw) as { version: number; exported_at: string; pages: { id: string; kind: string; title: string; schema: Schema }[]; rows: (ServerRow & { page_id: string })[]; files: unknown[] };
		expect(backup.version).toBe(1);
		expect(Number.isNaN(Date.parse(backup.exported_at))).toBe(false);
		expect(Array.isArray(backup.files)).toBe(true);

		const page = backup.pages.find((p) => p.id === dbId)!;
		expect(page.kind).toBe('database');
		expect(page.title).toBe(title);
		expect(page.schema.properties.map((p) => [p.id, p.type])).toEqual([['title', 'title'], ['qty', 'number'], ['notes', 'text']]);
		const rows = backup.rows.filter((r) => r.page_id === dbId);
		expect(rows).toHaveLength(3);
		for (const l of live) {
			const b = rows.find((r) => r.id === l.id)!;
			expect(b, l.id).toBeTruthy();
			expect({ props: b.props, icon: b.icon, cover: b.cover, content: b.content ?? null, position: b.position }).toEqual({
				props: l.props,
				icon: l.icon,
				cover: l.cover,
				content: l.content ?? null,
				position: l.position
			});
		}
		const full = rows.find((r) => r.props.title === 'With everything')!;
		expect([full.icon, full.cover]).toEqual(['🚀', 'ocean']);
		expect(JSON.stringify(full.content)).toContain(body);
		expect(rows.find((r) => r.props.title === 'Cover only')!.cover).toBe('sunset');
		expect(rows.find((r) => r.props.title === 'Plain')!.icon).toBeNull();

		// nothing of the other account: its own backup has none of my rows, mine has
		expect(raw).not.toContain(marker);
		expect(backup.rows.every((r) => r.page_id !== mine.dbId)).toBe(true);
		expect(await (await me.get('/api/export/backup')).text()).toContain(marker);
	});
});

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const colorScheme of ['dark', 'light'] as const) {
	test.describe(`${colorScheme} mode, 375px`, () => {
		test.use({ colorScheme });

		test('the properties menu, the import dialog and its messages are readable and fit the screen', async ({ app }) => {
			const { dbId } = await makeDb(
				me,
				made,
				[
					{ id: 'qty', name: 'Qty', type: 'number' },
					{ id: 'remarks', name: 'Remarks', type: 'text' }
				],
				[{ title: 'Existing', qty: 1 }]
			);
			await app.setViewportSize({ width: 375, height: 812 });
			await go(app, `/p/${dbId}`);
			await expect(app.getByTestId('row')).toHaveCount(1);
			expect(await sideways(app)).toBeLessThanOrEqual(0);

			// the menu with the import and the two export links
			await app.getByTestId('db-properties').click();
			const menu = app.getByTestId('db-properties-popover');
			await expect(menu).toBeVisible();
			await expect(menu.getByTestId('db-export-csv')).toBeVisible();
			await expect(menu.getByTestId('db-export-csv-view')).toBeVisible();
			await expectReadable(app, colorScheme);
			await expectTextReadable(app, colorScheme, '[data-testid="db-properties-popover"]', 5);
			const menuBox = (await menu.boundingBox())!;
			expect(menuBox.x).toBeGreaterThanOrEqual(0);
			expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(376);

			// a file that is not text: the reason is shown in the menu
			await app.getByTestId('db-import-csv-input').setInputFiles({ name: 'picture.csv', mimeType: 'text/csv', buffer: PNG_1PX });
			await expect(menu.getByRole('alert')).toContainText('binary file');
			await expectTextReadable(app, colorScheme, '[data-testid="db-properties-popover"]', 5);

			// a good file: the dialog before the import and the result after it
			await app.getByTestId('db-import-csv-input').setInputFiles({
				name: 'people.csv',
				mimeType: 'text/csv',
				buffer: Buffer.from('Name,Qty,Notes,Extra\nAnn,3,a long enough note to need some room,x\nBob,oops,world,y\n')
			});
			const dialog = app.getByTestId('db-import-dialog');
			await expect(dialog).toBeVisible();
			await expect(dialog.getByTestId('db-import-column')).toHaveCount(4);
			await expectReadable(app, colorScheme);
			await expectTextReadable(app, colorScheme, '[data-testid="db-import-dialog"]', 12);
			const box = (await dialog.boundingBox())!;
			expect(box.x).toBeGreaterThanOrEqual(0);
			expect(box.x + box.width).toBeLessThanOrEqual(376);
			expect(await sideways(app)).toBeLessThanOrEqual(0);
			// the controls are big enough to touch
			for (const testId of ['db-import-target-1', 'db-import-confirm', 'db-import-cancel']) {
				expect((await dialog.getByTestId(testId).boundingBox())!.height, testId).toBeGreaterThanOrEqual(40);
			}

			await app.getByTestId('db-import-confirm').click();
			await expect(app.getByTestId('db-import-result')).toContainText('Imported 2 rows');
			await expectTextReadable(app, colorScheme, '[data-testid="db-import-dialog"]', 3);
			expect(await sideways(app)).toBeLessThanOrEqual(0);
			await app.getByTestId('db-import-cancel').click();
			await expect(dialog).toBeHidden();
			await expect(app.getByTestId('row')).toHaveCount(3);
			expect(await sideways(app)).toBeLessThanOrEqual(0);
		});
	});
}
