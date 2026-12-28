import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { parseBody, requireUser } from '#lib/server/http.js';
import {
	IntegrationValidationError,
	setIntegrationEnabled,
	uninstallIntegration,
	updateIntegrationConfig
} from '#lib/server/integrations/registry.js';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import type { RequestHandler } from './$types';

const patchSchema = z
	.object({
		enabled: z.boolean().optional(),
		config: z.record(z.string(), z.unknown()).optional()
	})
	.strict();

export const PATCH: RequestHandler = async (event) => {
	const user = requireUser(event);
	if (user.email.toLowerCase() !== publicSiteOwnerEmail()) {
		error(403, 'Only the site owner can modify integrations');
	}
	const id = event.params.id;
	if (!id || !/^[a-z0-9][a-z0-9-]{1,47}$/.test(id)) error(400, 'invalid integration id');

	const body = await parseBody(event, patchSchema, 32_000);
	if (body.config === undefined && body.enabled === undefined) {
		error(400, 'no changes provided');
	}
	try {
		const updated =
			body.config !== undefined
				? await updateIntegrationConfig(user.id, id, body.config, { enabled: body.enabled })
				: await setIntegrationEnabled(user.id, id, body.enabled!);
		return json({ integration: updated });
	} catch (err) {
		if (err instanceof IntegrationValidationError) error(400, err.message);
		throw err;
	}
};

export const DELETE: RequestHandler = async (event) => {
	const user = requireUser(event);
	if (user.email.toLowerCase() !== publicSiteOwnerEmail()) {
		error(403, 'Only the site owner can uninstall integrations');
	}
	const id = event.params.id;
	if (!id || !/^[a-z0-9][a-z0-9-]{1,47}$/.test(id)) error(400, 'invalid integration id');

	try {
		await uninstallIntegration(user.id, id);
		return json({ ok: true });
	} catch (err) {
		if (err instanceof IntegrationValidationError) error(400, err.message);
		throw err;
	}
};
