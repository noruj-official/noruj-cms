import { z } from 'zod';
import { isValidIsoDay } from './db/dates.js';
import {
	CALC_OPS,
	COLORS,
	COMPUTED_TYPES,
	DATE_GROUPS,
	FILTER_OPS,
	LIMITS,
	PROPERTY_TYPES,
	VIEW_TYPES,
	type CalcOp,
	type CellValue,
	type ChecklistItem,
	type DatabaseSchema as ContractSchema,
	type Filter,
	type FilterGroup,
	type FilterOp,
	type Property as ContractProperty,
	type PropertyConfig,
	type PropertyType,
	type RowFull,
	type RowSummary,
	type SelectOption,
	type Sort,
	type View as ContractView
} from './db/types.js';
import { iconFileKey, isValidIcon, MAX_ICON_LENGTH } from './page-icon.js';
import { COVER_PRESETS } from './page-settings.js';

// Shared by the server (validation) and the client (types).
// The database part of this file (schema v2) mirrors src/lib/db/types.ts, which is THE contract; a compile-time check at
// the end of that part fails `npm run check` if the zod schemas and the contract types ever drift apart.

export { CALC_OPS, COLORS, COMPUTED_TYPES, DATE_GROUPS, FILTER_OPS, LIMITS, PROPERTY_TYPES, VIEW_TYPES };
export type { CalcOp, CellValue, ChecklistItem, Filter, FilterGroup, FilterOp, PropertyConfig, PropertyType, RowFull, RowSummary, SelectOption, Sort };

/** Lowercase canonical UUID (what crypto.randomUUID() returns). Row ids, page ids and every `*_id` field of the API. */
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const uuid = z.string().regex(UUID_RE, 'must be a lowercase UUID');

// ---------------------------------------------------------------------------------------------------- properties
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/, 'must be 1-40 letters, digits, "_" or "-"');
/** A name shown to the user: trimmed, never blank. */
const label = (max: number) => z.string().trim().min(1, 'must not be empty').max(max);

export const optionSchema = z.object({ id, name: label(60), color: z.enum(COLORS).default('gray'), isComplete: z.boolean().optional() }).strict();

export const propertyConfigSchema = z
	.object({
		format: z.enum(['plain', 'percent', 'currency']).optional(),
		currency: z.string().regex(/^[A-Z]{3}$/, 'must be an ISO 4217 code such as "USD"').optional(),
		decimals: z.number().int().min(0).max(8).optional(),
		dateFormat: z.enum(['friendly', 'us', 'eu', 'iso']).optional(),
		time: z.boolean().optional(),
		hour12: z.boolean().optional(),
		databaseId: uuid.optional()
	})
	.strict();

export const propertySchema = z
	.object({
		id,
		name: label(100),
		type: z.enum(PROPERTY_TYPES),
		options: z.array(optionSchema).max(LIMITS.options).optional(),
		config: propertyConfigSchema.optional()
	})
	.strict();

/** Which config keys mean something for which property type (anything else is refused). */
export const CONFIG_KEYS_BY_TYPE: Record<PropertyType, readonly (keyof PropertyConfig)[]> = {
	title: [],
	text: [],
	number: ['format', 'currency', 'decimals'],
	select: [],
	multi_select: [],
	date: ['dateFormat', 'time', 'hour12'],
	checkbox: [],
	url: [],
	checklist: [],
	created_time: ['dateFormat', 'time', 'hour12'],
	last_edited_time: ['dateFormat', 'time', 'hour12'],
	relation: ['databaseId'],
	media: []
};

/** Types whose cells the API never accepts (derived from the row's timestamps). */
export const isComputedType = (type: string): boolean => (COMPUTED_TYPES as readonly string[]).includes(type);

// -------------------------------------------------------------------------------------------------------- filters
const TEXT_OPS = ['is', 'is_not', 'contains', 'not_contains', 'starts_with', 'ends_with', 'empty', 'not_empty'] as const;
const DATE_OPS = ['is', 'before', 'after', 'on_or_before', 'on_or_after', 'between', 'empty', 'not_empty'] as const;

