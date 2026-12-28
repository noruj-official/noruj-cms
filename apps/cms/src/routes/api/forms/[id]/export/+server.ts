import { error, json } from '@sveltejs/kit';
import { FORM_SUBMISSION_STATUSES, type FormSubmissionStatus } from '#ui/forms.js';
import { exportFormSubmissionsCsv, getFormById, listFormSubmissions } from '#lib/server/forms.js';
import { requireUser } from '#lib/server/http.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const form = await getFormById(user.id, event.params.id);
	if (!form) error(404, 'Form not found');

	const format = event.url.searchParams.get('format') === 'json' ? 'json' : 'csv';
	const statusRaw = event.url.searchParams.get('status');
	const status =
		statusRaw && FORM_SUBMISSION_STATUSES.includes(statusRaw as FormSubmissionStatus)
			? (statusRaw as FormSubmissionStatus)
			: undefined;

	if (format === 'json') {
		const { submissions } = await listFormSubmissions(user.id, form.id, { status, limit: 200 });
		return json(
			{ form: { id: form.id, slug: form.slug, title: form.title }, submissions },
			{
				headers: {
					'content-disposition': `attachment; filename="${form.slug}-submissions.json"`,
					'x-content-type-options': 'nosniff'
				}
			}
		);
	}

	const csv = await exportFormSubmissionsCsv(user.id, form.id, { status });
	return new Response(csv, {
		status: 200,
		headers: {
			'content-type': 'text/csv; charset=utf-8',
			'content-disposition': `attachment; filename="${form.slug}-submissions.csv"`,
			'x-content-type-options': 'nosniff'
		}
	});
};
