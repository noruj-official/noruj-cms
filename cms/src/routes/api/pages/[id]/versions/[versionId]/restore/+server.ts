import { error, json } from '@sveltejs/kit';
import { requireUser } from '#lib/server/http.js';
import { restoreVersion } from '#lib/server/versions.js';
import type { RequestHandler } from './$types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// POST -> snapshot the current state (reason "restore"), then replace title + content with the version's.
//         { page: Page, snapshot: VersionSummary | null }
//         A locked page answers 423 before anything is written (no snapshot, no change); unlock it first.
export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	if (!UUID.test(event.params.id) || !UUID.test(event.params.versionId)) error(404, 'version not found');
	return json(await restoreVersion(user.id, event.params.id, event.params.versionId));
};
