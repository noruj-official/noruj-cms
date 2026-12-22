// Pure helpers for editing a database schema on the client. No Svelte, no DOM: everything here is unit-tested
// (schema-ops.test.ts). The store applies edits as "mutators" ((schema) => void) to a COPY of the latest saved schema,
// repairs dangling references, and refuses to send a schema that fails `validateSchema` (audit defect 3).

import {
	COLORS,
	LIMITS,
	type Color,
	type DatabaseSchema,
	type Filter,
	type FilterGroup,
	type Property,
	type PropertyConfig,
	type PropertyType,
	type SelectOption,
	type View,
	type ViewType
} from '#lib/db/types.js';
import { pruneDanglingReferences, schemaIssues } from '#lib/schemas.js';

export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** A short random id for views, properties, options and filters (8 hex characters, like the ones already stored). */
export const newId = (): string => crypto.randomUUID().replace(/-/g, '').slice(0, 8);

/** A function that hands out the given ids one after the other, then random ones. Lets a mutator be replayed with the same ids. */
export function idSequence(ids: string[]): () => string {
	let i = 0;
	return () => ids[i++] ?? newId();
}

export const ID_PATTERN = /^[a-zA-Z0-9_-]{1,40}$/;
export const VIEW_LABEL: Record<ViewType, string> = { table: 'Table', board: 'Board', gallery: 'Gallery', list: 'List', calendar: 'Calendar' };
export const PROPERTY_LABEL: Record<string, string> = {
	title: 'Title',
	text: 'Text',
	number: 'Number',
	select: 'Select',
	multi_select: 'Multi-select',
	date: 'Date',
	checkbox: 'Checkbox',
	url: 'URL',
	checklist: 'Checklist',
	created_time: 'Created time',
	last_edited_time: 'Last edited time',
	relation: 'Relation',
	media: 'Media'
};

/** `base`, or `base 2`, `base 3`... the first one not taken (case-insensitive), within `max` characters. */
export function uniqueName(base: string, taken: Iterable<string>, max = 60): string {
	const used = new Set([...taken].map((n) => n.trim().toLowerCase()));
	const fit = (s: string) => s.slice(0, max).trimEnd();
	if (!used.has(fit(base).toLowerCase())) return fit(base);
	for (let n = 2; n < 10_000; n++) {
		const suffix = ` ${n}`;
		const name = fit(base.slice(0, max - suffix.length)) + suffix;
		if (!used.has(name.toLowerCase())) return name;
	}
	return fit(base);
}

// -------------------------------------------------------------------------------------------------------- properties
/** The properties of `view` in display order: the title first, then `view.order`, then the rest in schema order. Hidden ones included. */
export function orderedProperties(schema: DatabaseSchema, view: Pick<View, 'order'> | undefined): Property[] {
	const byId = new Map(schema.properties.map((p) => [p.id, p]));
	const out: Property[] = [];
	const seen = new Set<string>();
	const take = (p: Property | undefined) => {
		if (p && !seen.has(p.id)) {
			seen.add(p.id);
			out.push(p);
		}
	};
	take(schema.properties.find((p) => p.type === 'title'));
	for (const id of view?.order ?? []) take(byId.get(id));
	for (const p of schema.properties) take(p);
	return out;
}

/** The properties a view shows as columns/fields: `orderedProperties` minus `view.hidden` (the title can never be hidden). */
export function visiblePropertiesOf(schema: DatabaseSchema, view: Pick<View, 'order' | 'hidden'> | undefined): Property[] {
	const hidden = new Set(view?.hidden ?? []);
	return orderedProperties(schema, view).filter((p) => p.type === 'title' || !hidden.has(p.id));
}

/** A new option for a select property: "Option N" in the next colour of the palette. */
export function nextOption(p: Pick<Property, 'options'>, id: string = newId()): SelectOption {
	const have = p.options ?? [];
	const taken = new Set(have.map((o) => o.name.trim().toLowerCase()));
	let n = have.length + 1;
	while (taken.has(`option ${n}`)) n++;
	return { id, name: `Option ${n}`, color: COLORS[have.length % COLORS.length]! as Color };
}

