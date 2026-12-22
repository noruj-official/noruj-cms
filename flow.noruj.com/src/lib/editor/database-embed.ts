// A database shown inside a document: the block node `databaseView`. Pure helpers (no DOM, no Tiptap, no Svelte), so the
// editor, the Markdown / HTML / text exporters, the Worker (backlinks) and the unit tests share one definition.
//
// The node stores `attrs.id` (the database page, a lowercase uuid) and optionally `attrs.view` (the id of the view the
// embed opens on). Nothing else: no title, no rows, no schema are ever copied into the document, so the embed always shows
// the live database and a rename, a new row or a deleted view is correct everywhere without touching the documents.

import { validPageId } from './page-links.js';

export const DATABASE_VIEW = 'databaseView';

/** A view id as the database schema keeps it: 1-40 letters, digits, "_" or "-". */
const VIEW_ID = /^[a-zA-Z0-9_-]{1,40}$/;

/** The view id when `v` is well-formed, else null. */
export const validViewId = (v: unknown): string | null => (typeof v === 'string' && VIEW_ID.test(v) ? v : null);

/** What the Markdown export writes for an embedded database (and what the importer reads back): `[[database:<id>]]`. */
export const databasePlaceholder = (id: unknown): string => {
	const valid = validPageId(id);
	return valid ? `[[database:${valid}]]` : '';
};

const PLACEHOLDER = /^\[\[database:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\]\]$/;

/** The database id when `line` is exactly one `[[database:<id>]]` placeholder (surrounding blanks allowed), else null. */
export function parseDatabasePlaceholder(line: string): string | null {
	const m = PLACEHOLDER.exec(line.trim());
	return m ? m[1]! : null;
}

/** The node as the editor stores it, or null when `id` is not a page id. A `view` that is not a well-formed id is left out. */
export function databaseNode(id: unknown, view?: unknown): { type: typeof DATABASE_VIEW; attrs: { id: string; view?: string } } | null {
	const valid = validPageId(id);
	if (!valid) return null;
	const v = validViewId(view);
	return { type: DATABASE_VIEW, attrs: v ? { id: valid, view: v } : { id: valid } };
}

/** Only a database page is ever embedded: what the picker offers and what a fetched page must be. */
export const isEmbeddable = (p: { kind: string }): boolean => p.kind === 'database';
