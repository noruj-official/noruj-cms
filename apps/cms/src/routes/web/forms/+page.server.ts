import { error } from '@sveltejs/kit';
import { listAllFormSubmissions, listForms } from '#lib/server/forms.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) error(401, 'unauthorized');
	const [forms, allSubmissions] = await Promise.all([
		listForms(locals.user.id),
		listAllFormSubmissions(locals.user.id, { limit: 150 })
	]);
	return { forms, allSubmissions };
};
