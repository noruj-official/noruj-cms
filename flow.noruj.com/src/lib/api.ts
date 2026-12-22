import type { CellValue, DatabaseSchema, RowFull, RowSummary } from './db/types.js';
import type { Page } from './schemas.js';

export class ApiError extends Error {
	constructor(
		public status: number,
		message: string
	) {
		super(message);
	}
}

type Init = Omit<RequestInit, 'body'> & { json?: unknown; body?: BodyInit | null };

/** Same-origin JSON fetch. Throws ApiError with the server's message on non-2xx. */
export async function api<T = unknown>(path: string, init: Init = {}): Promise<T> {
	const headers = new Headers(init.headers);
	let body = init.body;
	if (init.json !== undefined) {
		headers.set('Content-Type', 'application/json');
		body = JSON.stringify(init.json);
	}
	const res = await fetch(path, { ...init, headers, body });
	if (!res.ok) {
		let message = res.statusText || `HTTP ${res.status}`;
		try {
			const j = (await res.json()) as { message?: string; error?: string };
			message = j.message ?? j.error ?? message;
		} catch {
			/* non-JSON error body */
		}
		throw new ApiError(res.status, message);
	}
	return (res.status === 204 ? undefined : await res.json()) as T;
}

export async function uploadImage(file: File): Promise<{ key: string; url: string }> {
	const form = new FormData();
	form.set('file', file);
	return api('/api/files', { method: 'POST', body: form });
}

// ---------------------------------------------------------------------------------------------------- databases
// Typed calls for the database client (src/lib/components/database/store.svelte.ts). Row API v2, see .reports/db-contract.md.

export type CreateRowBody = {
	/** Client-chosen id: lets an undo re-create a deleted row and makes retries idempotent. */
	id?: string;
	props?: Record<string, CellValue>;
	content?: unknown;
	icon?: string | null;
	cover?: string | null;
	before_id?: string;
	after_id?: string;
};
export type PatchRowBody = { props?: Record<string, CellValue>; content?: unknown | null; position?: number; icon?: string | null; cover?: string | null; sprint_id?: string | null };
export type BulkBody = { delete?: string[]; update?: { id: string; props: Record<string, CellValue> }[] };
export type BulkResult = { deleted: number; updated: RowSummary[] };

// A request that is still on its way when the tab closes survives only with `keepalive`, which browsers cap at 64 KB.
const keepaliveFor = (json: unknown) => JSON.stringify(json).length < 60_000;

export const dbApi = {
	/** The database page itself: schema, lock and trash state. */
	getPage: (pageId: string) => api<Page>(`/api/pages/${pageId}`),
	/** Light rows (no body), position order. */
	listRows: (pageId: string) => api<RowSummary[]>(`/api/pages/${pageId}/rows`),
	getRow: (rowId: string) => api<RowFull>(`/api/rows/${rowId}`),
	createRow: (pageId: string, body: CreateRowBody) => api<RowFull>(`/api/pages/${pageId}/rows`, { method: 'POST', json: body, keepalive: keepaliveFor(body) }),
	patchRow: (rowId: string, body: PatchRowBody) => api<RowFull>(`/api/rows/${rowId}`, { method: 'PATCH', json: body, keepalive: keepaliveFor(body) }),
	/** With `returnRow` the server answers with the deleted row (what an undo needs to bring it back). */
	deleteRow: (rowId: string, returnRow = false) =>
		returnRow ? api<RowFull | undefined>(`/api/rows/${rowId}?return=1`, { method: 'DELETE', keepalive: true }) : api<void>(`/api/rows/${rowId}`, { method: 'DELETE', keepalive: true }),
	duplicateRow: (rowId: string) => api<RowFull>(`/api/rows/${rowId}/duplicate`, { method: 'POST' }),
	bulkRows: (pageId: string, body: BulkBody) => api<BulkResult>(`/api/pages/${pageId}/rows/bulk`, { method: 'POST', json: body }),
	/** Writes the whole schema document; answers with the page as saved. */
	saveSchema: (pageId: string, schema: DatabaseSchema) => api<Page>(`/api/pages/${pageId}`, { method: 'PATCH', json: { schema } })
};
