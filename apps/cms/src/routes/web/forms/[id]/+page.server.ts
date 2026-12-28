import { error } from '@sveltejs/kit';
import { getFormById, listFormSubmissions, listWorkspaceDatabases } from '#lib/server/forms.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	if (!locals.user) error(401, 'unauthorized');
	const form = await getFormById(locals.user.id, params.id);
	if (!form) error(404, 'Form not found');

	const [{ submissions, total }, databases] = await Promise.all([
		listFormSubmissions(locals.user.id, form.id, { limit: 100 }),
		listWorkspaceDatabases(locals.user.id)
	]);

	return { form, submissions, totalSubmissions: total, databases };
};
