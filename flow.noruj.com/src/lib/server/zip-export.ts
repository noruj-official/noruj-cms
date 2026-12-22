import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { defaultDatabaseSchema } from '#lib/schemas.js';
import { pageToMarkdown } from '#lib/markdown.js';
import { crc32, ZipWriter } from '#lib/zip.js';
import { csvChunks } from './export.js';
import { downloadHeaders, safeFilename, uniqueName } from './filename.js';

// "Download everything": every live document as a .md file, every live database as a .csv file and, in a files/ folder,
// the images those documents use, as one STORE-only ZIP (see src/lib/zip.ts). It is built as a stream, one file at a
// time: D1 is read in small steps and an R2 image is held in memory only while it is written, so the Worker's memory
// stays flat however large the workspace is. The size and the number of files are checked up front and answered with a
// clear 413, because a status code cannot change once the first byte of the ZIP is on its way.

export const ZIP_MAX_BYTES = 50_000_000;
export const ZIP_MAX_FILES = 1000;
const DOCS_PER_READ = 10; // documents can be 1.5 MB each
const KEYS_PER_LOOKUP = 100;
// Markdown and CSV can be a little longer than the JSON they come from; this much slack is allowed while writing.
const WRITE_SLACK = 1.25;

type PagePlan = { id: string; kind: 'doc' | 'database'; title: string };
type ImagePlan = { key: string; name: string; size: number };
export type ZipPlan = { pages: PagePlan[]; images: ImagePlan[]; files: number; bytes: number };

const IMAGE_REF = /\/api\/files\/([A-Za-z0-9_-]{8,64}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/g;
const EXTENSION: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif' };

const tooLarge = (what: string): never =>
	error(413, `${what} The download holds up to ${ZIP_MAX_FILES.toLocaleString('en-US')} files and ${ZIP_MAX_BYTES / 1_000_000} MB. Export the pages you need one by one from their menu, or use the full backup (.json).`);

/** What would go into the ZIP. Throws a 413 when it would be too big. Reads documents only to find which images they use. */
export async function planEverything(userId: string): Promise<ZipPlan> {
	const db = env.DB;
	const stat = await db
		.prepare(
			`SELECT
			   (SELECT COUNT(*) FROM pages WHERE user_id = ?1 AND trashed_at IS NULL) AS pages,
			   (SELECT COALESCE(SUM(length(CAST(content AS BLOB))), 0) FROM pages WHERE user_id = ?1 AND trashed_at IS NULL AND kind = 'doc') AS doc_bytes,
			   (SELECT COALESCE(SUM(length(CAST(r.props AS BLOB))), 0) FROM db_rows r JOIN pages p ON p.id = r.page_id
			     WHERE r.user_id = ?1 AND p.user_id = ?1 AND p.trashed_at IS NULL) AS row_bytes`
		)
		.bind(userId)
		.first<{ pages: number; doc_bytes: number; row_bytes: number }>();
	const pageCount = stat?.pages ?? 0;
	const textBytes = (stat?.doc_bytes ?? 0) + (stat?.row_bytes ?? 0);
	if (pageCount > ZIP_MAX_FILES) tooLarge(`You have ${pageCount.toLocaleString('en-US')} pages.`);
	if (textBytes > ZIP_MAX_BYTES) tooLarge(`Your pages hold about ${Math.ceil(textBytes / 1_000_000)} MB of text.`);

	const { results: pages } = await db
		.prepare(`SELECT id, kind, title FROM pages WHERE user_id = ? AND trashed_at IS NULL ORDER BY created_at, id LIMIT ?`)
		.bind(userId, ZIP_MAX_FILES + 1)
		.all<PagePlan>();

	// which of the user's images the documents use (keys only, so memory stays flat)
	const wanted = new Set<string>();
	let after = '';
	for (;;) {
		const { results } = await db
			.prepare(`SELECT id, content FROM pages WHERE user_id = ?1 AND kind = 'doc' AND trashed_at IS NULL AND id > ?2 AND content GLOB '*/api/files/*' ORDER BY id LIMIT ?3`)
			.bind(userId, after, DOCS_PER_READ)
			.all<{ id: string; content: string | null }>();
		for (const d of results) for (const m of (d.content ?? '').matchAll(IMAGE_REF)) if (m[1]!.startsWith(`${userId}/`)) wanted.add(m[1]!);
		if (results.length < DOCS_PER_READ) break;
		after = results[results.length - 1]!.id;
	}

	const keys = [...wanted];
	const images: ImagePlan[] = [];
	let imageBytes = 0;
	for (let i = 0; i < keys.length; i += KEYS_PER_LOOKUP) {
		const { results } = await db
			.prepare(`SELECT key, content_type, size FROM files WHERE user_id = ?1 AND key IN (SELECT value FROM json_each(?2)) ORDER BY key`)
			.bind(userId, JSON.stringify(keys.slice(i, i + KEYS_PER_LOOKUP)))
			.all<{ key: string; content_type: string; size: number }>();
		for (const f of results) {
			images.push({ key: f.key, name: `files/${f.key.slice(f.key.indexOf('/') + 1)}.${EXTENSION[f.content_type] ?? 'bin'}`, size: f.size });
			imageBytes += f.size;
		}
	}

	const files = pages.length + images.length;
	const bytes = textBytes + imageBytes;
	if (files > ZIP_MAX_FILES) tooLarge(`The download would hold ${files.toLocaleString('en-US')} files (${pages.length.toLocaleString('en-US')} pages and ${images.length.toLocaleString('en-US')} images).`);
	if (bytes > ZIP_MAX_BYTES) tooLarge(`The download would be about ${Math.ceil(bytes / 1_000_000)} MB.`);
	return { pages, images, files, bytes };
}

/** `](/api/files/<key>)` in Markdown -> `](files/<uuid>.<ext>)`, for the images that are in the ZIP. */
export function relinkImages(markdown: string, names: Map<string, string>): string {
	return markdown.replace(/\]\(\/api\/files\/([A-Za-z0-9_-]+\/[0-9a-f-]{36})\)/g, (whole, key: string) => {
		const name = names.get(key);
		return name ? `](${name})` : whole;
	});
}

