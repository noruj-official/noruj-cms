import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:workers';
import { siteRouteInputSchema, labPublishInputSchema } from '../lab.js';
import { deleteSiteRoute, listSiteRoutes, publishLabEntry, upsertSiteRoute } from './lab.js';
import { saveSiteContent } from './site-content.js';
import { createSitePage, updateSitePage } from './site-pages.js';

vi.mock('cloudflare:workers', () => ({
	env: { ALLOWED_EMAILS: 'owner@example.test', ADMIN_EMAIL: 'owner@example.test' }
}));

let sqlite: DatabaseSync;

beforeEach(() => {
	sqlite = new DatabaseSync(':memory:');
	const dir = 'migrations/';
	for (const file of readdirSync(dir).filter((name) => name.endsWith('.sql')).sort()) {
		if (file.startsWith('0032_')) {
			sqlite.exec(`
				INSERT INTO "user" VALUES ('owner','Owner','owner@example.test',1,NULL,1,1);
			`);
		}
		sqlite.exec(readFileSync(dir + file, 'utf8'));
	}
	const makePrepared = (query: string, values: SQLInputValue[] = []) => {
		const exec = () => {
			const args: SQLInputValue[] = [];
			const stmt = sqlite.prepare(
				query.replace(/\?(\d+)/g, (_, n) => {
					args.push(values[Number(n) - 1]);
					return '?';
				})
			);
			const params = args.length ? args : values;
			return { stmt, params };
		};
		return {
			bind: (...next: SQLInputValue[]) => makePrepared(query, next),
			first: async () => {
				const { stmt, params } = exec();
				return stmt.get(...params) ?? null;
			},
			all: async () => {
				const { stmt, params } = exec();
				return { results: stmt.all(...params) };
			},
			run: async () => {
				const { stmt, params } = exec();
				return { meta: stmt.run(...params) };
			},
			_runSync: () => {
				const { stmt, params } = exec();
				return { meta: stmt.run(...params) };
			}
		};
	};
	const adapter = {
		prepare: (query: string) => makePrepared(query),
		batch: async (stmts: Array<{ _runSync: () => { meta: unknown } }>) => {
			sqlite.exec('BEGIN IMMEDIATE');
			try {
				const out = stmts.map((s) => s._runSync());
				sqlite.exec('COMMIT');
				return out;
			} catch (err) {
				sqlite.exec('ROLLBACK');
				throw err;
			}
		}
	};
	Object.assign(env, { DB: adapter });
});

afterEach(() => sqlite.close());

