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

function escapeLikePattern(value: string): string {
	return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}

function toLabEntrySummaryView(row: SearchEntryRow): LabEntryView {
	return {
		id: row.id,
		sourcePageId: row.source_page_id,
		sourceRowId: row.source_row_id ?? null,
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

export const GET: RequestHandler = async ({ url, setHeaders }) => {
	setHeaders({
		'cache-control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=300',
		'access-control-allow-origin': '*'
	});

	const query = (url.searchParams.get('q') ?? '').trim().slice(0, 120);
	if (query.length < 2) {
		return json({ entries: [], query });
	}

	const rawLimit = url.searchParams.get('limit')?.trim();
	const parsedLimit = rawLimit ? Number(rawLimit) : 20;
	const limit = Number.isFinite(parsedLimit)
		? Math.min(Math.max(Math.trunc(parsedLimit), 1), 50)
		: 20;

	const pattern = `%${escapeLikePattern(query)}%`;

	const { results } = await env.DB.prepare(
		`SELECT e.id, e.source_page_id, e.source_row_id, e.route_id, r.slug AS route_slug,
		        e.slug, e.category, e.title, e.summary, e.cost_inr, e.cover_url,
		        e.status, e.featured, e.created_at, e.updated_at, e.published_at
		   FROM lab_entries e
		   LEFT JOIN site_routes r ON r.id = e.route_id
		  WHERE e.status = 'published'
		    AND (e.title LIKE ?1 ESCAPE '\\' OR e.summary LIKE ?1 ESCAPE '\\' OR e.body_md LIKE ?1 ESCAPE '\\')
		  ORDER BY e.featured DESC, e.published_at DESC
		  LIMIT ?2`
	)
		.bind(pattern, limit)
		.all<SearchEntryRow>();

	return json({
		entries: results.map(toLabEntrySummaryView),
		query
	});
};
