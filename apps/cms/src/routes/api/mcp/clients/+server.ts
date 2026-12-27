import { json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { requireUser, parseBody } from '#lib/server/http.js';
import { disconnectMcpClient, listMcpClients } from '#lib/server/mcp-usage.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	return json(await listMcpClients(env.DB, user.id), { headers: { 'cache-control': 'private, no-store' } });
};

export const DELETE: RequestHandler = async (event) => {
	const user = requireUser(event);
	const { clientId } = await parseBody(event, z.object({ clientId: z.string().min(1) }), 8192);
	await disconnectMcpClient(env.DB, user.id, clientId);
	return new Response(null, { status: 204 });
};