// ----------------------------------------------------------------------------------------------------------- filters
/** Every condition id inside a filter tree. */
export function filterIds(g: FilterGroup | undefined): string[] {
	const out: string[] = [];
	const walk = (n: Filter | FilterGroup) => {
		out.push(n.id);
		if ('items' in n) n.items.forEach(walk);
	};
	if (g) walk(g);
	return out;
}

/** The same tree with fresh ids (used when a view is duplicated, so no two views share a condition id). */
export function reidFilter(g: FilterGroup, makeId: () => string = newId): FilterGroup {
	const walk = <T extends Filter | FilterGroup>(n: T): T => {
		if ('items' in n) return { ...n, id: makeId(), items: n.items.map(walk) } as T;
		return { ...n, id: makeId() } as T;
	};
	return walk(g);
}

/** Drops every condition on a property in `gone`, then empty groups. The root group is kept (possibly empty) unless nothing is left. */
export function pruneFilter(g: FilterGroup | undefined, gone: ReadonlySet<string>): FilterGroup | undefined {
	if (!g) return undefined;
	const walk = (n: Filter | FilterGroup): Filter | FilterGroup | null => {
		if ('items' in n) {
			const items = n.items.map(walk).filter((x): x is Filter | FilterGroup => x !== null);
			return items.length ? { ...n, items } : null;
		}
		return gone.has(n.prop) ? null : n;
	};
	const pruned = walk(g);
	return pruned && 'items' in pruned ? pruned : undefined;
}

// ----------------------------------------------------------------------------------------------------------- repair
/** Removes every mention of the properties in `gone` from one view. */
export function scrubView(v: View, gone: ReadonlySet<string>): void {
	const without = (a: string[] | undefined) => a?.filter((id) => !gone.has(id));
	const dropKeys = <T>(o: Record<string, T> | undefined) => {
		if (!o) return o;
		const out: Record<string, T> = {};
		for (const [k, val] of Object.entries(o)) if (!gone.has(k)) out[k] = val;
		return out;
	};
	if (v.groupBy && gone.has(v.groupBy)) {
		delete v.groupBy;
		delete v.dateGroup;
		delete v.groupOrder;
		delete v.groupHidden;
	}
	if (v.dateProp && gone.has(v.dateProp)) delete v.dateProp;
	if (v.cover && gone.has(v.cover)) delete v.cover;
	const arrays = ['hidden', 'order', 'wrap', 'cardProps'] as const;
	for (const k of arrays) if (v[k]) v[k] = without(v[k]);
	if (v.widths) v.widths = dropKeys(v.widths);
	if (v.calc) v.calc = dropKeys(v.calc);
	if (v.sorts) v.sorts = v.sorts.filter((s) => !gone.has(s.prop));
	if (v.filter) {
		const f = pruneFilter(v.filter, gone);
		if (f) v.filter = f;
		else delete v.filter;
	}
}

/**
 * Brings a schema back to a state the server accepts without losing anything the user chose: references to properties that
 * no longer exist are removed, the title is never hidden, duplicate sorts are dropped. Mutates `s`.
 */
export function repairSchema(s: DatabaseSchema): DatabaseSchema {
	const ids = new Set(s.properties.map((p) => p.id));
	const title = s.properties.find((p) => p.type === 'title')?.id;
	for (const v of s.views) {
		const missing = new Set<string>();
		const check = (id: string | undefined) => id !== undefined && !ids.has(id) && missing.add(id);
		check(v.groupBy);
		check(v.dateProp);
		check(v.cover === 'page' ? undefined : v.cover);
		[...(v.hidden ?? []), ...(v.order ?? []), ...(v.wrap ?? []), ...(v.cardProps ?? []), ...Object.keys(v.widths ?? {}), ...Object.keys(v.calc ?? {})].forEach(check);
		(v.sorts ?? []).forEach((x) => check(x.prop));
		const walk = (n: Filter | FilterGroup) => ('items' in n ? n.items.forEach(walk) : check(n.prop));
		if (v.filter) walk(v.filter);
		if (missing.size) scrubView(v, missing);
		if (title && v.hidden) v.hidden = v.hidden.filter((id) => id !== title);
		if (v.sorts) {
			const seen = new Set<string>();
			v.sorts = v.sorts.filter((x) => !seen.has(x.prop) && !!seen.add(x.prop)).slice(0, LIMITS.sorts);
		}
	}
	// What a change of type or a removed option leaves behind (a calculation or filter operator the new type does not have,
	// a filter or group order that names an option that is gone, a group / date / cover property of the wrong type): the
	// server refuses all of it, so it is pruned with the server's own rules (schemas.ts), not a copy of them.
	s.views = pruneDanglingReferences(s).views;
	dropRefusedConditions(s);
	return s;
}

