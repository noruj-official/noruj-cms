// Database "schema v2" - the contract every database module is written against (server, client store, query engine,
// views). TYPES AND CONSTANTS ONLY. The zod mirrors live in src/lib/schemas.ts (owner: data-contract agent) and must stay
// mutually assignable with these types. Every key added in v2 is OPTIONAL, so an existing v1 schema is a valid v2 schema.
//
// Row values are stored as JSON in `db_rows.props` ({ [propertyId]: value }) and merged with SQLite json_patch
// (RFC 7396): `null` clears a key, ARRAYS ARE REPLACED WHOLE, and OBJECTS ARE DEEP-MERGED, so a cell value must never be
// a plain object (checklist items are objects but live inside an array, which is fine).

export const PROPERTY_TYPES = [
	'title',
	'text',
	'number',
	'select',
	'multi_select',
	'date',
	'checkbox',
	'url',
	'checklist',
	'created_time',
	'last_edited_time',
	'relation',
	'media'
] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];

export const COLORS = ['gray', 'red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink'] as const;
export type Color = (typeof COLORS)[number];

export type SelectOption = { id: string; name: string; color: Color; isComplete?: boolean };

/** Per-property settings. One flat bag; each key only means something for the types noted. Unknown keys are rejected. */
export type PropertyConfig = {
	/** number */
	format?: 'plain' | 'percent' | 'currency';
	/** number with format 'currency': ISO 4217 code, three capital letters (e.g. "USD") */
	currency?: string;
	/** number: fixed decimals 0..8 (omitted = as typed) */
	decimals?: number;
	/** date, created_time, last_edited_time */
	dateFormat?: 'friendly' | 'us' | 'eu' | 'iso';
	/** date: new values include a time of day; created_time / last_edited_time: show the time */
	time?: boolean;
	/** date, created_time, last_edited_time: 12-hour clock (default is the browser locale) */
	hour12?: boolean;
	/** relation: id of the target database PAGE (must be one of the user's own databases; may be the same database) */
	databaseId?: string;
};

export type Property = {
	id: string; // /^[a-zA-Z0-9_-]{1,40}$/ ; the title property's id is "title" in every new database
	name: string; // 1..100, unique within the database (case-insensitive)
	type: PropertyType;
	options?: SelectOption[]; // select, multi_select: <= 50, unique ids and unique names
	config?: PropertyConfig;
};

// ---------------------------------------------------------------------------------------------------- cell values
//   title, text      string (<= 10,000 chars)         (title must stay a string; null/absent = empty)
//   url              string (<= 2,000 chars). Render as a link ONLY when it parses as http(s) or mailto.
//   number           finite number | null
//   select           option id | null
//   multi_select     option ids, string[] (<= 50, unique)
//   date             string. Floating local time, NO timezone (this is a personal workspace):
//                      "YYYY-MM-DD"            all day
//                      "YYYY-MM-DDTHH:mm"      with a time
//                      "<start>/<end>"         a range; both halves have the same shape; start <= end
//   checkbox         true | absent/null  (false is stored as null so JSON stays small)
//   checklist        ChecklistItem[] (<= 100 items)
//   relation         row ids (uuid) of config.databaseId's rows, string[] (<= 100, unique)
//   media            "file:<key>" strings of the user's own uploaded IMAGES, string[] (<= 20)
//   created_time     NOT STORED. Derived from the row's created_at.
//   last_edited_time NOT STORED. Derived from the row's updated_at (only prop/content edits bump it, not moves).
export type ChecklistItem = { id: string; text: string; done: boolean };
export type CellValue = string | number | boolean | null | string[] | ChecklistItem[];

export const COMPUTED_TYPES = ['created_time', 'last_edited_time'] as const satisfies readonly PropertyType[];

// ---------------------------------------------------------------------------------------------------------- views
export const VIEW_TYPES = ['table', 'board', 'gallery', 'list', 'calendar'] as const;
export type ViewType = (typeof VIEW_TYPES)[number];

/**
 * Operators by property type (the single source of truth; the UI offers exactly these and the server rejects others).
 *   title/text/url   is, is_not, contains, not_contains, starts_with, ends_with, empty, not_empty        value: string
 *   number           eq, neq, gt, gte, lt, lte, empty, not_empty                                         value: number
 *   select           is_any, is_none, empty, not_empty                                                   value: string[] (option ids)
 *   multi_select     is_any (has at least one), is_none, has_all, empty, not_empty                       value: string[] (option ids)
 *   checkbox         checked, unchecked                                                                  (no value)
 *   checklist        complete, incomplete, empty, not_empty                                              (no value)
 *   date, created_time, last_edited_time
 *                    is, before, after, on_or_before, on_or_after, between, empty, not_empty             value: date text, value2 for between.
 *                    A date value is "YYYY-MM-DD" or a relative token "@today" / "@today+N" / "@today-N" (|N| <= 3650).
 *   relation         has_any, empty, not_empty                                                           value: string[] (row ids)
 *   media            empty, not_empty                                                                    (no value)
 * Text comparisons are case-insensitive and Unicode-folded (NFKC). `empty` means: absent, null, "", [] or false-ish per type.
 */
