import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { parseBody, requireUser } from '#lib/server/http.js';
import {
	IntegrationValidationError,
	installIntegration,
	listIntegrations
} from '#lib/server/integrations/registry.js';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import type { RequestHandler } from './$types';

const installSchema = z
	.object({
		manifest: z.unknown(),
		enabled: z.boolean().optional(),
		config: z.record(z.string(), z.unknown()).optional(),
		approvePermissions: z.boolean().optional()
	})
	.strict();

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const integrations = await listIntegrations(user.id);
	return json({ integrations });
};

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	if (user.email.toLowerCase() !== publicSiteOwnerEmail()) {
		error(403, 'Only the site owner can install integrations');
	}
	const body = await parseBody(event, installSchema, 64_000);
	try {
		const installed = await installIntegration(user.id, body.manifest, {
			enabled: body.enabled,
			config: body.config,
			approvePermissions: body.approvePermissions
		});
		return json({ integration: installed }, { status: 201 });
	} catch (err) {
		if (err instanceof IntegrationValidationError) error(400, err.message);
		throw err;
	}
};