/**
 * Removes the filter conditions the server would still refuse after pruning (a value of the wrong kind for the operator, e.g.
 * a text "is" after the property became a date). Looks at the server's own issue list, so it can never disagree with it.
 */
function dropRefusedConditions(s: DatabaseSchema): void {
	for (let guard = 0; guard < 100; guard++) {
		const issue = schemaIssues(s).find((i) => i.path[0] === 'views' && i.path[2] === 'filter' && i.path.length > 3);
		if (!issue) return;
		const view = s.views[issue.path[1] as number];
		// path: ['views', viewIndex, 'filter', 'items', i, ('items', j)*, ...field]
		let group: FilterGroup | undefined = view?.filter;
		let at = 3;
		let removed = false;
		while (group && issue.path[at] === 'items' && typeof issue.path[at + 1] === 'number') {
			const index = issue.path[at + 1] as number;
			const next: Filter | FilterGroup | undefined = group.items[index];
			const last = !(next && 'items' in next && issue.path[at + 2] === 'items');
			if (last) {
				group.items.splice(index, 1);
				removed = true;
				break;
			}
			group = next as FilterGroup;
			at += 2;
		}
		if (!removed) return; // an issue on the root group itself (limits): nothing to drop here
		if (view?.filter && view.filter.items.length === 0) delete view.filter;
	}
}

// -------------------------------------------------------------------------------------------------------- validation
/**
 * The first reason the server would refuse `s` (in words a person can act on), or null. Mirrors the server rules for the
 * parts a user can get wrong from the UI; the server stays the authority. A refused edit is never sent and never kept.
 */
export function validateSchema(s: DatabaseSchema): string | null {
	if (s.properties.length < 1) return 'A database needs at least one property.';
	if (s.properties.length > LIMITS.properties) return `A database can have at most ${LIMITS.properties} properties.`;
	if (s.properties.filter((p) => p.type === 'title').length !== 1) return 'A database needs exactly one title property.';
	const propIds = new Set<string>();
	const propNames = new Set<string>();
	for (const p of s.properties) {
		if (!ID_PATTERN.test(p.id)) return `“${p.name}” has an invalid id.`;
		if (propIds.has(p.id)) return 'Two properties have the same id.';
		propIds.add(p.id);
		const name = p.name.trim();
		if (name.length < 1) return 'A property needs a name.';
		if (name.length > 100) return 'A property name can have at most 100 characters.';
		if (propNames.has(name.toLowerCase())) return `There is already a property called “${name}”.`;
		propNames.add(name.toLowerCase());
		if (p.type === 'select' || p.type === 'multi_select') {
			const options = p.options ?? [];
			if (options.length > LIMITS.options) return `“${name}” can have at most ${LIMITS.options} options.`;
			const optIds = new Set<string>();
			const optNames = new Set<string>();
			for (const o of options) {
				if (!ID_PATTERN.test(o.id) || optIds.has(o.id)) return `“${name}” has an option with an invalid or repeated id.`;
				optIds.add(o.id);
				const oname = o.name.trim();
				if (oname.length < 1) return `An option of “${name}” needs a name.`;
				if (oname.length > 60) return 'An option name can have at most 60 characters.';
				if (optNames.has(oname.toLowerCase())) return `“${name}” already has an option called “${oname}”.`;
				optNames.add(oname.toLowerCase());
			}
		} else if (p.options && p.options.length > 0) {
			return `“${name}” cannot have options.`;
		}
	}
	if (s.views.length < 1) return 'A database needs at least one view.';
	if (s.views.length > LIMITS.views) return `A database can have at most ${LIMITS.views} views.`;
	const viewIds = new Set<string>();
	for (const v of s.views) {
		if (!ID_PATTERN.test(v.id) || viewIds.has(v.id)) return 'Two views have the same id.';
		viewIds.add(v.id);
		const name = v.name.trim();
		if (name.length < 1) return 'A view needs a name.';
		if (name.length > 60) return 'A view name can have at most 60 characters.';
		if ((v.sorts?.length ?? 0) > LIMITS.sorts) return `A view can have at most ${LIMITS.sorts} sorts.`;
	}
	// Everything else the server checks (references of views, operators by type, option ids in filters, config keys, ...).
	const issue = schemaIssues(s)[0];
	if (issue) return issue.message.charAt(0).toUpperCase() + issue.message.slice(1) + '.';
	return null;
}

