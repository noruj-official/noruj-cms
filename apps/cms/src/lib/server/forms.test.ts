import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:workers';
import { csvEscapeCell } from '#ui/forms.js';
import {
	bulkUpdateSubmissionStatus,
	checkAndIncrementRateLimit,
	createForm,
	createFormSubmission,
	deleteForm,
	deleteFormSubmissions,
	duplicateForm,
	exportFormSubmissionsCsv,
	getFormById,
	getPublicFormBySlug,
	listFormSubmissions,
	listForms,
	purgeExpiredSubmissions,
	updateForm,
	updateFormSubmission,
	validateSubmissionData
} from './forms.js';

vi.mock('cloudflare:workers', () => ({
	env: {
		ALLOWED_EMAILS: 'owner@example.test',
		ADMIN_EMAIL: 'owner@example.test',
		BETTER_AUTH_SECRET: 'test-secret-for-forms'
	}
}));

vi.mock('./integrations/registry.js', () => ({
	getIntegration: async () => null,
	getIntegrationSecret: async () => ''
}));

vi.mock('./email.js', () => ({
	sendResendAlertEmail: async () => ({ ok: true, id: 'email_1' })
}));

let sqlite: DatabaseSync;

beforeEach(() => {
	sqlite = new DatabaseSync(':memory:');
	const dir = 'migrations/';
	for (const file of readdirSync(dir)
		.filter((name) => name.endsWith('.sql'))
		.sort()) {
		if (file.startsWith('0032_')) {
			sqlite.exec(`INSERT INTO "user" VALUES ('owner','Owner','owner@example.test',1,NULL,1,1);`);
			sqlite.exec(`INSERT INTO "user" VALUES ('other','Other','other@example.test',1,NULL,1,1);`);
		}
		sqlite.exec(readFileSync(dir + file, 'utf8'));
	}

	const adapter = {
		prepare(query: string) {
			const makeBound = (values: SQLInputValue[]) => {
				const args: SQLInputValue[] = [];
				const sql = query.replace(/\?(\d+)/g, (_, n) => {
					args.push(values[Number(n) - 1]);
					return '?';
				});
				const params = args.length ? args : values;
				return {
					first: async () => sqlite.prepare(sql).get(...params) ?? null,
					all: async () => ({ results: sqlite.prepare(sql).all(...params) }),
					run: async () => {
						const info = sqlite.prepare(sql).run(...params);
						return { meta: { changes: Number(info.changes ?? 0) } };
					}
				};
			};
			return {
				bind: (...values: SQLInputValue[]) => makeBound(values),
				first: async () => sqlite.prepare(query).get() ?? null,
				all: async () => ({ results: sqlite.prepare(query).all() }),
				run: async () => {
					const info = sqlite.prepare(query).run();
					return { meta: { changes: Number(info.changes ?? 0) } };
				}
			};
		}
	};
	Object.assign(env, { DB: adapter });
});

afterEach(() => {
	sqlite.close();
});

describe('Forms engine CRUD & tenant isolation', () => {
	it('creates, updates, duplicates, lists, and deletes forms scoped by user_id', async () => {
		const created = await createForm('owner', {
			preset: 'contact',
			status: 'published'
		});
		expect(created.slug).toBe('contact');
		expect(created.status).toBe('published');
		expect(created.fields.length).toBeGreaterThanOrEqual(3);

		// Tenant isolation: another user cannot see or delete it.
		expect(await getFormById('other', created.id)).toBeNull();
		expect(await listForms('other')).toHaveLength(0);
		expect(await deleteForm('other', created.id)).toBe(false);

		const updated = await updateForm('owner', created.id, { title: 'Support Contact' });
		expect(updated?.title).toBe('Support Contact');

		const copy = await duplicateForm('owner', created.id);
		expect(copy).not.toBeNull();
		expect(copy?.slug).not.toBe(created.slug);
		expect(copy?.status).toBe('draft');

		expect(await listForms('owner')).toHaveLength(2);
		expect(await deleteForm('owner', copy!.id)).toBe(true);
		expect(await listForms('owner')).toHaveLength(1);
	});

	it('only exposes published forms via getPublicFormBySlug', async () => {
		const draft = await createForm('owner', { preset: 'waitlist', status: 'draft' });
		expect(await getPublicFormBySlug('owner', draft.slug)).toBeNull();

		await updateForm('owner', draft.id, { status: 'published' });
		const pub = await getPublicFormBySlug('owner', draft.slug);
		expect(pub?.publicDef.accepting).toBe(true);
		expect(pub?.publicDef.slug).toBe(draft.slug);
	});
});

