// What an embedded database needs from the server, and how a failure is told to the reader. Pure apart from the two
// fetches, which are passed in so unit tests can answer them. Every request goes through the user's own session, so an id
// that belongs to somebody else answers 404 exactly like an id that never existed: both read "Database unavailable".

import { ApiError, dbApi } from '#lib/api.js';
import type { RowSummary } from '#lib/db/types.js';
import type { Page } from '#lib/schemas.js';
import { validPageId } from '#lib/editor/page-links.js';

export type Unavailable = 'invalid' | 'missing' | 'trashed' | 'not-database';
export type EmbedFailure = { kind: 'unavailable'; reason: Unavailable } | { kind: 'error'; message: string };
export type EmbedData = { page: Page; rows: RowSummary[] };
export type EmbedResult = { ok: true; data: EmbedData } | { ok: false; failure: EmbedFailure };

type Api = Pick<typeof dbApi, 'getPage' | 'listRows'>;

/** Sentence shown under "Database unavailable". */
export const UNAVAILABLE_TEXT: Record<Unavailable, string> = {
	invalid: 'This embed does not point at a valid database.',
	missing: 'It was deleted, or it is not in your workspace.',
	trashed: 'It is in the trash. Restore it to see it here again.',
	'not-database': 'The page it points at is not a database.'
};

/** A failed request, sorted into "this database cannot be shown" (404 / 400 / in the trash) and "try again" (network, server). */
export function classifyFailure(e: unknown): EmbedFailure {
	if (e instanceof ApiError) {
		if (e.status === 404 || e.status === 400) return { kind: 'unavailable', reason: 'missing' };
		if (e.status === 409) return { kind: 'unavailable', reason: /trash/i.test(e.message) ? 'trashed' : 'missing' };
		if (e.status === 401) return { kind: 'error', message: 'You are signed out. Sign in again to see this database.' };
		return { kind: 'error', message: e.message || 'The database could not be loaded.' };
	}
	if (e instanceof TypeError) return { kind: 'error', message: 'Could not reach the server.' };
	return { kind: 'error', message: e instanceof Error ? e.message : 'The database could not be loaded.' };
}

/** Fetches the database page and its light rows (no bodies). Never throws. */
export async function loadEmbedded(id: string, api: Api = dbApi): Promise<EmbedResult> {
	if (!validPageId(id)) return { ok: false, failure: { kind: 'unavailable', reason: 'invalid' } };
	const [page, rows] = await Promise.allSettled([api.getPage(id), api.listRows(id)]);
	if (page.status === 'rejected') return { ok: false, failure: classifyFailure(page.reason) };
	if (page.value.kind !== 'database') return { ok: false, failure: { kind: 'unavailable', reason: 'not-database' } };
	if (page.value.trashed_at !== null) return { ok: false, failure: { kind: 'unavailable', reason: 'trashed' } };
	if (rows.status === 'rejected') return { ok: false, failure: classifyFailure(rows.reason) };
	return { ok: true, data: { page: page.value, rows: rows.value } };
}
