import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { parseBody, requireUser } from '#lib/server/http.js';
import {
	IntegrationValidationError,
	deleteIntegrationSecret,
	setIntegrationSecret
} from '#lib/server/integrations/registry.js';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import type { RequestHandler } from './$types';

const putSecretSchema = z
	.object({
		key: z.string().trim().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/),
		value: z.string().trim().min(1).max(2_000)
	})
	.strict();

const deleteSecretSchema = z
	.object({
		key: z.string().trim().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/)
	})
	.strict();

export const PUT: RequestHandler = async (event) => {
	const user = requireUser(event);
	if (user.email.toLowerCase() !== publicSiteOwnerEmail()) {
		error(403, 'Only the site owner can manage integration secrets');
	}
	const id = event.params.id;
	if (!id || !/^[a-z0-9][a-z0-9-]{1,47}$/.test(id)) error(400, 'invalid integration id');

	const body = await parseBody(event, putSecretSchema, 8_000);
	try {
		await setIntegrationSecret(user.id, id, body.key, body.value);
		return json({ ok: true, key: body.key });
	} catch (err) {
		if (err instanceof IntegrationValidationError) error(400, err.message);
		throw err;
	}
};

export const DELETE: RequestHandler = async (event) => {
	const user = requireUser(event);
	if (user.email.toLowerCase() !== publicSiteOwnerEmail()) {
		error(403, 'Only the site owner can manage integration secrets');
	}
	const id = event.params.id;
	if (!id || !/^[a-z0-9][a-z0-9-]{1,47}$/.test(id)) error(400, 'invalid integration id');

	const body = await parseBody(event, deleteSecretSchema, 4_000);
	try {
		await deleteIntegrationSecret(user.id, id, body.key);
		return json({ ok: true, key: body.key });
	} catch (err) {
		if (err instanceof IntegrationValidationError) error(400, err.message);
		throw err;
	}
};
