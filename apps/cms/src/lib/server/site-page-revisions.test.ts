import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:workers';
import { GET as publicSearch } from '../../routes/api/public/search/+server.js';
import {
	getPublicSitePageBySlug, getPublicSitePageSummaries, getPublicSitemapPages, getSitePageById,
	listPageRevisions, restorePageRevision, updateSitePage
} from './site-pages.js';

vi.mock('cloudflare:workers', () => ({ env: { ALLOWED_EMAILS: 'owner@example.test' } }));
let sqlite: DatabaseSync;
beforeEach(() => {
	sqlite = new DatabaseSync(':memory:');
	const dir = 'migrations/';
	for (const file of readdirSync(dir).filter(name => name.endsWith('.sql')).sort()) {
		if (file.startsWith('0031_')) {
			sqlite.exec(`
				INSERT INTO "user" VALUES ('owner','Test','owner@example.test',1,NULL,1,1);
				INSERT INTO site_pages(id,user_id,title,slug,status,show_in_nav,created_at,updated_at,published_at)
				VALUES ('p','owner','Original','original','published',1,1,2,2),
				       ('q','owner','Other','other','published',0,1,2,2),
				       ('x','second','Original private','original','published',1,1,2,2);
			`);
		}
		sqlite.exec(readFileSync(dir + file, 'utf8'));
	}
	const adapter = {
		prepare(query: string) {
			return { bind(...values: SQLInputValue[]) {
				const args: SQLInputValue[] = [];
				const stmt = sqlite.prepare(query.replace(/\?(\d+)/g, (_, n) => {
					args.push(values[Number(n) - 1]);
					return '?';
				}));
				const params = args.length ? args : values;
				return {
					first: async () => stmt.get(...params) ?? null,
					all: async () => ({ results: stmt.all(...params) }),
					run: async () => ({ meta: stmt.run(...params) })
				};
			} };
		}
	};
	Object.assign(env, { DB: adapter });
});
afterEach(() => sqlite.close());

async function search(q: string) {
	const res = await publicSearch({ url: new URL('https://example.test/?q=' + q), setHeaders() {} } as unknown as Parameters<typeof publicSearch>[0]);
	return (await res.json() as { pages: { title: string }[] }).pages;
}

it('keeps public navigation, URLs, blocks, SEO, search and sitemap stable while editing', async () => {
	const nav = await getPublicSitePageSummaries(env.DB);
	const sitemap = await getPublicSitemapPages(env.DB);
	const live = await getPublicSitePageBySlug(env.DB, 'original');
	expect(live?.title).toBe('Original');
	const draft = await updateSitePage('owner', 'p', {
		status: 'draft', title: 'Pending', slug: 'pending', expectedUpdatedAt: 2,
		showInNav: false, sortOrder: 8, seo: { noindex: true }, blocks: [{ type: 'hero', headline: 'Pending' }]
	});
	expect(draft).toMatchObject({ ok: true, page: { liveSlug: 'original', status: 'draft', slug: 'pending' } });
	expect(await getSitePageById('owner', 'p')).toMatchObject({ title: 'Pending', blockCount: 1 });
	expect(await getPublicSitePageBySlug(env.DB, 'original')).toEqual(live);
	expect(await getPublicSitePageBySlug(env.DB, 'pending')).toBeNull();
	expect(await getPublicSitePageSummaries(env.DB)).toEqual(nav);
	expect(await getPublicSitemapPages(env.DB)).toEqual(sitemap);
	expect(await search('pending')).toEqual([]);
	expect(await search('original')).toMatchObject([{ title: 'Original' }]);
	expect(await updateSitePage('owner', 'p', { status: 'published', expectedUpdatedAt: 2 })).toMatchObject({ status: 409 });
	expect(await updateSitePage('owner', 'q', { slug: 'pending', status: 'draft' })).toMatchObject({ status: 409 });
	expect(await updateSitePage('owner', 'q', { slug: 'pending', status: 'published' })).toMatchObject({ status: 409 });
	expect(await updateSitePage('owner', 'p', { status: 'published' })).toMatchObject({ ok: true });
	expect(await getPublicSitePageBySlug(env.DB, 'original')).toBeNull();
	expect(await getPublicSitePageBySlug(env.DB, 'pending')).toMatchObject({ title: 'Pending', blockCount: 1, showInNav: false });
	expect((await getPublicSitemapPages(env.DB)).map(p => p.slug)).not.toContain('pending');
});