/** Filter operators by property type: the same table as the comment in src/lib/db/types.ts (the server rejects any other). */
export const FILTER_OPS_BY_TYPE = {
	title: TEXT_OPS,
	text: TEXT_OPS,
	url: TEXT_OPS,
	number: ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'empty', 'not_empty'],
	select: ['is_any', 'is_none', 'empty', 'not_empty'],
	multi_select: ['is_any', 'is_none', 'has_all', 'empty', 'not_empty'],
	checkbox: ['checked', 'unchecked'],
	checklist: ['complete', 'incomplete', 'empty', 'not_empty'],
	date: DATE_OPS,
	created_time: DATE_OPS,
	last_edited_time: DATE_OPS,
	relation: ['has_any', 'empty', 'not_empty'],
	media: ['empty', 'not_empty']
} as const satisfies Record<PropertyType, readonly FilterOp[]>;

const BASIC_CALCS = ['count', 'count_empty', 'count_filled', 'percent_empty', 'percent_filled', 'unique'] as const;
/** Footer calculations by property type. */
export const CALC_OPS_BY_TYPE = {
	title: BASIC_CALCS,
	text: BASIC_CALCS,
	url: BASIC_CALCS,
	select: BASIC_CALCS,
	multi_select: BASIC_CALCS,
	checklist: BASIC_CALCS,
	relation: BASIC_CALCS,
	media: BASIC_CALCS,
	number: [...BASIC_CALCS, 'sum', 'average', 'median', 'min', 'max'],
	checkbox: ['count', 'count_empty', 'count_filled', 'percent_empty', 'percent_filled', 'checked', 'unchecked', 'percent_checked'],
	date: [...BASIC_CALCS, 'earliest', 'latest'],
	created_time: [...BASIC_CALCS, 'earliest', 'latest'],
	last_edited_time: [...BASIC_CALCS, 'earliest', 'latest']
} as const satisfies Record<PropertyType, readonly CalcOp[]>;

/** Property types a view can group by / a calendar can be placed on / a cover can come from. */
export const GROUP_BY_TYPES: readonly PropertyType[] = ['select', 'multi_select', 'checkbox', 'date'];

type ValueKind = 'none' | 'text' | 'number' | 'options' | 'rows' | 'date';
const NO_VALUE_OPS: readonly FilterOp[] = ['empty', 'not_empty', 'checked', 'unchecked', 'complete', 'incomplete'];
function valueKind(type: PropertyType, op: FilterOp): ValueKind {
	if (NO_VALUE_OPS.includes(op)) return 'none';
	switch (type) {
		case 'title':
		case 'text':
		case 'url':
			return 'text';
		case 'number':
			return 'number';
		case 'select':
		case 'multi_select':
			return 'options';
		case 'relation':
			return 'rows';
		case 'date':
		case 'created_time':
		case 'last_edited_time':
			return 'date';
		default:
			return 'none';
	}
}

/** A date in a filter: "YYYY-MM-DD" or a relative token "@today", "@today+N", "@today-N" (|N| <= 3650). */
export function isFilterDate(v: unknown): boolean {
	if (typeof v !== 'string') return false;
	const m = /^@today(?:[+-](\d{1,4}))?$/.exec(v);
	if (m) return m[1] === undefined || Number(m[1]) <= 3650;
	return isValidIsoDay(v);
}

const filterSchema: z.ZodType<Filter> = z
	.object({
		id,
		prop: id,
		op: z.enum(FILTER_OPS),
		value: z.union([z.string().max(1000), z.number().finite(), z.array(z.string().max(100)).max(LIMITS.relationRows)]).optional(),
		value2: z.union([z.string().max(100), z.number().finite()]).optional()
	})
	.strict();

const isGroupLike = (v: unknown): boolean => typeof v === 'object' && v !== null && 'items' in v;
const groupSchemas = new Map<number, z.ZodType<FilterGroup>>();

/**
 * A node of a filter tree: a condition, or a group while `levelsLeft` allows one. The nesting limit is built into the
 * schema (not counted afterwards) so a hostile document with thousands of levels is refused before any deep recursion.
 */
