import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { FORM_SUBMISSION_STATUSES } from '#ui/forms.js';
import {
	deleteFormSubmissions,
	getFormSubmission,
	updateFormSubmission
} from '#lib/server/forms.js';
import { parseBody, requireUser } from '#lib/server/http.js';
import type { RequestHandler } from './$types';

const updateSubSchema = z.object({
	status: z.enum(FORM_SUBMISSION_STATUSES).optional(),
	notes: z.string().max(4000).optional(),
	data: z.record(z.string(), z.unknown()).optional()
});

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const submission = await getFormSubmission(user.id, event.params.id, event.params.subId);
	if (!submission) error(404, 'Submission not found');
	return json({ submission });
};

export const PATCH: RequestHandler = async (event) => {
	const user = requireUser(event);
	const body = await parseBody(event, updateSubSchema, 32_000);
	const submission = await updateFormSubmission(
		user.id,
		event.params.id,
		event.params.subId,
		body
	);
	if (!submission) error(404, 'Submission not found');
	return json({ submission });
};

export const DELETE: RequestHandler = async (event) => {
	const user = requireUser(event);
	const deleted = await deleteFormSubmissions(user.id, event.params.id, [event.params.subId]);
	if (!deleted) error(404, 'Submission not found');
	return json({ ok: true });
};