export const FILTER_OPS = [
	'is',
	'is_not',
	'contains',
	'not_contains',
	'starts_with',
	'ends_with',
	'eq',
	'neq',
	'gt',
	'gte',
	'lt',
	'lte',
	'is_any',
	'is_none',
	'has_all',
	'has_any',
	'checked',
	'unchecked',
	'complete',
	'incomplete',
	'before',
	'after',
	'on_or_before',
	'on_or_after',
	'between',
	'empty',
	'not_empty'
] as const;
export type FilterOp = (typeof FILTER_OPS)[number];

export type Filter = {
	id: string;
	prop: string;
	op: FilterOp;
	value?: string | number | string[];
	value2?: string | number;
};
/** A group of conditions combined with AND or OR. The view's `filter` is the root group. Depth <= 3, <= 50 conditions in all. */
export type FilterGroup = { id: string; op: 'and' | 'or'; items: (Filter | FilterGroup)[] };

export type Sort = { prop: string; dir: 'asc' | 'desc' }; // <= 5, a property at most once

export const CALC_OPS = [
	'count', // every row (any property)
	'count_empty',
	'count_filled',
	'percent_empty',
	'percent_filled',
	'unique', // distinct non-empty values
	'sum',
	'average',
	'median',
	'min',
	'max', // number
	'checked',
	'unchecked',
	'percent_checked', // checkbox
	'earliest',
	'latest' // date, created_time, last_edited_time
] as const;
export type CalcOp = (typeof CALC_OPS)[number];

export const DATE_GROUPS = ['relative', 'day', 'week', 'month', 'year'] as const;
export type DateGroup = (typeof DATE_GROUPS)[number];

export type View = {
	id: string;
	type: ViewType;
	name: string; // 1..60

	// ----- common to every layout (all optional)
	filter?: FilterGroup;
	sorts?: Sort[];
	/** property ids not shown in this view (the title property can never be hidden) */
	hidden?: string[];
	/** display order of property ids; ids not listed follow in schema order. The title is always first. */
	order?: string[];
	/** table: column widths in px (60..800), default 180 (title 260) */
	widths?: Record<string, number>;
	/** table: property ids whose cells wrap instead of truncating */
	wrap?: string[];
	/** table: keep the title column pinned while scrolling sideways */
	freeze?: boolean;
	/** table footer calculation per property */
	calc?: Record<string, CalcOp>;

	// ----- grouping (board requires groupBy; table may group too)
	/** select, multi_select, checkbox or date property id */
	groupBy?: string;
	dateGroup?: DateGroup; // groupBy a date property (default 'month')
	/** group keys in display order: select option ids, "true"/"false" for checkbox, bucket keys for dates; "none" = no value */
	groupOrder?: string[];
	groupHidden?: string[];
	hideEmptyGroups?: boolean;

	// ----- board, gallery, list cards
	/** properties shown on each card/row (besides the title), in order; default = the first 3 visible non-title properties */
	cardProps?: string[];
	/** gallery/board cover: a media property id, or "page" = none (default none) */
	cover?: string;
	cardSize?: 'sm' | 'md' | 'lg';

	// ----- calendar
	dateProp?: string; // a date property id
	firstDay?: 0 | 1 | 6; // 0 Sunday, 1 Monday, 6 Saturday
	showWeekends?: boolean;
};

export type DatabaseSchema = { properties: Property[]; views: View[] };

export const LIMITS = {
	properties: 50,
	views: 20,
	options: 50,
	rows: 5_000,
	filters: 50,
	filterDepth: 3,
	sorts: 5,
	textChars: 10_000,
	urlChars: 2_000,
	checklistItems: 100,
	checklistTextChars: 200,
	relationRows: 100,
	mediaFiles: 20,
	bulk: 200,
	/** 'create' and the importers must refuse more rows than this per request */
	importRows: 5_000
} as const;

// ------------------------------------------------------------------------------------------------------------ rows
export type RowSummary = {
	id: string;
	page_id: string;
	props: Record<string, CellValue>;
	position: number;
	created_at: number;
	updated_at: number;
	/** emoji or "file:<key>" (same rules as a page icon) */
	icon: string | null;
	/** cover preset id (see src/lib/components/page/covers.ts) or "file:<key>" */
	cover: string | null;
	/** the row has a body document (not loaded in lists) */
	has_content: boolean;
	/** optional Jira-style issue key (e.g. NRJ-1) when project key is enabled on the database */
	issue_key?: string | null;
	/** optional sprint id this row belongs to (null/absent = backlog) */
	sprint_id?: string | null;
};
export type RowFull = RowSummary & { content: unknown | null };

/** Result of validating one incoming value (implemented in src/lib/db/values.ts, used by server and client). */
export type ValueCheck = { ok: true; value: CellValue } | { ok: false; error: string };
