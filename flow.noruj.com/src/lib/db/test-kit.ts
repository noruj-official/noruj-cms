// Helpers shared by the vitest files of the data layer (seeded randomness, a schema with every property type, row builders).
// Not part of the barrel; nothing in the app imports this file.

import type { CellValue, DatabaseSchema, Property, RowSummary } from './types.js';

export function rng(seed: number) {
	let s = seed >>> 0 || 1;
	const next = (): number => {
		// xorshift32
		s ^= s << 13;
		s >>>= 0;
		s ^= s >>> 17;
		s ^= s << 5;
		s >>>= 0;
		return s / 4294967296;
	};
	return {
		next,
		int: (n: number): number => Math.floor(next() * n),
		bool: (p = 0.5): boolean => next() < p,
		pick<T>(xs: readonly T[]): T {
			return xs[Math.floor(next() * xs.length)];
		}
	};
}
export type Rng = ReturnType<typeof rng>;

export const TODAY = '2026-03-04';
export const OPTS = [
	{ id: 'o1', name: 'Alpha', color: 'red' as const },
	{ id: 'o2', name: 'Beta', color: 'blue' as const },
	{ id: 'o3', name: 'Gamma', color: 'green' as const },
	{ id: 'o4', name: 'Delta', color: 'gray' as const }
];
export const U = [
	'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
	'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
	'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3'
];
export const FILE = 'file:abcdefgh12/3f2b8c1e-9d4a-4b6f-8a1c-0e5d7f9a2b34';

export const PROPS: Record<string, Property> = {
	title: { id: 'title', name: 'Name', type: 'title' },
	text: { id: 'text', name: 'Notes', type: 'text' },
	num: { id: 'num', name: 'Amount', type: 'number' },
	sel: { id: 'sel', name: 'Status', type: 'select', options: OPTS },
	multi: { id: 'multi', name: 'Tags', type: 'multi_select', options: OPTS },
	date: { id: 'date', name: 'Due', type: 'date' },
	chk: { id: 'chk', name: 'Done', type: 'checkbox' },
	url: { id: 'url', name: 'Link', type: 'url' },
	list: { id: 'list', name: 'Steps', type: 'checklist' },
	created: { id: 'created', name: 'Created', type: 'created_time' },
	edited: { id: 'edited', name: 'Edited', type: 'last_edited_time' },
	rel: { id: 'rel', name: 'Related', type: 'relation', config: { databaseId: 'db-x' } },
	media: { id: 'media', name: 'Files', type: 'media' }
};
export const schemaOf = (...ids: string[]): DatabaseSchema => ({
	properties: (ids.length ? ids : Object.keys(PROPS)).map((id) => PROPS[id]),
	views: []
});

let rowCounter = 0;
export function makeRow(props: Record<string, CellValue>, created = Date.UTC(2026, 0, 1), updated = created): RowSummary {
	const n = ++rowCounter;
	return {
		id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
		page_id: 'page',
		props,
		position: n,
		created_at: created,
		updated_at: updated,
		icon: null,
		cover: null,
		has_content: false
	};
}
/** epoch ms of a LOCAL wall-clock time (what the query layer reads back with local getters) */
export const local = (y: number, m: number, d: number, h = 12, mi = 0): number => new Date(y, m - 1, d, h, mi).getTime();