function filterNode(levelsLeft: number): z.ZodType<Filter | FilterGroup> {
	return z.unknown().transform((v, ctx) => {
		let result: { success: true; data: Filter | FilterGroup } | { success: false; error: z.ZodError };
		if (isGroupLike(v)) {
			if (levelsLeft <= 0) {
				ctx.issues.push({ code: 'custom', message: `filter groups can be nested at most ${LIMITS.filterDepth} levels deep`, input: v });
				return z.NEVER;
			}
			result = filterGroup(levelsLeft).safeParse(v);
		} else {
			result = filterSchema.safeParse(v);
		}
		if (!result.success) {
			for (const issue of result.error.issues) ctx.issues.push({ ...issue, input: v } as never);
			return z.NEVER;
		}
		return result.data;
	}) as unknown as z.ZodType<Filter | FilterGroup>;
}

function filterGroup(levelsLeft: number): z.ZodType<FilterGroup> {
	let s = groupSchemas.get(levelsLeft);
	if (!s) {
		s = z
			.object({ id, op: z.enum(['and', 'or']), items: z.array(filterNode(levelsLeft - 1)).max(LIMITS.filters) })
			.strict() as unknown as z.ZodType<FilterGroup>;
		groupSchemas.set(levelsLeft, s);
	}
	return s;
}

/** The root group of a view's filter: AND/OR groups nested up to LIMITS.filterDepth levels, at most LIMITS.filters conditions in all. */
export const filterGroupSchema: z.ZodType<FilterGroup> = filterGroup(LIMITS.filterDepth);

export const sortSchema: z.ZodType<Sort> = z.object({ prop: id, dir: z.enum(['asc', 'desc']) }).strict();

// ----------------------------------------------------------------------------------------------------------- views
const idList = (max: number = LIMITS.properties) => z.array(id).max(max);
const groupKeys = z.array(z.string().min(1).max(100)).max(1000);

export const viewSchema = z
	.object({
		id,
		type: z.enum(VIEW_TYPES),
		name: label(60),
		filter: filterGroupSchema.optional(),
		sorts: z.array(sortSchema).max(LIMITS.sorts).optional(),
		hidden: idList().optional(),
		order: idList().optional(),
		widths: z.record(id, z.number().min(60).max(800)).optional(),
		wrap: idList().optional(),
		freeze: z.boolean().optional(),
		calc: z.record(id, z.enum(CALC_OPS)).optional(),
		groupBy: id.optional(),
		dateGroup: z.enum(DATE_GROUPS).optional(),
		groupOrder: groupKeys.optional(),
		groupHidden: groupKeys.optional(),
		hideEmptyGroups: z.boolean().optional(),
		cardProps: idList().optional(),
		cover: id.optional(),
		cardSize: z.enum(['sm', 'md', 'lg']).optional(),
		dateProp: id.optional(),
		firstDay: z.union([z.literal(0), z.literal(1), z.literal(6)]).optional(),
		showWeekends: z.boolean().optional()
	})
	.strict();

// ----------------------------------------------------------------------------------------------- cross validation
export type SchemaIssue = { path: (string | number)[]; message: string };

const foldName = (s: string): string => s.normalize('NFKC').toLowerCase();

/**
 * Everything a database schema must satisfy beyond the shape of each part: unique property ids and names, exactly one
 * title that is never hidden, unique option ids and names, config keys that fit the type, and every reference a view
 * makes (group, date, cover, card, hidden, order, widths, wrap, calc, sorts, filters, group order) pointing at a property
 * (or option) that exists, of a type that makes sense there. Pure; used by the zod schema below, by the tests, and
 * usable by the client to explain an error before saving.
 */
