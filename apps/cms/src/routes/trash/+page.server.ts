import { error } from '@sveltejs/kit';
import { listTrashDetailed } from '#lib/server/trash.js';
import type { PageServerLoad } from './$types';

// Auth is enforced by hooks.server.ts (anonymous requests never get here).
export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) error(401, 'unauthorized');
	return await listTrashDetailed(locals.user.id);
};
