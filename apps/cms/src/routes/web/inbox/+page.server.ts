import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { listContactMessages } from '#lib/server/lab.js';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import type { PageServerLoad } from './$types';

// Auth is enforced by hooks.server.ts (anonymous requests never get here).
export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) error(401, 'unauthorized');
	if (locals.user.email.toLowerCase() !== publicSiteOwnerEmail()) {
		error(403, 'Only the site owner can access the contact inbox');
	}
	const messages = await listContactMessages(env.DB);
	return { messages };
};
