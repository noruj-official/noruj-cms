import {
	getMcpPrompt,
	MCP_PROMPTS,
	MCP_RESOURCES,
	readMcpResource,
	SERVER_DESCRIPTION,
	SERVER_INSTRUCTIONS,
	SERVER_NAME,
	SERVER_TITLE,
	SERVER_VERSION
} from './context.js';
import { getMcpIssuer, type McpUser } from './oauth.js';
import { callMcpTool, listToolsForClient } from './tools.js';

export const SUPPORTED_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] as const;
export const DEFAULT_PROTOCOL_VERSION = '2025-06-18';

interface JsonRpcRequest {
	jsonrpc?: string;
	id?: string | number | null;
	method?: string;
	params?: Record<string, unknown>;
}

interface JsonRpcResponse {
	jsonrpc: '2.0';
	id: string | number | null;
	result?: unknown;
	error?: { code: number; message: string; data?: unknown };
}

function ok(id: string | number | null, result: unknown): JsonRpcResponse {
	return { jsonrpc: '2.0', id, result };
}

function fail(id: string | number | null, code: number, message: string, data?: unknown): JsonRpcResponse {
	return { jsonrpc: '2.0', id, error: { code, message, ...(data !== undefined ? { data } : {}) } };
}

export async function handleJsonRpcMessage(
	msg: unknown,
	user: McpUser
): Promise<JsonRpcResponse | null> {
	if (!msg || typeof msg !== 'object') {
		return fail(null, -32600, 'Invalid JSON-RPC request');
	}
	const req = msg as JsonRpcRequest;
	if (req.jsonrpc !== '2.0' || typeof req.method !== 'string') {
		return fail(req.id ?? null, -32600, 'Invalid JSON-RPC 2.0 message');
	}

	const isNotification = req.id === undefined;
	const id = req.id ?? null;
	const params = req.params && typeof req.params === 'object' ? req.params : {};

	// Notifications return no body
	if (isNotification || req.method.startsWith('notifications/')) {
		return null;
	}

	switch (req.method) {
		case 'initialize': {
			const requested = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
			const negotiated = (SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requested)
				? requested
				: DEFAULT_PROTOCOL_VERSION;
			return ok(id, {
				protocolVersion: negotiated,
				capabilities: {
					tools: { listChanged: false },
					resources: { subscribe: false, listChanged: false },
					prompts: { listChanged: false }
				},
				serverInfo: {
					name: SERVER_NAME,
					title: SERVER_TITLE,
					version: SERVER_VERSION,
					description: SERVER_DESCRIPTION,
					websiteUrl: getMcpIssuer()
				},
				instructions: SERVER_INSTRUCTIONS
			});
		}

		case 'ping':
			return ok(id, {});

		case 'tools/list':
			return ok(id, { tools: listToolsForClient() });

		case 'tools/call': {
			const name = typeof params.name === 'string' ? params.name : '';
			const args = params.arguments && typeof params.arguments === 'object' ? (params.arguments as Record<string, unknown>) : {};
			if (!name) return fail(id, -32602, 'Missing tool name');
			const result = await callMcpTool(name, args, user);
			return ok(id, result);
		}

		case 'resources/list':
			return ok(id, { resources: MCP_RESOURCES });

		case 'resources/templates/list':
			return ok(id, { resourceTemplates: [] });

		case 'resources/read': {
			const uri = typeof params.uri === 'string' ? params.uri : '';
			if (!uri) return fail(id, -32602, 'Missing resource uri');
			const res = await readMcpResource(uri, user);
			if (!res) return fail(id, -32002, `Resource not found: ${uri}`);
			return ok(id, {
				contents: [{ uri, mimeType: res.mimeType, text: res.text }]
			});
		}

		case 'prompts/list':
			return ok(id, { prompts: MCP_PROMPTS });

		case 'prompts/get': {
			const name = typeof params.name === 'string' ? params.name : '';
			const args =
				params.arguments && typeof params.arguments === 'object'
					? Object.fromEntries(
							Object.entries(params.arguments as Record<string, unknown>).map(([k, v]) => [k, String(v ?? '')])
						)
					: {};
			const prompt = getMcpPrompt(name, args);
			if (!prompt) return fail(id, -32602, `Unknown prompt: ${name}`);
			return ok(id, prompt);
		}

		default:
			return fail(id, -32601, `Method not found: ${req.method}`);
	}
}