it('stages rollback privately, rejects stale/foreign restores and keeps only 30 older releases', async () => {
	const release = await updateSitePage('owner', 'p', { title: 'Release', status: 'published' });
	if (!release.ok) throw new Error(release.error);
	const history = await listPageRevisions('owner', 'p');
	expect(history.map(v => v.title)).toEqual(['Release', 'Original']);
	expect(await listPageRevisions('second', 'p')).toEqual([]);
	expect(await restorePageRevision('second', 'p', 2, release.page.updatedAt)).toMatchObject({ status: 404 });
	expect(await restorePageRevision('owner', 'p', 2, 2)).toMatchObject({ status: 409 });
	expect(await restorePageRevision('owner', 'p', 2, release.page.updatedAt)).toMatchObject({ page: { status: 'draft', title: 'Original' } });
	expect((await getPublicSitePageBySlug(env.DB, 'original'))?.title).toBe('Release');
	await updateSitePage('owner', 'p', { status: 'published' });
	expect((await getPublicSitePageBySlug(env.DB, 'original'))?.title).toBe('Original');
	for (let i = 0; i < 35; i++) await updateSitePage('owner', 'p', { status: 'published', title: 'Version ' + i });
	expect(await listPageRevisions('owner', 'p')).toHaveLength(31);
});

it('keeps header changes private and switches back to built-in chrome only on explicit reset', async () => {
	sqlite.exec("UPDATE site_pages SET slug = '_header' WHERE user_id = 'owner' AND id = 'p'");
	await updateSitePage('owner', 'p', { title: 'Next header', status: 'draft' });
	expect((await getPublicSitePageBySlug(env.DB, '_header'))?.title).toBe('Original');
	const current = await getSitePageById('owner', 'p');
	await updateSitePage('owner', 'p', { status: 'draft', blocks: [], unpublish: true, expectedUpdatedAt: current?.updatedAt });
	expect(await getPublicSitePageBySlug(env.DB, '_header')).toBeNull();
	expect(await listPageRevisions('owner', 'p')).toMatchObject([{ title: 'Original', live: false }]);
});

it('keeps a renamed Lab draft private and promotes the saved snapshot with a version check', async () => {
	const { labPublishInputSchema } = await import('../lab.js');
	const { publishLabEntry, listLabEntries, getPublishedLabEntryBySlug, getEditorialLabEntry, setLabEntryStatus } = await import('./lab.js');
	const input = labPublishInputSchema.parse({ category: 'ai', title: 'First post', slug: 'first-post', status: 'published', bodyMd: 'Live' });
	const live = await publishLabEntry(env.DB, 'owner', input);
	const change = { ...input, id: live.id, expectedUpdatedAt: live.updatedAt, slug: 'new-post', bodyMd: 'Private', status: 'draft' as const };
	const draft = await publishLabEntry(env.DB, 'owner', change);
	expect(draft).toMatchObject({ liveSlug: 'first-post', slug: 'new-post', bodyMd: 'Private', status: 'draft' });
	expect(await getPublishedLabEntryBySlug(env.DB, 'first-post')).toMatchObject({ bodyMd: 'Live' });
	expect(await getPublishedLabEntryBySlug(env.DB, 'new-post')).toBeNull();
	expect(await listLabEntries(env.DB, 'owner')).toContainEqual(draft);
	expect(await getEditorialLabEntry(env.DB, 'owner', 'slug', 'new-post')).toEqual(draft);
	const { signPreviewToken } = await import('./preview-token.js');
	const { GET } = await import('../../routes/api/public/preview/+server.js');
	const secret = crypto.randomUUID();
	Object.assign(env, { BETTER_AUTH_SECRET: secret });
	const preview = async (slug: string) => {
		const { token } = await signPreviewToken({ slug, kind: 'entry', entryId: live.id }, secret);
		return GET({ url: new URL('https://example.test/?token=' + token), setHeaders() {} } as unknown as Parameters<typeof GET>[0]);
	};
	expect(await (await preview('new-post')).json()).toMatchObject({ entry: { bodyMd: 'Private' } });
	expect((await preview('first-post')).status).toBe(404);
	expect(await getEditorialLabEntry(env.DB, 'other', 'slug', 'new-post')).toBeNull();
	await expect(publishLabEntry(env.DB, 'owner', change)).rejects.toMatchObject({ status: 409 });
	await expect(setLabEntryStatus(env.DB, live.id, 'published', 'owner', live.updatedAt)).rejects.toMatchObject({ status: 409 });
	const released = await setLabEntryStatus(env.DB, live.id, 'published', 'owner', draft.updatedAt);
	expect(await getPublishedLabEntryBySlug(env.DB, 'new-post')).toMatchObject({ bodyMd: 'Private' });
	expect(await getPublishedLabEntryBySlug(env.DB, 'first-post')).toBeNull();
	expect(await listLabEntries(env.DB, 'owner')).toContainEqual(released);
	await setLabEntryStatus(env.DB, live.id, 'draft', 'owner', released.updatedAt);
	expect(await getPublishedLabEntryBySlug(env.DB, 'new-post')).toBeNull();
});
