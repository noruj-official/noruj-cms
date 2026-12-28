import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { FORM_STATUS_VALUES, type FormField } from '#ui/forms.js';
import { deleteForm, duplicateForm, getFormById, updateForm } from '#lib/server/forms.js';
import { parseBody, requireUser } from '#lib/server/http.js';
import type { RequestHandler } from './$types';

const updateSchema = z.object({
	title: z.string().trim().max(160).optional(),
	slug: z.string().trim().max(64).optional(),
	description: z.string().max(500).optional(),
	status: z.enum(FORM_STATUS_VALUES).optional(),
	fields: z.array(z.record(z.string(), z.unknown())).max(40).optional(),
	settings: z.record(z.string(), z.unknown()).optional(),
	actions: z.record(z.string(), z.unknown()).optional()
});

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const form = await getFormById(user.id, event.params.id);
	if (!form) error(404, 'Form not found');
	return json({ form });
};

export const PATCH: RequestHandler = async (event) => {
	const user = requireUser(event);
	const body = await parseBody(event, updateSchema, 64_000);
	try {
		const form = await updateForm(user.id, event.params.id, {
			...body,
			fields: body.fields as unknown as FormField[] | undefined
		});
		if (!form) error(404, 'Form not found');
		return json({ form });
	} catch (err) {
		error(400, err instanceof Error ? err.message : 'Could not update form');
	}
};

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const copy = await duplicateForm(user.id, event.params.id);
	if (!copy) error(404, 'Form not found');
	return json({ form: copy }, { status: 201 });
};

export const DELETE: RequestHandler = async (event) => {
	const user = requireUser(event);
	const ok = await deleteForm(user.id, event.params.id);
	if (!ok) error(404, 'Form not found');
	return json({ ok: true });
};
