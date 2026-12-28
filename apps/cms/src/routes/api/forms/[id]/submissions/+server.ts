import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { FORM_SUBMISSION_STATUSES, type FormSubmissionStatus } from '#ui/forms.js';
import {
	bulkUpdateSubmissionStatus,
	createFormSubmission,
	deleteFormSubmissions,
	getFormById,
	listFormSubmissions,
	validateSubmissionData
} from '#lib/server/forms.js';
import { parseBody, requireUser } from '#lib/server/http.js';
import type { RequestHandler } from './$types';

const createSubmissionSchema = z.object({
	data: z.record(z.string(), z.unknown()),
	status: z.enum(FORM_SUBMISSION_STATUSES).optional(),
	notes: z.string().max(4000).optional(),
	runActions: z.boolean().optional()
});

const bulkStatusSchema = z.object({
	ids: z.array(z.string().min(1).max(64)).min(1).max(200),
	status: z.enum(FORM_SUBMISSION_STATUSES)
});

const bulkDeleteSchema = z.object({
	ids: z.array(z.string().min(1).max(64)).min(1).max(200)
});

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const form = await getFormById(user.id, event.params.id);
	if (!form) error(404, 'Form not found');

	const statusRaw = event.url.searchParams.get('status');
	const status =
		statusRaw && FORM_SUBMISSION_STATUSES.includes(statusRaw as FormSubmissionStatus)
			? (statusRaw as FormSubmissionStatus)
			: undefined;
	const q = event.url.searchParams.get('q') ?? undefined;
	const limit = Number(event.url.searchParams.get('limit') ?? 50) || 50;
	const offset = Number(event.url.searchParams.get('offset') ?? 0) || 0;

	const result = await listFormSubmissions(user.id, form.id, { status, q, limit, offset });
	return json(result);
};

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const form = await getFormById(user.id, event.params.id);
	if (!form) error(404, 'Form not found');

	const body = await parseBody(event, createSubmissionSchema, 32_000);
	const validated = validateSubmissionData(form.fields, body.data);
	if (!validated.ok) {
		return json({ message: validated.message, fieldErrors: validated.fieldErrors }, { status: 400 });
	}
	const submission = await createFormSubmission(form, validated.data, {
		status: body.status ?? 'read',
		notes: body.notes ?? '',
		meta: { submittedAt: Date.now(), sourcePath: 'cms-manual' },
		runActions: body.runActions ?? false
	});
	return json({ submission }, { status: 201 });
};

export const PATCH: RequestHandler = async (event) => {
	const user = requireUser(event);
	const form = await getFormById(user.id, event.params.id);
	if (!form) error(404, 'Form not found');
	const body = await parseBody(event, bulkStatusSchema, 16_000);
	const updated = await bulkUpdateSubmissionStatus(user.id, form.id, body.ids, body.status);
	return json({ ok: true, updated });
};

export const DELETE: RequestHandler = async (event) => {
	const user = requireUser(event);
	const form = await getFormById(user.id, event.params.id);
	if (!form) error(404, 'Form not found');
	const body = await parseBody(event, bulkDeleteSchema, 16_000);
	const deleted = await deleteFormSubmissions(user.id, form.id, body.ids);
	return json({ ok: true, deleted });
};
