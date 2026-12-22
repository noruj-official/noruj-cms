import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { requireUser } from '#lib/server/http.js';
import { sweepImages } from '#lib/server/sweep.js';
import type { RequestHandler } from './$types';

const bodySchema = z.object({ dry_run: z.boolean().default(true) }).strict();

// POST /api/maintenance/sweep   { "dry_run": true | false }   (no body = dry run)
// Finds the signed-in user's stored images that no page, database row, cover or saved version refers to. With
// dry_run: true (the default) nothing is changed and the counts say what a clean-up would remove; with dry_run: false the
// unused images older than 24 hours are deleted from R2 and from the files table.
// -> { dry_run, files, in_use, unused, recent_unused, deleted, remaining }, each tally being { count, bytes }
export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const declared = Number(event.request.headers.get('content-length') ?? 0);
	if (declared > 1000) error(413, 'payload too large');
	const text = (await event.request.text()).trim();
	if (text.length > 1000) error(413, 'payload too large');
	let raw: unknown = {};
	if (text) {
		try {
			raw = JSON.parse(text);
		} catch {
			error(400, 'invalid JSON');
		}
	}
	const body = bodySchema.safeParse(raw);
	if (!body.success) error(400, body.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '));
	return json(await sweepImages(user.id, { dryRun: body.data.dry_run }), { headers: { 'Cache-Control': 'no-store' } });
};
