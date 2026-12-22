import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { extractDocText, fold, makeSnippet, MAX_ROW_BODY_CHARS, parseQuery, rowSearchText, rowTitle } from '#lib/search-text.js';
import type { SearchHit } from '#lib/schemas.js';

export const MAX_RESULTS = 50;
const MAX_QUERY_CHARS = 200;
/** Documents bigger than this get no excerpt (the title/body match itself still works). Bounds work per search. */
const MAX_SNIPPET_SOURCE_BYTES = 200_000;

type PageRow = { id: string; kind: 'doc' | 'database'; title: string; icon: string | null };
type RowRow = { id: string; page_id: string; props: string; page_title: string; page_icon: string | null };

/**
 * Substring search over the signed-in user's pages (title + document text) and database rows. Every word must appear
 * (AND), case-insensitively. Trashed pages and rows of trashed databases are excluded. All queries are scoped by
 * user_id; the index columns hold folded text written by workspace.ts / rows.ts on every save (see migration 0003). A
 * row's text is its title/text/url/date/number values, the NAMES of its select / multi-select choices, its checklist
 * items and the text of its body. A row hit carries `row_id` and the database's `page_id`: open `/p/<page_id>?row=<row_id>`.
 */
export async function searchWorkspace(userId: string, rawQuery: string, limit = 20): Promise<SearchHit[]> {
	if (rawQuery.length > MAX_QUERY_CHARS) error(400, 'query too long');
	const terms = parseQuery(rawQuery);
	if (terms.length === 0) error(400, 'empty query');
	const n = Math.min(Math.max(Math.trunc(limit) || 20, 1), MAX_RESULTS);
	const db = env.DB;

	// ?1 = user, ?2..?(k+1) = the words, ?(k+2) = limit. Numbered parameters may be reused within a statement.
	const p = (i: number) => `?${i + 2}`;
	const inTitle = terms.map((_, i) => `instr(search_title, ${p(i)}) > 0`).join(' AND ');
	const inPage = terms.map((_, i) => `(instr(search_title, ${p(i)}) > 0 OR instr(search_body, ${p(i)}) > 0)`).join(' AND ');
	const inRow = terms.map((_, i) => `instr(r.search_text, ${p(i)}) > 0`).join(' AND ');
	const limitParam = `?${terms.length + 2}`;

	const [pages, rows] = await db.batch<PageRow | RowRow>([
		db
			.prepare(
				`SELECT id, kind, title, icon FROM pages
				  WHERE user_id = ?1 AND trashed_at IS NULL AND ${inPage}
				  ORDER BY (${inTitle}) DESC, favorite DESC, updated_at DESC LIMIT ${limitParam}`
			)
			.bind(userId, ...terms, n),
		db
			.prepare(
				`SELECT r.id, r.page_id, r.props, p.title AS page_title, p.icon AS page_icon
				   FROM db_rows r JOIN pages p ON p.id = r.page_id AND p.user_id = ?1
				  WHERE r.user_id = ?1 AND p.trashed_at IS NULL AND ${inRow}
				  ORDER BY r.updated_at DESC LIMIT ${limitParam}`
			)
			.bind(userId, ...terms, n)
	]);
	const pageHits = pages!.results as PageRow[];
	const rowHits = rows!.results as RowRow[];

	// Share the result list: pages first, but keep room for matching rows (tasks) when there are some.
	const rowSlots = Math.min(rowHits.length, Math.max(5, n - pageHits.length));
	const pageSlots = Math.min(pageHits.length, n - rowSlots);

	// Excerpts come from the original-case document text, fetched for just the documents that are being returned.
	const shownPages = pageHits.slice(0, pageSlots);
	const shownRows = rowHits.slice(0, rowSlots);
	const docIds = shownPages.filter((h) => h.kind === 'doc').map((h) => h.id);
	const rowPageIds = [...new Set(shownRows.map((r) => r.page_id))];
	const excerpts = new Map<string, string>();
	const schemas = new Map<string, { id: string; type: string; options?: { id: string; name: string }[] }[]>();
	const lookups: D1PreparedStatement[] = [];
	if (docIds.length > 0) {
		const marks = docIds.map((_, i) => `?${i + 2}`).join(', ');
		lookups.push(db.prepare(`SELECT id, content FROM pages WHERE user_id = ?1 AND id IN (${marks}) AND length(content) <= ${MAX_SNIPPET_SOURCE_BYTES}`).bind(userId, ...docIds));
	}
	if (rowPageIds.length > 0) {
		lookups.push(db.prepare('SELECT id, schema FROM pages WHERE user_id = ?1 AND id IN (SELECT value FROM json_each(?2))').bind(userId, JSON.stringify(rowPageIds)));
	}
	if (lookups.length > 0) {
		const found = await db.batch<{ id: string; content?: string; schema?: string | null }>(lookups);
		let at = 0;
		if (docIds.length > 0) {
			for (const r of found[at++]!.results) {
				try {
					excerpts.set(r.id, makeSnippet(extractDocText(JSON.parse(r.content!)), terms));
				} catch {
					/* unreadable content: no excerpt */
				}
			}
		}
		if (rowPageIds.length > 0) {
			for (const r of found[at]!.results) {
				try {
					schemas.set(r.id, (JSON.parse(r.schema ?? '{"properties":[]}') as { properties: { id: string; type: string }[] }).properties);
				} catch {
					schemas.set(r.id, []);
				}
			}
		}
	}

	// A row that matched only through its body has no excerpt in its values: read the bodies of just those rows.
	const rowTexts = new Map<string, { title: string; text: string }>();
	const needBody: string[] = [];
	for (const r of shownRows) {
		const props = JSON.parse(r.props) as Record<string, unknown>;
		const properties = schemas.get(r.page_id) ?? [];
		const text = rowSearchText(properties, props);
		rowTexts.set(r.id, { title: rowTitle(properties, props), text });
		const folded = fold(text);
		if (!terms.some((t) => folded.includes(t))) needBody.push(r.id);
	}
	if (needBody.length > 0) {
		const { results } = await db
			.prepare(`SELECT id, content FROM db_rows WHERE user_id = ?1 AND id IN (SELECT value FROM json_each(?2)) AND length(content) <= ${MAX_SNIPPET_SOURCE_BYTES}`)
			.bind(userId, JSON.stringify(needBody))
			.all<{ id: string; content: string }>();
		for (const r of results) {
			try {
				const t = rowTexts.get(r.id);
				if (t) t.text = extractDocText(JSON.parse(r.content), MAX_ROW_BODY_CHARS);
			} catch {
				/* unreadable body: no excerpt */
			}
		}
	}

	const hits: SearchHit[] = shownPages.map((h) => ({
		type: 'page',
		id: h.id,
		page_id: h.id,
		row_id: null,
		kind: h.kind,
		title: h.title,
		icon: h.icon,
		context: null,
		snippet: excerpts.get(h.id) ?? ''
	}));
	for (const r of shownRows) {
		const t = rowTexts.get(r.id)!;
		hits.push({
			type: 'row',
			id: r.id,
			page_id: r.page_id,
			row_id: r.id,
			kind: 'database',
			title: t.title,
			icon: r.page_icon,
			context: r.page_title,
			snippet: makeSnippet(t.text, terms)
		});
	}
	return hits;
}