export function schemaIssues(s: { properties: ContractProperty[]; views: ContractView[] }): SchemaIssue[] {
	const issues: SchemaIssue[] = [];
	const add = (path: (string | number)[], message: string) => issues.push({ path, message });

	const byId = new Map<string, ContractProperty>();
	const names = new Map<string, string>();
	let titles = 0;
	s.properties.forEach((p, i) => {
		if (byId.has(p.id)) add(['properties', i, 'id'], `duplicate property id "${p.id}"`);
		else byId.set(p.id, p);
		const key = foldName(p.name);
		if (names.has(key)) add(['properties', i, 'name'], `a property named "${p.name}" already exists (names are not case-sensitive)`);
		else names.set(key, p.id);
		if (p.type === 'title') titles++;

		const isSelect = p.type === 'select' || p.type === 'multi_select';
		if (p.options && p.options.length > 0 && !isSelect) add(['properties', i, 'options'], `"${p.name}" is a ${p.type} property: only select and multi_select properties have options`);
		if (p.options && isSelect) {
			const optionIds = new Set<string>();
			const optionNames = new Set<string>();
			p.options.forEach((o, j) => {
				if (optionIds.has(o.id)) add(['properties', i, 'options', j, 'id'], `duplicate option id "${o.id}" in "${p.name}"`);
				optionIds.add(o.id);
				if (optionNames.has(o.name)) add(['properties', i, 'options', j, 'name'], `duplicate option name "${o.name}" in "${p.name}"`);
				optionNames.add(o.name);
			});
		}

		const allowed = CONFIG_KEYS_BY_TYPE[p.type];
		for (const key of Object.keys(p.config ?? {}) as (keyof PropertyConfig)[]) {
			if (p.config![key] === undefined) continue;
			if (!allowed.includes(key)) add(['properties', i, 'config', key], `"${key}" does not apply to ${p.type} properties`);
		}
		if (p.config?.currency !== undefined && p.config.format !== 'currency') add(['properties', i, 'config', 'currency'], 'currency only applies with format "currency"');
		if (p.type === 'relation' && !p.config?.databaseId) add(['properties', i, 'config', 'databaseId'], `relation "${p.name}" needs config.databaseId (one of your databases)`);
	});
	if (titles !== 1) add(['properties'], 'exactly one title property is required');

	const viewIds = new Set<string>();
	s.views.forEach((v, vi) => {
		const at = (...rest: (string | number)[]) => ['views', vi, ...rest];
		if (viewIds.has(v.id)) add(at('id'), `duplicate view id "${v.id}"`);
		viewIds.add(v.id);

		/** The property `pid` must exist (and, when `types` is given, be one of them). Returns it. */
		const need = (path: (string | number)[], pid: string, types?: readonly PropertyType[]): ContractProperty | undefined => {
			const p = byId.get(pid);
			if (!p) add(path, `unknown property "${pid}"`);
			else if (types && !types.includes(p.type)) add(path, `"${p.name}" is a ${p.type} property; allowed here: ${types.join(', ')}`);
			return p;
		};
		const list = (key: 'hidden' | 'order' | 'wrap' | 'cardProps') => {
			const seen = new Set<string>();
			(v[key] ?? []).forEach((pid, k) => {
				if (seen.has(pid)) add(at(key, k), `"${pid}" is listed twice`);
				seen.add(pid);
				const p = need(at(key, k), pid);
				if (key === 'hidden' && p?.type === 'title') add(at(key, k), 'the title property cannot be hidden');
			});
		};
		list('hidden');
		list('order');
		list('wrap');
		list('cardProps');
		for (const pid of Object.keys(v.widths ?? {})) need(at('widths', pid), pid);

		for (const [pid, op] of Object.entries(v.calc ?? {})) {
			const p = need(at('calc', pid), pid);
			if (p && !(CALC_OPS_BY_TYPE[p.type] as readonly CalcOp[]).includes(op)) add(at('calc', pid), `"${op}" is not a calculation for ${p.type} property "${p.name}"`);
		}

		const sortSeen = new Set<string>();
		(v.sorts ?? []).forEach((so, k) => {
			need(at('sorts', k, 'prop'), so.prop);
			if (sortSeen.has(so.prop)) add(at('sorts', k, 'prop'), `sorted by "${so.prop}" twice`);
			sortSeen.add(so.prop);
		});

		const grouped = v.groupBy !== undefined ? need(at('groupBy'), v.groupBy, GROUP_BY_TYPES) : undefined;
		if (v.dateProp !== undefined) need(at('dateProp'), v.dateProp, ['date']);
		if (v.cover !== undefined && v.cover !== 'page') need(at('cover'), v.cover, ['media']);

		if (v.groupOrder !== undefined && grouped) {
			const keys: Set<string> | null =
				grouped.type === 'select' || grouped.type === 'multi_select'
					? new Set(['none', ...(grouped.options ?? []).map((o) => o.id)])
					: grouped.type === 'checkbox'
						? new Set(['none', 'true', 'false'])
						: null; // date buckets: the key set depends on dateGroup and the data
			if (keys) v.groupOrder.forEach((key, k) => !keys.has(key) && add(at('groupOrder', k), `"${key}" is not a group of "${grouped.name}"`));
		}

		if (v.filter) checkFilter(v.filter, vi, byId, add);
	});
	if (s.views.length === 0) add(['views'], 'at least one view is required');
	return issues;
}

