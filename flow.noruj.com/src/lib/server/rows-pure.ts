// The parts of the row logic that need no database and no platform (so vitest can run them in plain node): checking the
// values of an incoming write against the property types, blank-document detection, and the id remapping used when a
// database is copied. The server code that uses them is src/lib/server/rows.ts.

import type { CellValue, Property } from '#lib/db/types.js';
import { isComputedType, normalizeValue } from '#lib/db/values.js';
import { iconFileKey } from '#lib/page-icon.js';

/** A short id for checklist items that arrive without one (8 hex characters, like the ids the client makes). */
export const newItemId = (): string => crypto.randomUUID().replace(/-/g, '').slice(0, 8);

export type CheckedProps = {
	/** Canonical values by property id; `null` clears the cell. */
	props: Record<string, CellValue>;
	/** Rows a relation value points at, with the database the relation property targets (to be verified against the user's rows). */
	relations: { property: Property; ids: string[] }[];
	/** R2 keys of the files a media value points at (to be verified against the user's uploads). */
	media: { property: Property; keys: string[] }[];
};
export type PropsCheck = { ok: true; value: CheckedProps } | { ok: false; message: string };

/**
 * Validates the incoming `props` of a row write against the schema's properties. Unknown property ids, computed types
 * (created / last edited time) and values that do not fit their property are refused with a message that names the
 * property. A `null` clears the cell whatever its type. Values are canonicalised by `normalizeValue` (src/lib/db/values.ts),
 * which is also what the client uses, so a value the client accepts is a value the server accepts.
 */
export function checkProps(properties: readonly Property[], input: Record<string, unknown>): PropsCheck {
	const byId = new Map(properties.map((p) => [p.id, p]));
	const props: Record<string, CellValue> = {};
	const relations: CheckedProps['relations'] = [];
	const media: CheckedProps['media'] = [];
	for (const [key, raw] of Object.entries(input)) {
		const property = byId.get(key);
		if (!property) return { ok: false, message: `unknown property: ${key}` };
		if (isComputedType(property.type)) return { ok: false, message: `"${property.name}" is computed from the row and can not be set` };
		if (raw === null) {
			props[key] = null;
			continue;
		}
		const check = normalizeValue(property, raw, { newId: newItemId });
		if (!check.ok) return { ok: false, message: `"${property.name}" ${check.error}` };
		props[key] = check.value;
		if (check.value === null) continue;
		if (property.type === 'relation') relations.push({ property, ids: check.value as string[] });
		else if (property.type === 'media') media.push({ property, keys: (check.value as string[]).map((f) => iconFileKey(f) as string) });
	}
	return { ok: true, value: { props, relations, media } };
}

/** Props for a NEW row: the cleared (null) cells are simply absent, so the stored JSON stays small. */
export function withoutNulls(props: Record<string, CellValue>): Record<string, CellValue> {
	return Object.fromEntries(Object.entries(props).filter(([, v]) => v !== null));
}

/**
 * True for a document with nothing in it: no blocks, or only empty paragraphs. Such a body is stored as "no body" (NULL),
 * so `has_content` means the row really has something written in it.
 */
export function isBlankDoc(doc: unknown): boolean {
	if (!doc || typeof doc !== 'object') return true;
	const content = (doc as { content?: unknown }).content;
	if (content === undefined) return true;
	if (!Array.isArray(content)) return false;
	return content.every((n) => {
		if (!n || typeof n !== 'object') return false;
		const node = n as { type?: unknown; content?: unknown };
		return node.type === 'paragraph' && (node.content === undefined || (Array.isArray(node.content) && node.content.length === 0));
	});
}

/** A relation value with every id that has an entry in `map` replaced by it (ids not in the map are kept as they are). */
export const remapIds = (ids: readonly string[], map: ReadonlyMap<string, string>): string[] => ids.map((id) => map.get(id) ?? id);

/**
 * Remaps the relation properties of a copied database. `databaseMap` maps old database page ids to their copies, `rowMap`
 * old row ids to new ones. Returns the new schema properties (a relation whose target was copied now targets the copy) and,
 * for a row, the props patch to apply (only relation cells whose ids changed), or null when nothing changes.
 */
export function remapProperties(properties: readonly Property[], databaseMap: ReadonlyMap<string, string>): { properties: Property[]; changed: boolean } {
	let changed = false;
	const out = properties.map((p) => {
		const target = p.type === 'relation' ? p.config?.databaseId : undefined;
		const to = target !== undefined ? databaseMap.get(target) : undefined;
		if (!to) return p;
		changed = true;
		return { ...p, config: { ...p.config, databaseId: to } };
	});
	return { properties: out, changed };
}

export function remapRowProps(
	properties: readonly Property[],
	props: Record<string, unknown>,
	databaseMap: ReadonlyMap<string, string>,
	rowMap: ReadonlyMap<string, string>
): Record<string, string[]> | null {
	let patch: Record<string, string[]> | null = null;
	for (const p of properties) {
		if (p.type !== 'relation' || p.config?.databaseId === undefined || !databaseMap.has(p.config.databaseId)) continue;
		const v = props[p.id];
		if (!Array.isArray(v)) continue;
		const next = remapIds(v.filter((x): x is string => typeof x === 'string'), rowMap);
		if (next.length === v.length && next.every((x, i) => x === v[i])) continue;
		(patch ??= {})[p.id] = next;
	}
	return patch;
}