describe('Dynamic submission validation & conditional logic', () => {
	it('validates types, required fields, options, and skips hidden conditional required fields', () => {
		const fields = [
			{ id: '1', name: 'email', type: 'email' as const, label: 'Email', validation: { required: true } },
			{
				id: '2',
				name: 'attend',
				type: 'radio' as const,
				label: 'Attend',
				options: [
					{ label: 'Yes', value: 'yes' },
					{ label: 'No', value: 'no' }
				]
			},
			{
				id: '3',
				name: 'guests',
				type: 'number' as const,
				label: 'Guests',
				validation: { required: true, min: 1, max: 10 },
				showWhen: { field: 'attend', op: 'equals' as const, value: 'yes' }
			}
		];

		// Hidden required field should pass when attend=no
		const okNo = validateSubmissionData(fields, {
			email: 'ADA@EXAMPLE.COM',
			attend: 'no',
			extra_evil_field: 'ignored'
		});
		expect(okNo.ok).toBe(true);
		expect(okNo.data.email).toBe('ada@example.com');
		expect('extra_evil_field' in okNo.data).toBe(false);

		// Visible required field should fail when attend=yes and guests missing
		const badYes = validateSubmissionData(fields, {
			email: 'ada@example.com',
			attend: 'yes'
		});
		expect(badYes.ok).toBe(false);
		expect(badYes.fieldErrors.guests).toBeTruthy();

		// Invalid option rejected
		const badOpt = validateSubmissionData(fields, {
			email: 'ada@example.com',
			attend: 'maybe'
		});
		expect(badOpt.ok).toBe(false);
		expect(badOpt.fieldErrors.attend).toBeTruthy();
	});
});

describe('Rate limiting, Workspace DB sync, CSV export & retention', () => {
	it('enforces hourly bucket rate limit', async () => {
		const form = await createForm('owner', { preset: 'newsletter', status: 'published' });
		const now = Date.now();
		expect(await checkAndIncrementRateLimit(form.id, 'ip:abc', 2, now)).toBe(true);
		expect(await checkAndIncrementRateLimit(form.id, 'ip:abc', 2, now)).toBe(true);
		expect(await checkAndIncrementRateLimit(form.id, 'ip:abc', 2, now)).toBe(false);
	});

	it('syncs submissions to a linked Workspace Database row and saves synced_row_id', async () => {
		const now = Date.now();
		sqlite
			.prepare(
				`INSERT INTO pages (id, user_id, kind, title, schema, position, favorite, created_at, updated_at)
				 VALUES (?, ?, 'project', 'Leads', ?, 0, 0, ?, ?)`
			)
			.run(
				'db_leads',
				'owner',
				JSON.stringify({
					properties: [
						{ id: 'p_title', name: 'Name', type: 'title' },
						{ id: 'p_email', name: 'Email', type: 'text' }
					]
				}),
				now,
				now
			);

		const form = await createForm('owner', {
			preset: 'contact',
			status: 'published',
			actions: {
				notifyInApp: true,
				notifyEmail: false,
				webhookUrl: '',
				syncDatabasePageId: 'db_leads'
			}
		});

		const sub = await createFormSubmission(form, {
			name: 'Grace Hopper',
			email: 'grace@example.com',
			topic: 'collaboration',
			message: 'Testing Option C database sync!'
		});

		expect(sub.syncedRowId).toBeTruthy();
		const row = sqlite
			.prepare('SELECT props FROM db_rows WHERE id = ? AND user_id = ?')
			.get(sub.syncedRowId, 'owner') as { props: string } | undefined;
		expect(row).toBeDefined();
		const parsedProps = JSON.parse(row!.props) as Record<string, unknown>;
		expect(parsedProps.p_title).toBe('Grace Hopper');
		expect(parsedProps.p_email).toBe('grace@example.com');

		const notif = sqlite
			.prepare('SELECT kind FROM notifications WHERE user_id = ?')
			.get('owner') as { kind: string } | undefined;
		expect(notif?.kind).toBe('form_submission');
	});

	it('supports submission CRUD and neutralizes CSV formula injection', async () => {
		expect(csvEscapeCell('=CMD|"/C calc"!A0')).toBe('"\'=CMD|""/C calc""!A0"');
		const form = await createForm('owner', { preset: 'contact', status: 'published' });
		const sub = await createFormSubmission(
			form,
			{ name: '=1+1', email: 'user@example.com', topic: 'general', message: 'Hello world message.' },
			{ runActions: false }
		);

		const updated = await updateFormSubmission('owner', form.id, sub.id, {
			status: 'replied',
			notes: 'Sent reply'
		});
		expect(updated?.status).toBe('replied');
		expect(updated?.notes).toBe('Sent reply');

		const csv = await exportFormSubmissionsCsv('owner', form.id);
		expect(csv).toContain("'=1+1");
		expect(csv).toContain('Sent reply');

		await bulkUpdateSubmissionStatus('owner', form.id, [sub.id], 'archived');
		const listed = await listFormSubmissions('owner', form.id, { status: 'archived' });
		expect(listed.total).toBe(1);

		const deleted = await deleteFormSubmissions('owner', form.id, [sub.id]);
		expect(deleted).toBe(1);
	});

	it('purges expired submissions based on retentionDays', async () => {
		const form = await createForm('owner', {
			preset: 'newsletter',
			status: 'published',
			settings: { retentionDays: 7 }
		});
		const sub = await createFormSubmission(form, { email: 'old@example.com', consent: true }, { runActions: false });
		sqlite
			.prepare('UPDATE form_submissions SET created_at = ? WHERE id = ?')
			.run(Date.now() - 10 * 86_400_000, sub.id);

		const purged = await purgeExpiredSubmissions(Date.now());
		expect(purged).toBe(1);
	});
});
