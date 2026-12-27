import { json } from '@sveltejs/kit';
import { aiCapabilities, aiSettingsSchema, getAiSettings, saveAiSettings } from '#lib/server/ai.js';
import { parseBody, requireUser } from '#lib/server/http.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const settings = await getAiSettings(user.id);
	return json({ ...settings, ...aiCapabilities() });
};

export const PUT: RequestHandler = async (event) => {
	const user = requireUser(event);
	const body = await parseBody(event, aiSettingsSchema, 4096);
	const saved = await saveAiSettings(user.id, body);
	return json({ ...saved, ...aiCapabilities() });
};
