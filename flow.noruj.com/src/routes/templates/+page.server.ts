import { error } from '@sveltejs/kit';
import { listUserTemplates } from '#lib/server/templates.js';
import type { PageServerLoad } from './$types';

// Auth is enforced by hooks.server.ts (anonymous requests never get here); the list is the signed-in user's own.
// The built-in templates are static data shipped with the page (src/lib/templates/builtin.ts).
export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) error(401, 'unauthorized');
	return { mine: await listUserTemplates(locals.user.id) };
};