describe('site_routes settings, explicit aliases, atomicity, and collision guards', () => {
	it('renames studio keeping stable id, stores explicit aliases, layout, filter flag, and preserves across brand saves', async () => {
		const updated = await upsertSiteRoute(
			env.DB,
			siteRouteInputSchema.parse({
				id: 'studio',
				slug: 'journal',
				label: 'Journal',
				description: 'Notes and learning logs.',
				kind: 'collection',
				visibleInNav: false,
				layout: 'list',
				showCategoryFilters: false,
				previousSlugs: ['studio', 'blog']
			})
		);

		expect(updated.id).toBe('studio');
		expect(updated.slug).toBe('journal');
		expect(updated.label).toBe('Journal');
		expect(updated.visibleInNav).toBe(false);
		expect(updated.layout).toBe('list');
		expect(updated.showCategoryFilters).toBe(false);
		expect(updated.previousSlugs).toEqual(['studio', 'blog']);

		// Unrelated metadata inside site_content_json survives route updates and brand saves.
		await saveSiteContent('owner', { brand: { name: 'My Brand' } });
		const routes = await listSiteRoutes(env.DB);
		const studio = routes.find((r) => r.id === 'studio');
		expect(studio?.layout).toBe('list');
		expect(studio?.showCategoryFilters).toBe(false);
		expect(studio?.previousSlugs).toEqual(['studio', 'blog']);
	});

	it('rejects conflicting alias BEFORE any write leaving routes and aliases unchanged', async () => {
		await upsertSiteRoute(
			env.DB,
			siteRouteInputSchema.parse({
				id: 'studio',
				slug: 'journal',
				label: 'Journal',
				kind: 'collection',
				previousSlugs: ['studio', 'blog']
			})
		);

		const beforeRoutes = await listSiteRoutes(env.DB);

		// Creating a NEW route with a conflicting alias must fail 409 AND NOT persist the new route!
		await expect(
			upsertSiteRoute(
				env.DB,
				siteRouteInputSchema.parse({
					slug: 'notes',
					label: 'Notes',
					kind: 'collection',
					previousSlugs: ['blog']
				})
			)
		).rejects.toMatchObject({ status: 409 });

		const afterCreateFail = await listSiteRoutes(env.DB);
		expect(afterCreateFail.find((r) => r.slug === 'notes')).toBeUndefined();
		expect(afterCreateFail).toEqual(beforeRoutes);

		// Creating a NEW route whose canonical slug collides with another route's alias must fail 409 and NOT steal the alias!
		await expect(
			upsertSiteRoute(
				env.DB,
				siteRouteInputSchema.parse({
					slug: 'blog',
					label: 'Blog',
					kind: 'collection'
				})
			)
		).rejects.toMatchObject({ status: 409 });

		const afterStealAttempt = await listSiteRoutes(env.DB);
		expect(afterStealAttempt.find((r) => r.id === 'studio')?.previousSlugs).toEqual(['studio', 'blog']);
		expect(afterStealAttempt.find((r) => r.slug === 'blog')).toBeUndefined();
	});

	it('rejects reserved slugs including search and home for both canonical slugs and aliases', () => {
		expect(() => siteRouteInputSchema.parse({ slug: 'search', label: 'Search' })).toThrow();
		expect(() => siteRouteInputSchema.parse({ slug: 'home', label: 'Home' })).toThrow();
		expect(() =>
			siteRouteInputSchema.parse({ slug: 'notes', label: 'Notes', previousSlugs: ['search'] })
		).toThrow();
		expect(() =>
			siteRouteInputSchema.parse({ slug: 'notes', label: 'Notes', previousSlugs: ['home'] })
		).toThrow();
	});

	it('creates arbitrary collections and allows assigning posts to them', async () => {
		const created = await upsertSiteRoute(
			env.DB,
			siteRouteInputSchema.parse({
				slug: 'notes',
				label: 'Field Notes',
				description: 'Short notes.',
				kind: 'collection',
				layout: 'list',
				showCategoryFilters: false
			})
		);

		const entry = await publishLabEntry(
			env.DB,
			'owner',
			labPublishInputSchema.parse({
				routeId: created.id,
				category: 'ai',
				title: 'First Note',
				slug: 'first-note',
				bodyMd: 'Hello notes',
				status: 'published'
			})
		);

		expect(entry.routeId).toBe(created.id);
		expect(entry.routeSlug).toBe('notes');
	});

	it('prevents page and collection/alias collisions in both directions', async () => {
		await upsertSiteRoute(
			env.DB,
			siteRouteInputSchema.parse({
				id: 'studio',
				slug: 'journal',
				label: 'Journal',
				kind: 'collection',
				previousSlugs: ['blog']
			})
		);

		// Direction 1: page colliding with active collection slug or alias
		const pageOnActive = await createSitePage('owner', {
			title: 'Journal',
			slug: 'journal',
			description: '',
			status: 'draft',
			showInNav: false,
			sortOrder: 0,
			seo: {},
			blocks: []
		});
		expect(pageOnActive.ok).toBe(false);
		if (!pageOnActive.ok) expect(pageOnActive.status).toBe(409);

		const pageOnAlias = await createSitePage('owner', {
			title: 'Blog',
			slug: 'blog',
			description: '',
			status: 'draft',
			showInNav: false,
			sortOrder: 0,
			seo: {},
			blocks: []
		});
		expect(pageOnAlias.ok).toBe(false);
		if (!pageOnAlias.ok) expect(pageOnAlias.status).toBe(409);

		// Creating a non-colliding page succeeds, but renaming it onto a collection alias fails 409.
		const legalPage = await createSitePage('owner', {
			title: 'Privacy',
			slug: 'privacy',
			description: '',
			status: 'published',
			showInNav: false,
			sortOrder: 10,
			seo: {},
			blocks: []
		});
		expect(legalPage.ok).toBe(true);
		if (legalPage.ok) {
			const renameRes = await updateSitePage('owner', legalPage.page.id, { slug: 'blog' });
			expect(renameRes.ok).toBe(false);
			if (!renameRes.ok) expect(renameRes.status).toBe(409);
		}

		// Direction 2: collection slug or alias colliding with existing page ('privacy')
		await expect(
			upsertSiteRoute(
				env.DB,
				siteRouteInputSchema.parse({
					slug: 'privacy',
					label: 'Privacy',
					kind: 'collection'
				})
			)
		).rejects.toMatchObject({ status: 409 });

		await expect(
			upsertSiteRoute(
				env.DB,
				siteRouteInputSchema.parse({
					id: 'studio',
					slug: 'journal',
					label: 'Journal',
					kind: 'collection',
					previousSlugs: ['privacy']
				})
			)
		).rejects.toMatchObject({ status: 409 });

		// Redirect collision
		sqlite.exec(`
			INSERT INTO site_redirects (id, user_id, from_path, to_path, status_code, enabled, created_at, updated_at)
			VALUES ('r-leg', 'owner', '/legacy', '/journal', 308, 1, 1, 1);
		`);
		await expect(
			upsertSiteRoute(
				env.DB,
				siteRouteInputSchema.parse({
					id: 'studio',
					slug: 'journal',
					label: 'Journal',
					kind: 'collection',
					previousSlugs: ['legacy']
				})
			)
		).rejects.toMatchObject({ status: 409 });
	});

	it('prevents deleting built-in studio route', async () => {
		await expect(deleteSiteRoute(env.DB, 'studio', 'owner')).rejects.toMatchObject({ status: 400 });
	});

	it('fails closed when site owner is missing, settings read fails, or alias cap is exceeded', async () => {
		// Malformed site_settings JSON must fail closed without inserting the new route.
		sqlite.exec(`
			INSERT INTO site_settings (user_id, site_content_json, updated_at)
			VALUES ('owner', '{bad json', 1);
		`);
		await expect(
			upsertSiteRoute(
				env.DB,
				siteRouteInputSchema.parse({
					slug: 'notes',
					label: 'Notes',
					kind: 'collection',
					previousSlugs: ['old-notes']
				})
			)
		).rejects.toThrow();
		const afterMalformed = sqlite.prepare(`SELECT COUNT(*) AS n FROM site_routes WHERE slug = 'notes'`).get() as { n: number };
		expect(afterMalformed.n).toBe(0);

		// Restore valid settings with 20 aliases on studio, then renaming must return 400 rather than dropping an alias.
		const twentyAliases = Array.from({ length: 20 }, (_, i) => `old-${i + 1}`);
		sqlite.prepare(`UPDATE site_settings SET site_content_json = ? WHERE user_id = 'owner'`).run(
			JSON.stringify({ collections: { studio: { layout: 'grid', showCategoryFilters: true, previousSlugs: twentyAliases } } })
		);
		await expect(
			upsertSiteRoute(
				env.DB,
				siteRouteInputSchema.parse({
					id: 'studio',
					slug: 'journal',
					label: 'Journal',
					kind: 'collection'
				})
			)
		).rejects.toMatchObject({ status: 400 });
		const studioSlug = sqlite.prepare(`SELECT slug FROM site_routes WHERE id = 'studio'`).get() as { slug: string };
		expect(studioSlug.slug).toBe('studio');

		// Missing owner row must fail closed without inserting the new route.
		sqlite.exec(`DELETE FROM site_settings WHERE user_id = 'owner'; DELETE FROM "user" WHERE id = 'owner';`);
		await expect(
			upsertSiteRoute(
				env.DB,
				siteRouteInputSchema.parse({
					slug: 'orphan',
					label: 'Orphan',
					kind: 'collection',
					previousSlugs: ['old-orphan']
				})
			)
		).rejects.toMatchObject({ status: 500 });
		const afterMissingOwner = sqlite.prepare(`SELECT COUNT(*) AS n FROM site_routes WHERE slug = 'orphan'`).get() as { n: number };
		expect(afterMissingOwner.n).toBe(0);
	});
});
