import { json } from '@sveltejs/kit';
import { aiChatSchema, runAiChat } from '#lib/server/ai.js';
import { parseBody, requireUser } from '#lib/server/http.js';
import { requireIntegration } from '#lib/server/integrations/registry.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	await requireIntegration(user.id, 'ai-rag', 'AI & RAG');
	const body = await parseBody(event, aiChatSchema, 32_000);
	return json(await runAiChat(user.id, body));
};