function checkFilter(root: FilterGroup, vi: number, byId: Map<string, ContractProperty>, add: (path: (string | number)[], message: string) => void) {
	let conditions = 0;
	const seen = new Set<string>();
	const walk = (node: Filter | FilterGroup, path: (string | number)[]) => {
		if (seen.has(node.id)) add([...path, 'id'], `duplicate filter id "${node.id}"`);
		seen.add(node.id);
		if ('items' in node) {
			node.items.forEach((child, i) => walk(child, [...path, 'items', i]));
			return;
		}
		conditions++;
		const p = byId.get(node.prop);
		if (!p) return add([...path, 'prop'], `filter on unknown property "${node.prop}"`);
		if (!(FILTER_OPS_BY_TYPE[p.type] as readonly FilterOp[]).includes(node.op)) {
			return add([...path, 'op'], `"${node.op}" is not a filter for ${p.type} property "${p.name}"`);
		}
		const kind = valueKind(p.type, node.op);
		if (kind === 'none') {
			if (node.value !== undefined || node.value2 !== undefined) add([...path, 'value'], `"${node.op}" takes no value`);
			return;
		}
		const v = node.value;
		if (v !== undefined) {
			if (kind === 'text' && typeof v !== 'string') add([...path, 'value'], 'must be text');
			else if (kind === 'number' && typeof v !== 'number') add([...path, 'value'], 'must be a number');
			else if (kind === 'date' && !isFilterDate(v)) add([...path, 'value'], 'must be a date (YYYY-MM-DD) or @today, @today+N, @today-N');
			else if (kind === 'rows' && !(Array.isArray(v) && v.every((x) => UUID_RE.test(x)))) add([...path, 'value'], 'must be a list of row ids');
			else if (kind === 'options') {
				if (!Array.isArray(v)) add([...path, 'value'], 'must be a list of option ids');
				else {
					const known = new Set((p.options ?? []).map((o) => o.id));
					v.forEach((x, k) => !known.has(x) && add([...path, 'value', k], `"${x}" is not an option of "${p.name}"`));
				}
			}
		}
		if (node.value2 !== undefined) {
			if (!(kind === 'date' && node.op === 'between')) add([...path, 'value2'], 'only "between" takes a second value');
			else if (!isFilterDate(node.value2)) add([...path, 'value2'], 'must be a date (YYYY-MM-DD) or @today, @today+N, @today-N');
		}
	};
	walk(root, ['views', vi, 'filter']);
	if (conditions > LIMITS.filters) add(['views', vi, 'filter'], `a view can have at most ${LIMITS.filters} filter conditions`);
}

export const databaseSchemaSchema = z
	.object({ properties: z.array(propertySchema).min(1).max(LIMITS.properties), views: z.array(viewSchema).min(1).max(LIMITS.views) })
	.superRefine((s, ctx) => {
		for (const issue of schemaIssues(s as ContractSchema)) ctx.addIssue({ code: 'custom', path: issue.path, message: issue.message });
	});

export type DatabaseSchema = z.infer<typeof databaseSchemaSchema>;
export type Property = z.infer<typeof propertySchema>;
export type View = z.infer<typeof viewSchema>;

// Compile-time contract check: the zod schemas and src/lib/db/types.ts must stay mutually assignable.
type Mutual<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Assert<T extends true> = T;
export type SchemaContractChecks = [
	Assert<Mutual<z.infer<typeof optionSchema>, SelectOption>>,
	Assert<Mutual<z.infer<typeof propertyConfigSchema>, PropertyConfig>>,
	Assert<Mutual<Property, ContractProperty>>,
	Assert<Mutual<View, ContractView>>,
	Assert<Mutual<z.infer<typeof filterGroupSchema>, FilterGroup>>,
	Assert<Mutual<DatabaseSchema, ContractSchema>>
];

