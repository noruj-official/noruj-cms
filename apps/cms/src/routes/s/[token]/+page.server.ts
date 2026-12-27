import { error } from '@sveltejs/kit';
import { getSharedPageByToken } from '#lib/server/sharing.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const page = await getSharedPageByToken(params.token);
	if (!page) error(404, 'Shared page not found or revoked');
	return { page };
};
