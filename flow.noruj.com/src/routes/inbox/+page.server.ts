import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { listContactMessages } from '#lib/server/noruj-lab.js';
import type { PageServerLoad } from './$types';

// Auth is enforced by hooks.server.ts (anonymous requests never get here).
export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) error(401, 'unauthorized');
	const messages = await listContactMessages(env.DB);
	return { messages };
};