export function defaultDatabaseSchema(): DatabaseSchema {
	return {
		properties: [
			{ id: 'title', name: 'Name', type: 'title' },
			{
				id: 'type',
				name: 'Type',
				type: 'select',
				options: [
					{ id: 'task', name: 'Task', color: 'blue' },
					{ id: 'feature', name: 'Feature', color: 'purple' },
					{ id: 'bug', name: 'Bug', color: 'red' },
					{ id: 'idea', name: 'Idea', color: 'yellow' }
				]
			},
			{
				id: 'status',
				name: 'Status',
				type: 'select',
				options: [
					{ id: 'todo', name: 'To do', color: 'gray' },
					{ id: 'doing', name: 'In progress', color: 'blue' },
					{ id: 'done', name: 'Done', color: 'green' }
				]
			},
			{
				id: 'priority',
				name: 'Priority',
				type: 'select',
				options: [
					{ id: 'low', name: 'Low', color: 'gray' },
					{ id: 'medium', name: 'Medium', color: 'blue' },
					{ id: 'high', name: 'High', color: 'orange' },
					{ id: 'urgent', name: 'Urgent', color: 'red' }
				]
			},
			{ id: 'due', name: 'Due', type: 'date' }
		],
		views: [
			{ id: 'table', type: 'table', name: 'Table' },
			{ id: 'board', type: 'board', name: 'Board', groupBy: 'status' },
			{ id: 'list', type: 'list', name: 'List' },
			{ id: 'gallery', type: 'gallery', name: 'Gallery' },
			{ id: 'calendar', type: 'calendar', name: 'Calendar', dateProp: 'due' }
		]
	};
}

/**
 * Removes from a schema everything that points at something that no longer exists: view references to properties that
 * are gone (or whose type no longer fits, e.g. a calculation or filter operator after a type change), filter and group
 * references to removed options. Pure; clients call it after removing a property or an option, so the schema they save
 * is one the server accepts. The structure is kept (a view whose only filter vanished simply has no filter).
 */
export function pruneDanglingReferences(schema: ContractSchema): ContractSchema {
	const byId = new Map(schema.properties.map((p) => [p.id, p]));
	const exists = (pid: string) => byId.has(pid);
	const views = schema.views.map((view): ContractView => {
		const v: ContractView = { ...view };
		const keepIds = (key: 'hidden' | 'order' | 'wrap' | 'cardProps') => {
			if (!v[key]) return;
			const next = [...new Set(v[key]!.filter(exists))].filter((pid) => key !== 'hidden' || byId.get(pid)?.type !== 'title');
			if (next.length) v[key] = next;
			else delete v[key];
		};
		keepIds('hidden');
		keepIds('order');
		keepIds('wrap');
		keepIds('cardProps');
		if (v.widths) {
			const w = Object.fromEntries(Object.entries(v.widths).filter(([pid]) => exists(pid)));
			if (Object.keys(w).length) v.widths = w;
			else delete v.widths;
		}
		if (v.calc) {
			const c = Object.fromEntries(Object.entries(v.calc).filter(([pid, op]) => byId.has(pid) && (CALC_OPS_BY_TYPE[byId.get(pid)!.type] as readonly CalcOp[]).includes(op)));
			if (Object.keys(c).length) v.calc = c;
			else delete v.calc;
		}
		if (v.sorts) {
			const seen = new Set<string>();
			const sorts = v.sorts.filter((s) => exists(s.prop) && !seen.has(s.prop) && seen.add(s.prop));
			if (sorts.length) v.sorts = sorts;
			else delete v.sorts;
		}
		if (v.groupBy !== undefined && !(byId.has(v.groupBy) && GROUP_BY_TYPES.includes(byId.get(v.groupBy)!.type))) {
			delete v.groupBy;
			delete v.groupOrder;
			delete v.groupHidden;
			delete v.dateGroup;
		}
		if (v.dateProp !== undefined && byId.get(v.dateProp)?.type !== 'date') delete v.dateProp;
		if (v.cover !== undefined && v.cover !== 'page' && byId.get(v.cover)?.type !== 'media') delete v.cover;
		const grouped = v.groupBy !== undefined ? byId.get(v.groupBy) : undefined;
		if (v.groupOrder && grouped && (grouped.type === 'select' || grouped.type === 'multi_select')) {
			const keys = new Set(['none', ...(grouped.options ?? []).map((o) => o.id)]);
			v.groupOrder = v.groupOrder.filter((k) => keys.has(k));
		}
		if (v.filter) {
			const pruned = pruneFilter(v.filter, byId);
			if (pruned && pruned.items.length) v.filter = pruned;
			else delete v.filter;
		}
		return v;
	});
	return { ...schema, views };
}

