import { error, json } from '@sveltejs/kit';
import { requireUser } from '#lib/server/http.js';
import { getVersion } from '#lib/server/versions.js';
import type { RequestHandler } from './$types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// GET -> one version including its content (editor JSON).
export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	if (!UUID.test(event.params.id) || !UUID.test(event.params.versionId)) error(404, 'version not found');
	return json(await getVersion(user.id, event.params.id, event.params.versionId));
};