// ------------------------------------------------------------------------------------------------ property mutators
export type PropertyPatch = { name?: string; type?: Exclude<PropertyType, 'title'>; options?: SelectOption[]; config?: PropertyConfig | null };

/**
 * Renames a property / changes its type, options or settings (the body of `store.updateProperty`). A new type drops the
 * options and settings of the old one (a select keeps its options when it becomes a multi-select and back). Mutates `s`.
 */
export function patchProperty(s: DatabaseSchema, id: string, patch: PropertyPatch): void {
	const p = s.properties.find((x) => x.id === id);
	if (!p) return;
	if (patch.name !== undefined) p.name = patch.name.trim();
	if (patch.type !== undefined && p.type !== 'title' && p.type !== patch.type) {
		p.type = patch.type;
		if (patch.type !== 'select' && patch.type !== 'multi_select') delete p.options;
		else p.options ??= [];
		delete p.config;
	}
	if (patch.options !== undefined) p.options = patch.options;
	if (patch.config !== undefined) {
		if (patch.config === null || Object.keys(patch.config).length === 0) delete p.config;
		else p.config = patch.config;
	}
}

/** Removes a property and every mention of it in the views (the body of `store.removeProperty`). Mutates `s`. */
export function dropProperty(s: DatabaseSchema, id: string): void {
	s.properties = s.properties.filter((p) => p.id !== id);
	for (const v of s.views) scrubView(v, new Set([id]));
}

/** Removes one option of a select property (the body of `store.removeOption`); `repairSchema` cleans the views. Mutates `s`. */
export function dropOption(s: DatabaseSchema, propId: string, optionId: string): void {
	const p = s.properties.find((x) => x.id === propId);
	if (p?.options) p.options = p.options.filter((o) => o.id !== optionId);
}

// --------------------------------------------------------------------------------------------------------------- views
/** A deep copy of `view` under a new id and name; condition ids inside the filter are renewed too. */
export function copyView(view: View, id: string, name: string, makeId: () => string = newId): View {
	const copy = clone(view);
	copy.id = id;
	copy.name = name;
	if (copy.filter) copy.filter = reidFilter(copy.filter, makeId);
	return copy;
}

/** The order of `view` with `propId` moved in front of `beforeId` (null = to the end). The title stays first. Returns the full list of ids. */
export function movedOrder(schema: DatabaseSchema, view: Pick<View, 'order'>, propId: string, beforeId: string | null): string[] {
	const ids = orderedProperties(schema, view).map((p) => p.id);
	const title = ids[0];
	if (propId === title || !ids.includes(propId)) return ids;
	const rest = ids.filter((id) => id !== propId);
	let at = beforeId === null ? rest.length : rest.indexOf(beforeId);
	if (at < 0) at = rest.length;
	if (at < 1) at = 1; // never in front of the title
	rest.splice(at, 0, propId);
	return rest;
}