function pruneFilter(group: FilterGroup, byId: Map<string, ContractProperty>): FilterGroup | null {
	const items: (Filter | FilterGroup)[] = [];
	for (const node of group.items) {
		if ('items' in node) {
			const g = pruneFilter(node, byId);
			if (g && g.items.length) items.push(g);
			continue;
		}
		const p = byId.get(node.prop);
		if (!p || !(FILTER_OPS_BY_TYPE[p.type] as readonly FilterOp[]).includes(node.op)) continue;
		if (valueKind(p.type, node.op) === 'options' && Array.isArray(node.value)) {
			const known = new Set((p.options ?? []).map((o) => o.id));
			items.push({ ...node, value: node.value.filter((x) => known.has(x)) });
		} else items.push(node);
	}
	return { ...group, items };
}

// Editor document (ProseMirror/TipTap JSON). Structure is enforced by the editor schema on load; here we only
// require the envelope and bound the size (checked in bytes by the caller).
export const docContentSchema = z
	.object({ type: z.literal('doc'), content: z.array(z.record(z.string(), z.unknown())).optional() })
	.passthrough();

/** A page icon: an emoji (up to 16 characters) or `file:<key>` of an uploaded image (see page-icon.ts); '' means none. */
export const iconSchema = z
	.string()
	.max(MAX_ICON_LENGTH)
	.refine((v) => v === '' || isValidIcon(v), 'icon must be an emoji (up to 16 characters) or file:<key> of an uploaded image');

/** A row cover: a preset id (see COVER_PRESETS) or `file:<key>` of an uploaded image; '' means none. */
export const rowCoverSchema = z
	.string()
	.max(MAX_ICON_LENGTH)
	.refine(
		(v) => v === '' || (COVER_PRESETS as readonly string[]).includes(v) || iconFileKey(v) !== null,
		`cover must be one of ${COVER_PRESETS.join(', ')} or file:<key> of an uploaded image`
	);

export const createPageSchema = z.object({
	kind: z.enum(['doc', 'project']),
	parent_id: z.string().uuid().nullable().optional(),
	title: z.string().max(300).optional(),
	icon: iconSchema.nullable().optional()
});

export const updatePageSchema = z
	.object({
		title: z.string().max(300),
		icon: iconSchema.nullable(),
		cover_key: z.string().max(200).nullable(),
		content: docContentSchema,
		schema: databaseSchemaSchema,
		favorite: z.boolean(),
		parent_id: z.string().uuid().nullable(),
		position: z.number().finite()
	})
	.partial()
	.strict();

/**
 * POST /api/pages/:id/move. `parent_id` is required (null = top level). Where among the new siblings: `before_id` /
 * `after_id` (a live sibling under that parent), or `index` (0-based among the live siblings); none = last.
 */
export const movePageSchema = z
	.object({
		parent_id: z.string().uuid().nullable(),
		before_id: z.string().uuid().optional(),
		after_id: z.string().uuid().optional(),
		index: z.number().int().min(0).max(100_000).optional()
	})
	.strict()
	.refine((o) => [o.before_id, o.after_id, o.index].filter((v) => v !== undefined).length <= 1, 'give at most one of before_id, after_id, index');
export type MovePageInput = z.infer<typeof movePageSchema>;

/** POST /api/pages/:id/duplicate. The body may be omitted. */
export const duplicatePageSchema = z.object({ include_children: z.boolean().default(true) }).strict();
export type DuplicatePageInput = z.infer<typeof duplicatePageSchema>;

// ------------------------------------------------------------------------------------------------------------ rows
/** A checklist item as it may ARRIVE: the id and the done flag may be missing (normalizeValue fills them in). */
export const checklistItemSchema = z.object({ id: id.optional(), text: z.string().max(LIMITS.checklistTextChars), done: z.boolean().optional() }).strict();