const encoder = new TextEncoder();

async function* zipBytes(userId: string, plan: ZipPlan): AsyncGenerator<Uint8Array> {
	const zip = new ZipWriter();
	const used = new Set<string>();
	const names = new Map(plan.images.map((i) => [i.key, i.name]));
	const limit = Math.ceil(ZIP_MAX_BYTES * WRITE_SLACK);
	let written = 0;
	const account = (n: number) => {
		written += n;
		if (written > limit) throw new RangeError('the download grew beyond its limit while it was being written');
	};
	const emit = function* (name: string, parts: Uint8Array[]): Generator<Uint8Array> {
		let crc = 0;
		let size = 0;
		for (const p of parts) {
			crc = crc32(p, crc);
			size += p.length;
		}
		account(size);
		yield zip.begin(name, size, crc);
		for (const p of parts) yield p;
	};

	for (const page of plan.pages) {
		if (page.kind === 'doc') {
			const row = await env.DB.prepare('SELECT title, content FROM pages WHERE id = ? AND user_id = ? AND trashed_at IS NULL AND kind = ?').bind(page.id, userId, 'doc').first<{ title: string; content: string | null }>();
			if (!row) continue; // deleted or trashed while the ZIP was being written
			let content: unknown = null;
			try {
				content = row.content ? JSON.parse(row.content) : null;
			} catch {
				/* unreadable content: the title alone */
			}
			yield* emit(uniqueName(row.title, 'md', used), [encoder.encode(relinkImages(pageToMarkdown(row.title, content), names))]);
		} else {
			const row = await env.DB.prepare('SELECT title, schema FROM pages WHERE id = ? AND user_id = ? AND trashed_at IS NULL AND kind = ?').bind(page.id, userId, 'database').first<{ title: string; schema: string | null }>();
			if (!row) continue;
			let schema = defaultDatabaseSchema();
			try {
				if (row.schema) schema = JSON.parse(row.schema);
			} catch {
				/* unreadable schema: the default columns */
			}
			const parts: Uint8Array[] = [];
			for await (const chunk of csvChunks(userId, page.id, schema.properties)) parts.push(encoder.encode(chunk)); // encoded at once: the text is dropped, only the bytes are kept
			yield* emit(uniqueName(row.title, 'csv', used), parts);
		}
	}

	for (const image of plan.images) {
		const obj = await env.FILES.get(image.key);
		if (!obj) continue; // the file is in the index but gone from the bucket
		yield* emit(image.name, [new Uint8Array(await obj.arrayBuffer())]);
	}
	yield zip.finish();
}

/** The ZIP as a download. `plan` comes from planEverything (called first, so a 413 is a real status code). */
export function everythingResponse(userId: string, plan: ZipPlan): Response {
	const gen = zipBytes(userId, plan);
	const body = new ReadableStream<Uint8Array>({
		async pull(controller) {
			try {
				const { value, done } = await gen.next();
				if (done) controller.close();
				else controller.enqueue(value);
			} catch (e) {
				controller.error(e);
			}
		},
		async cancel() {
			await gen.return(undefined);
		}
	});
	const date = new Date().toISOString().slice(0, 10);
	return new Response(body, { headers: downloadHeaders('application/zip', `${safeFilename(env.APP_NAME, 'workspace')}-everything-${date}`, 'zip', 'everything') });
}
