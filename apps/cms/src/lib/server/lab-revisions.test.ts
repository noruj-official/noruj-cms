import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:workers';
import { labPublishInputSchema } from '../lab.js';
import {
	compareLabEntryWithLive,
	deleteLabEntry,
	discardLabEntryDraft,
	getEditorialLabEntry,
	getPublishedLabEntryBySlug,
	listLabEntryRevisions,
	publishLabEntry,
	restoreLabEntryRevision
} from './lab.js';

vi.mock('cloudflare:workers', () => ({ env: { ALLOWED_EMAILS: 'owner@example.test' } }));

let sqlite: DatabaseSync;

beforeEach(() => {
	sqlite = new DatabaseSync(':memory:');
	const dir = 'migrations/';
	for (const file of readdirSync(dir).filter((name) => name.endsWith('.sql')).sort()) {
		if (file.startsWith('0032_')) {
			sqlite.exec(`INSERT INTO "user" VALUES ('owner','Test','owner@example.test',1,NULL,1,1);`);
		}
		sqlite.exec(readFileSync(dir + file, 'utf8'));
	}
	const adapter = {
		prepare(query: string) {
			return {
				bind(...values: SQLInputValue[]) {
					const args: SQLInputValue[] = [];
					const stmt = sqlite.prepare(
						query.replace(/\?(\d+)/g, (_, n) => {
							args.push(values[Number(n) - 1]);
							return '?';
						})
					);
					const params = args.length ? args : values;
					return {
						first: async () => stmt.get(...params) ?? null,
						all: async () => ({ results: stmt.all(...params) }),
						run: async () => ({ meta: stmt.run(...params) })
					};
				}
			};
		}
	};
	Object.assign(env, { DB: adapter });
});

afterEach(() => sqlite.close());

describe('Lab entry revisions, diff, rollback, and draft discard', () => {
	it('archives up to 10 prior published versions plus the current live release', async () => {
		const base = labPublishInputSchema.parse({
			category: 'ai',
			title: 'Version 0',
			slug: 'version-post',
			bodyMd: 'Body 0',
			status: 'published'
		});
		const first = await publishLabEntry(env.DB, 'owner', base);
		let prev = first;
		for (let i = 1; i <= 15; i++) {
			prev = await publishLabEntry(env.DB, 'owner', {
				...base,
				id: first.id,
				title: `Version ${i}`,
				bodyMd: `Body ${i}`,
				expectedUpdatedAt: prev.updatedAt,
				status: 'published'
			});
		}

		const revisions = await listLabEntryRevisions(env.DB, first.id);
		expect(revisions).toHaveLength(11);
		expect(revisions[0]).toMatchObject({ title: 'Version 15', live: true });
		expect(revisions[1]).toMatchObject({ title: 'Version 14', live: false });
		expect(revisions[10]).toMatchObject({ title: 'Version 5', live: false });
	});

	it('stages rollback privately as a draft and rejects stale expectedUpdatedAt', async () => {
		const v1Input = labPublishInputSchema.parse({
			category: 'ai',
			title: 'Release One',
			slug: 'release-one',
			summary: 'Initial summary',
			bodyMd: 'Live v1',
			status: 'published'
		});
		const v1 = await publishLabEntry(env.DB, 'owner', v1Input);
		const v2 = await publishLabEntry(env.DB, 'owner', {
			...v1Input,
			id: v1.id,
			title: 'Release Two',
			summary: 'Updated summary',
			bodyMd: 'Live v2',
			expectedUpdatedAt: v1.updatedAt,
			status: 'published'
		});

		await expect(
			restoreLabEntryRevision(env.DB, 'owner', v1.id, v1.updatedAt, v1.updatedAt)
		).rejects.toMatchObject({ status: 409 });

		await expect(
			restoreLabEntryRevision(env.DB, 'owner', v1.id, 999999, v2.updatedAt)
		).rejects.toMatchObject({ status: 404 });

		const staged = await restoreLabEntryRevision(env.DB, 'owner', v1.id, v1.updatedAt, v2.updatedAt);
		expect(staged).toMatchObject({
			title: 'Release One',
			summary: 'Initial summary',
			bodyMd: 'Live v1',
			status: 'draft',
			liveSlug: 'release-one'
		});

		// Live public entry must stay on Release Two until explicitly published.
		const publicEntry = await getPublishedLabEntryBySlug(env.DB, 'release-one');
		expect(publicEntry).toMatchObject({ title: 'Release Two', bodyMd: 'Live v2' });
	});

	it('compares live vs pending draft and discards the draft atomically', async () => {
		const liveInput = labPublishInputSchema.parse({
			category: 'ai',
			title: 'Original Post',
			slug: 'original-post',
			summary: 'Old summary',
			bodyMd: 'Old body',
			status: 'published'
		});
		const live = await publishLabEntry(env.DB, 'owner', liveInput);

		const noDiff = await compareLabEntryWithLive(env.DB, 'owner', live.id);
		expect(noDiff).toMatchObject({ hasDraft: false, changes: [] });

		const draft = await publishLabEntry(env.DB, 'owner', {
			...liveInput,
			id: live.id,
			expectedUpdatedAt: live.updatedAt,
			title: 'Draft Title',
			slug: 'renamed-post',
			summary: 'New summary',
			bodyMd: 'Much longer draft body content',
			featured: true,
			status: 'draft'
		});

		const diff = await compareLabEntryWithLive(env.DB, 'owner', live.id);
		expect(diff.hasDraft).toBe(true);
		expect(diff.changes.map((c) => c.field)).toEqual(
			expect.arrayContaining(['title', 'slug', 'summary', 'bodyMd', 'featured'])
		);

		await expect(
			discardLabEntryDraft(env.DB, 'owner', live.id, live.updatedAt)
		).rejects.toMatchObject({ status: 409 });

		const reverted = await discardLabEntryDraft(env.DB, 'owner', live.id, draft.updatedAt);
		expect(reverted).toMatchObject({
			title: 'Original Post',
			slug: 'original-post',
			status: 'published'
		});
		expect(reverted.liveSlug).toBeUndefined();
		expect(await getEditorialLabEntry(env.DB, 'owner', 'id', live.id)).toMatchObject({
			title: 'Original Post',
			status: 'published'
		});
		await expect(
			discardLabEntryDraft(env.DB, 'owner', live.id, draft.updatedAt)
		).rejects.toMatchObject({ status: 404 });
	});

	it('cascades revision deletes when a Lab entry is deleted', async () => {
		const base = labPublishInputSchema.parse({
			category: 'ai',
			title: 'First',
			slug: 'cascade-post',
			status: 'published'
		});
		const v1 = await publishLabEntry(env.DB, 'owner', base);
		await publishLabEntry(env.DB, 'owner', {
			...base,
			id: v1.id,
			title: 'Second',
			expectedUpdatedAt: v1.updatedAt,
			status: 'published'
		});

		expect(await listLabEntryRevisions(env.DB, v1.id)).toHaveLength(2);
		await deleteLabEntry(env.DB, v1.id);
		const remaining = sqlite
			.prepare(`SELECT COUNT(*) AS n FROM studio_entry_revisions WHERE entry_id = ?`)
			.get(v1.id) as { n: number };
		expect(remaining.n).toBe(0);
	});
});