/**
 * What a cell may look like on the wire. Only the SHAPE is checked here (nothing that json_patch could deep-merge: no plain
 * objects); whether the value suits its property is decided by normalizeValue (src/lib/db/values.ts) in rows.ts.
 */
export const rowValueSchema = z.union([
	z.string().max(LIMITS.textChars),
	z.number().finite(),
	z.boolean(),
	z.null(),
	z.array(z.string().max(200)).max(LIMITS.relationRows),
	z.array(checklistItemSchema).max(LIMITS.checklistItems)
]);
export const rowPropsSchema = z.record(z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/), rowValueSchema).refine((o) => Object.keys(o).length <= LIMITS.properties, `at most ${LIMITS.properties} properties`);

const atMostOne = (o: { before_id?: string; after_id?: string }) => o.before_id === undefined || o.after_id === undefined;

/** POST /api/pages/:id/rows. Every field is optional; `id` makes a retry idempotent (and lets the client undo a delete). */
export const createRowSchema = z
	.object({
		id: uuid,
		sprint_id: z.string().min(1).max(100).nullable(),
		props: rowPropsSchema,
		content: docContentSchema.nullable(),
		icon: iconSchema.nullable(),
		cover: rowCoverSchema.nullable(),
		before_id: uuid,
		after_id: uuid
	})
	.partial()
	.strict()
	.refine(atMostOne, 'give at most one of before_id, after_id');
export type CreateRowInput = z.infer<typeof createRowSchema>;

/** PATCH /api/rows/:id. A `null` prop value clears that cell; `content: null` removes the body. */
export const updateRowSchema = z
	.object({
		props: rowPropsSchema,
		content: docContentSchema.nullable(),
		position: z.number().finite(),
		icon: iconSchema.nullable(),
		cover: rowCoverSchema.nullable(),
		sprint_id: z.string().min(1).max(100).nullable()
	})
	.partial()
	.strict();
export type UpdateRowInput = z.infer<typeof updateRowSchema>;

/** POST /api/pages/:id/rows/bulk: delete and/or update up to LIMITS.bulk rows in total, all or nothing. */
export const bulkRowsSchema = z
	.object({
		delete: z.array(uuid).max(LIMITS.bulk),
		update: z.array(z.object({ id: uuid, props: rowPropsSchema }).strict()).max(LIMITS.bulk)
	})
	.partial()
	.strict()
	.refine((o) => (o.delete?.length ?? 0) + (o.update?.length ?? 0) <= LIMITS.bulk, `at most ${LIMITS.bulk} rows per request`);
export type BulkRowsInput = z.infer<typeof bulkRowsSchema>;

export type PageSummary = {
	id: string;
	parent_id: string | null;
	kind: 'doc' | 'project';
	title: string;
	icon: string | null;
	position: number;
	favorite: boolean;
	updated_at: number;
	/** The page is locked (read-only until unlocked). Always set by the server; optional so older callers need not know it. */
	locked?: boolean;
	/** Protected system project flag (e.g. the built-in Website project). */
	is_system?: boolean;
	/** Stable system key (e.g. `'web'` for the built-in Website project). */
	system_key?: string | null;
};

export type Page = PageSummary & {
	cover_key: string | null;
	content: unknown | null;
	schema: DatabaseSchema | null;
	trashed_at: number | null;
	created_at: number;
};

/**
 * One search result. `type: 'row'` hits point at the database page that holds the row: `id` and `row_id` are the row's id,
 * `page_id` is the database page (open it at `/p/<page_id>?row=<row_id>`). Page hits have `row_id: null`.
 */
export type SearchHit = {
	type: 'page' | 'row';
	id: string;
	page_id: string;
	/** Rows: the row's id (same as `id`). Pages: null (the server always sends it; optional so client-made hits need not). */
	row_id?: string | null;
	kind: 'doc' | 'project';
	title: string;
	icon: string | null;
	/** For rows: the database's title. */
	context: string | null;
	snippet: string;
};

/**
 * The row type of the first database client. Kept so existing imports compile: a row as the list returns it (`RowSummary`)
 * or as GET /api/rows/:id returns it (`RowFull`, with `content`). New code should use RowSummary / RowFull.
 */
export type Row = Omit<RowSummary, 'props'> & { props: Record<string, unknown>; content?: unknown | null };
