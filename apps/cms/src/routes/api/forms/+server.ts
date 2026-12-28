import { json } from '@sveltejs/kit';
import { z } from 'zod';
import { FORM_STATUS_VALUES, type FormField, type FormPresetId } from '#ui/forms.js';
import { createForm, listForms } from '#lib/server/forms.js';
import { parseBody, requireUser } from '#lib/server/http.js';
import type { RequestHandler } from './$types';

const createSchema = z.object({
	title: z.string().trim().max(160).optional(),
	slug: z.string().trim().max(64).optional(),
	description: z.string().max(500).optional(),
	status: z.enum(FORM_STATUS_VALUES).optional(),
	preset: z
		.enum(['contact', 'newsletter', 'waitlist', 'feedback', 'quote', 'event_rsvp', 'blank'])
		.optional(),
	fields: z.array(z.record(z.string(), z.unknown())).max(40).optional(),
	settings: z.record(z.string(), z.unknown()).optional(),
	actions: z.record(z.string(), z.unknown()).optional()
});

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const forms = await listForms(user.id);
	return json({ forms });
};

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const body = await parseBody(event, createSchema, 64_000);
	const form = await createForm(user.id, {
		...body,
		preset: body.preset as FormPresetId | undefined,
		fields: body.fields as unknown as FormField[] | undefined
	});
	return json({ form }, { status: 201 });
};
