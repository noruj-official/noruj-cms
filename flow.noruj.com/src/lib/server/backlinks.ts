import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { docLinksTo, validPageId } from '#lib/editor/page-links.js';

// "Linked from": the live documents that mention a page (`pageMention`) or hold it as a sub-page card (`subPage`).
//
// Documents are stored as JSON text, so the lookup is two-step:
//   1. SQL prefilter  `content LIKE '%<uuid>%'`  (38 bytes: D1 refuses LIKE patterns over 50). It over-matches: any text that
//      merely contains the id, an image named after it, a mention of a similar page in a quote ... qualifies.
//   2. Each candidate is parsed and its nodes are walked (`docLinksTo`): only a real mention/sub-page node whose
//      `attrs.id` equals the page counts. No title or text is ever compared.
// Every query is scoped by user_id; a page that is not the caller's is a 404, exactly like GET /api/pages/:id.

export type Backlink = { id: string; title: string; icon: string | null; kind: 'doc' };

/** At most this many candidate documents are looked at, newest edit first. */
export const MAX_CANDIDATES = 200;
/** A document bigger than this (D1 rows cap at 2 MB; writes cap documents at 1.5 MB) is never parsed. */
export const MAX_PARSE_BYTES = 1_500_000;
/** Candidates are read in groups of at most this many characters of content, so memory stays small however many match. */
const BATCH_CHARS = 3_000_000;
const BATCH_ROWS = 50; // bound parameters per statement stay well under D1's limit of 100
/** Total content parsed per request; the rest of the candidates are skipped (only reachable with hundreds of huge documents). */
const TOTAL_CHARS = 30_000_000;

type Candidate = { id: string; title: string; icon: string | null; size: number };

export async function listBacklinks(userId: string, pageId: string): Promise<Backlink[]> {
	if (!validPageId(pageId)) error(404, 'page not found');
	const db = env.DB;
	const own = await db.prepare('SELECT id FROM pages WHERE id = ?1 AND user_id = ?2').bind(pageId, userId).first();
	if (!own) error(404, 'page not found');

	const { results } = await db
		.prepare(
			`SELECT id, title, icon, length(content) AS size FROM pages
			  WHERE user_id = ?1 AND kind = 'doc' AND trashed_at IS NULL AND id != ?2 AND content LIKE ?3
			  ORDER BY updated_at DESC LIMIT ?4`
		)
		.bind(userId, pageId, `%${pageId}%`, MAX_CANDIDATES)
		.all<Candidate>();

	// Group candidates into batches by size, then read and verify one batch at a time.
	const batches: Candidate[][] = [];
	let batch: Candidate[] = [];
	let chars = 0;
	let total = 0;
	for (const c of results) {
		if (c.size > MAX_PARSE_BYTES) continue;
		if (total + c.size > TOTAL_CHARS) break;
		if (batch.length > 0 && (batch.length >= BATCH_ROWS || chars + c.size > BATCH_CHARS)) {
			batches.push(batch);
			batch = [];
			chars = 0;
		}
		batch.push(c);
		chars += c.size;
		total += c.size;
	}
	if (batch.length > 0) batches.push(batch);

	const linked = new Set<string>();
	for (const group of batches) {
		const marks = group.map((_, i) => `?${i + 2}`).join(', ');
		const { results: rows } = await db
			.prepare(`SELECT id, content FROM pages WHERE user_id = ?1 AND id IN (${marks})`)
			.bind(userId, ...group.map((c) => c.id))
			.all<{ id: string; content: string | null }>();
		for (const row of rows) {
			if (!row.content) continue;
			try {
				if (docLinksTo(JSON.parse(row.content), pageId)) linked.add(row.id);
			} catch {
				/* unreadable content: it links to nothing */
			}
		}
	}
	return results.filter((c) => linked.has(c.id)).map((c) => ({ id: c.id, title: c.title, icon: c.icon, kind: 'doc' as const }));
}
