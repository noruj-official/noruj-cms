import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import { json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import type { LabEntryView } from '#lib/lab.js';
import type { RequestHandler } from './$types';

type SearchEntryRow = {
	id: string;
	source_page_id: string | null;
	source_row_id: string | null;
	route_id: string;
	route_slug: string | null;
	slug: string;
	category: string;
	title: string;
	summary: string;
	cost_inr: number;
	cover_url: string;
	status: 'draft' | 'published';
	featured: number;
	created_at: number;
	updated_at: number;
	published_at: number | null;
};

function toLabEntrySummaryView(row: SearchEntryRow): LabEntryView {
	return {
		id: row.id,
		sourcePageId: null,
		sourceRowId: null,
		routeId: row.route_id ?? 'lab',
		routeSlug: row.route_slug ?? undefined,
		slug: row.slug,
		category: row.category,
		title: row.title,
		summary: row.summary,
		problem: '',
		components: [],
		costInr: row.cost_inr,
		youtubeUrl: '',
		repoUrl: '',
		coverUrl: row.cover_url,
		bodyMd: '',
		results: '',
		status: row.status,
		featured: Boolean(row.featured),
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		publishedAt: row.published_at
	};
}

type SearchPageRow = {
	id: string;
	slug: string;
	title: string;
	description: string;
	seo_json: string;
	updated_at: number;
	published_at: number | null;
};

export const GET: RequestHandler = async ({ url, setHeaders }) => {
	setHeaders({
		'cache-control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=300',
		'access-control-allow-origin': '*'
	});

	const query = (url.searchParams.get('q') ?? '').trim().slice(0, 120);
	if (query.length < 2) {
		return json({ entries: [], pages: [], query });
	}

	const rawLimit = url.searchParams.get('limit')?.trim();
	const parsedLimit = rawLimit ? Number(rawLimit) : 20;
	const limit = Number.isFinite(parsedLimit)
		? Math.min(Math.max(Math.trunc(parsedLimit), 1), 50)
		: 20;

	const needle = query.toLowerCase();

	const [{ results }, { results: pageRows }] = await Promise.all([
		env.DB.prepare(
			`SELECT e.id, e.source_page_id, e.source_row_id, e.route_id, r.slug AS route_slug,
			        e.slug, e.category, e.title, e.summary, e.cost_inr, e.cover_url,
			        e.status, e.featured, e.created_at, e.updated_at, e.published_at
			   FROM studio_entries e
			   LEFT JOIN site_routes r ON r.id = e.route_id
			  WHERE e.status = 'published'
			    AND (instr(lower(e.title), ?1) > 0 OR instr(lower(e.summary), ?1) > 0 OR instr(lower(e.body_md), ?1) > 0)
			  ORDER BY e.featured DESC, e.published_at DESC
			  LIMIT ?2`
		)
			.bind(needle, limit)
			.all<SearchEntryRow>(),
		env.DB.prepare(
			`SELECT id, slug, title, description, seo_json, updated_at, published_at
			   FROM site_pages
			  WHERE status = 'published' AND user_id = (SELECT id FROM "user" WHERE email = ?3 COLLATE NOCASE)
			    AND slug NOT LIKE '\\_%' ESCAPE '\\'
			    AND (instr(lower(title), ?1) > 0 OR instr(lower(description), ?1) > 0 OR instr(lower(slug), ?1) > 0)
			  ORDER BY sort_order ASC, updated_at DESC
			  LIMIT ?2`
		)
			.bind(needle, limit, publicSiteOwnerEmail())
			.all<SearchPageRow>()
			.catch(() => ({ results: [] as SearchPageRow[] }))
	]);

	const pages = pageRows
		.filter((row) => {
			try {
				const seo = JSON.parse(row.seo_json) as { noindex?: boolean };
				return !seo.noindex;
			} catch {
				return true;
			}
		})
		.map((row) => ({
			id: row.id,
			slug: row.slug,
			path: row.slug === 'home' ? '/' : `/${row.slug}`,
			title: row.title,
			description: row.description,
			updatedAt: row.updated_at,
			publishedAt: row.published_at
		}));

	return json({
		entries: results.map(toLabEntrySummaryView),
		pages,
		query
	});
};
