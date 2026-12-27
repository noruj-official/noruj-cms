import { error, json } from '@sveltejs/kit';
import { MAX_VERSIONS_PER_PAGE, SNAPSHOT_INTERVAL_MS } from '#lib/versions.js';
import { requireUser } from '#lib/server/http.js';
import { createManualVersion, listVersions } from '#lib/server/versions.js';
import type { RequestHandler } from './$types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const id = (raw: string) => (UUID.test(raw) ? raw : error(404, 'page not found'));

// GET  -> { versions: VersionSummary[] (newest first, no content), max, interval_ms }
export const GET: RequestHandler = async (event) => {
	const versions = await listVersions(requireUser(event).id, id(event.params.id));
	return json({ versions, max: MAX_VERSIONS_PER_PAGE, interval_ms: SNAPSHOT_INTERVAL_MS });
};

// POST -> "Save version": snapshot the current state now. 201 { version, created: true }, or 200 { version, created: false }
//         when the page is exactly what the newest version already holds.
export const POST: RequestHandler = async (event) => {
	const result = await createManualVersion(requireUser(event).id, id(event.params.id));
	return json(result, { status: result.created ? 201 : 200 });
};
