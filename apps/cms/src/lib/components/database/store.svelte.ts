// The client core of a database page: one DatabaseStore per open database (the page remounts per page, so a store never
// outlives its database and its undo history starts empty). Every layout, menu and cell talks to this class, never to
// the API directly. Contract: .reports/db-contract.md ("Client contracts") and .reports/db-B.md.
//
// How edits travel
//   rows     optimistic. The cell changes on screen at once; the request goes into a per-row queue (so two edits of one row
//            reach the server in order and a row is never edited before it exists). If it fails the cell goes back to the
//            last value the server confirmed and `error` says why (audit defect 3 for rows).
//   schema   optimistic too, but the document is sent whole, so edits are applied as small functions ("mutators") to the
//            LATEST SAVED schema, one at a time. An edit the server refuses is dropped (it never poisons the next ones) and
//            what is on screen is rebuilt from the saved schema plus the edits still waiting. Edits are validated before
//            they are accepted (schema-ops.ts), so an empty option name or a 51st option never even leaves the browser.
//   reload   `refresh()` re-reads rows and schema when the tab comes back, but only when nothing is waiting to be sent.

import { goto } from '$app/navigation';
import { page as route } from '$app/state';
import { ApiError, api, dbApi } from '#lib/api.js';
import {
	wouldCreateCycle,
	type BlockedStatus,
	type IssueRelation,
	type IssueRelationKind
} from '#lib/db/relations.js';
import { LIMITS, type CellValue, type DatabaseSchema, type Property, type PropertyConfig, type PropertyType, type RowSummary, type SelectOption, type View, type ViewType } from '#lib/db/types.js';
import type { SprintView } from '#lib/projects.js';
import type { Page } from '#lib/schemas.js';
import { applyLayout } from './layout-deps.js';
import { newRowDefaultsOf, visibleRowsOf } from './query-adapter.js';
import { insertSorted, normalizeCell, sameCell, sameRow, slotPosition, toSummary, type RowLike, type Slot } from './row-ops.js';
import {
	clone,
	copyView,
	dropOption,
	dropProperty,
	idSequence,
	movedOrder,
	newId,
	nextOption,
	patchProperty,
	repairSchema,
	uniqueName,
	validateSchema,
	VIEW_LABEL,
	visiblePropertiesOf,
	type PropertyPatch
} from './schema-ops.js';

export type { Slot } from './row-ops.js';
export type { PropertyPatch } from './schema-ops.js';

/** How many undo steps are kept. */
export const UNDO_LIMIT = 50;
/** Focus and visibilitychange arrive together when a tab comes back: one refresh per this many milliseconds is enough. */
const REFRESH_GAP_MS = 1000;
const NO_OP = () => {};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A row as remembered by undo: the light row, plus its body once the server has handed it over (DELETE ?return=1). */
type RowSnap = RowSummary & { content?: unknown };

type Undoable =
	| { kind: 'cell'; rowId: string; propId: string; before: CellValue; after: CellValue }
	| { kind: 'create'; rows: RowSnap[] }
	| { kind: 'delete'; rows: RowSnap[] }
	| { kind: 'move'; rowId: string; before: number; after: number }
	| { kind: 'group'; entries: Undoable[] };

type Edit = { run: (s: DatabaseSchema) => void; onSaved?: () => void };
type CellState = { confirmed: CellValue; count: number; failed: boolean };
export type Opts = {
	/** false = do not put this on the undo stack (undo/redo themselves, and programmatic changes). */
	record?: boolean;
};

export type NewProperty = { name: string; type: Exclude<PropertyType, 'title'>; options?: SelectOption[]; config?: PropertyConfig; id?: string };

export class DatabaseStore {
	/** The database page id. */
	readonly pageId: string;
	#readonly: () => boolean = () => false;
	#trashedAtOpen = false;

	// ---- state (read by every layout) ------------------------------------------------------------------------------
	/** The schema as it looks right now, including edits still on their way to the server. Never mutate it: use the methods. */
	schema = $state.raw<DatabaseSchema>({ properties: [], views: [] });
	/** All rows, in position order (light rows: no body). Replaced, never mutated. */
	rows = $state.raw<RowSummary[]>([]);
	/** The message of the last failed change (shown in the `db-error` banner), or null. */
	error = $state<string | null>(null);
	/** Id of the active view. May name a view that no longer exists: always use `view`. */
	activeViewId = $state('');
	/** The in-view search text (the SearchBox writes it; `visibleRows` applies it). */
	search = $state('');
	/** Whether Table view shows the column summary (Calculate) footer row. Opt-in so empty tables stay clean. */
	showCalc = $state(false);
	/** Project key enabled on this database (e.g. "NRJ"), or null. */
	projectKey = $state<string | null>(null);
	/** Sprints configured on this database. */
	sprints = $state.raw<SprintView[]>([]);
	/** Typed issue relations (`blocks` / `blocked_by`), fetched once per project view. */
	relations = $state.raw<IssueRelation[]>([]);
	/** Active sprint filter: 'all' | 'backlog' | <sprintId>. */
	activeSprintFilter = $state('all');
	/** Writes that have been accepted on screen but not confirmed by the server yet. */
	pending = $state(0);
	/** The server said the database is locked / in the trash (changed in another window). */
	remoteLocked = $state(false);
	remoteTrashed = $state(false);
	undoStack = $state.raw<Undoable[]>([]);
	redoStack = $state.raw<Undoable[]>([]);

	/** The element that holds the database UI (set by the Shell): drafts are committed from the focused field inside it. */
	root: HTMLElement | null = null;
	/** Extra "commit what is typed" callbacks (a cell editor with its own draft registers one). Run before every flush. */
	flushHooks = new Set<() => void>();

	// ---- derived ---------------------------------------------------------------------------------------------------
	/** True once the page is in the trash (it was when opened, or the server said so since). */
	trashed = $derived(this.#trashedAtOpen || this.remoteTrashed);
	/** Locked, trashed or marked read-only by the page: nothing can be edited. */
	readOnly = $derived(this.#readonly() || this.remoteLocked || this.trashed);
	/** Read-only because of the lock (not the trash). */
	locked = $derived(this.readOnly && !this.trashed);

	/** The active view (the first one when the remembered id is gone). */
	view = $derived<View>(this.schema.views.find((v) => v.id === this.activeViewId) ?? this.schema.views[0]!);
	/** Every property, in schema order. */
	properties = $derived(this.schema.properties);
	/** The title property. */
	titleProperty = $derived(this.schema.properties.find((p) => p.type === 'title')!);
	/** The properties the active view shows as columns / fields: its order, minus what it hides. */
	visibleProperties = $derived(visiblePropertiesOf(this.schema, this.view));
	byId = $derived(new Map(this.rows.map((r) => [r.id, r])));
	/** The rows the active view shows, in its order: filtered, searched, sprint-filtered and sorted. */
	visibleRows = $derived.by(() => {
		const base = visibleRowsOf(this.rows, this.schema, this.view, this.search);
		if (this.activeSprintFilter === 'all') return base;
		if (this.activeSprintFilter === 'backlog') return base.filter((r) => !r.sprint_id);
		return base.filter((r) => r.sprint_id === this.activeSprintFilter);
	});
	canUndo = $derived(this.undoStack.length > 0 && !this.readOnly);
	canRedo = $derived(this.redoStack.length > 0 && !this.readOnly);
	/** Something is still being saved. */
	busy = $derived(this.pending > 0);
	/** Blocked/blocking status indexed by issue row id (computed once from `relations`). */
	blockedStatusById = $derived.by(() => {
		const map = new Map<string, BlockedStatus>();
		for (const rel of this.relations) {
			if (rel.sourceId === rel.targetId) continue;
			const blocker = rel.kind === 'blocks' ? rel.sourceId : rel.targetId;
			const blocked = rel.kind === 'blocks' ? rel.targetId : rel.sourceId;
			if (blocker === blocked) continue;

			let blockedEntry = map.get(blocked);
			if (!blockedEntry) {
				blockedEntry = { blockedBy: [], blocking: [], isBlocked: false };
				map.set(blocked, blockedEntry);
			}
			if (!blockedEntry.blockedBy.includes(blocker)) {
				blockedEntry.blockedBy.push(blocker);
				blockedEntry.isBlocked = true;
			}

			let blockerEntry = map.get(blocker);
			if (!blockerEntry) {
				blockerEntry = { blockedBy: [], blocking: [], isBlocked: false };
				map.set(blocker, blockerEntry);
			}
			if (!blockerEntry.blocking.includes(blocked)) {
				blockerEntry.blocking.push(blocked);
			}
		}
		return map;
	});
	/** The row open in the peek / detail (`?row=<id>` in the address), or null. */
	openRowId = $derived.by(() => {
		const id = route.url.searchParams.get('row');
		return id && UUID.test(id) ? id : null;
	});

	// ---- internals -------------------------------------------------------------------------------------------------
	#saved: DatabaseSchema;
	#edits: Edit[] = [];
	#schemaQueue: Promise<unknown> = Promise.resolve();
	#tails = new Map<string, Promise<unknown>>();
	#inflight = new Set<Promise<unknown>>();
	#cells = new Map<string, CellState>();
	/** Rows whose creation failed: later queued jobs for them are skipped. */
	#dead = new Set<string>();
	/** An old server may answer a create with an id of its own: the id we chose maps to it. */
	#alias = new Map<string, string>();
	#group: Undoable[] | null = null;
	/** Bumped by every local change: a fetch that started before one is stale and is thrown away. */
	#version = 0;
	#refreshing = false;
	#lastRefresh = Date.now();

	constructor(init: { page: Page; rows: ReadonlyArray<RowLike>; readonly: () => boolean }) {
		this.pageId = init.page.id;
		this.#readonly = init.readonly;
		this.#trashedAtOpen = init.page.trashed_at !== null;
		this.#saved = clone((init.page.schema ?? { properties: [], views: [] }) as DatabaseSchema);
		this.schema = clone(this.#saved);
		this.rows = init.rows.map(toSummary);
		this.activeViewId = this.schema.views[0]?.id ?? '';
	}

	// ============================================================================================ small helpers
	propertyById = (id: string | undefined): Property | undefined => (id ? this.schema.properties.find((p) => p.id === id) : undefined);
	rowById = (id: string): RowSummary | undefined => this.byId.get(this.#rid(id));
	#rid = (id: string) => this.#alias.get(id) ?? id;

	/**
	 * Cell values a new row gets so that it shows up in the active view: from its filters, and from `groupKey` (the key of the
	 * group whose "new" button was used: a select option id, "true", a date bucket). `addRow` already applies the filter part.
	 */
	newRowDefaults = (groupKey?: string): Record<string, CellValue> => newRowDefaultsOf(this.schema, this.view, groupKey);

	dismissError = () => void (this.error = null);

	#fail(e: unknown) {
		if (e instanceof ApiError) {
			if (e.status === 423) this.remoteLocked = true;
			else if (e.status === 409 && /trash/i.test(e.message)) this.remoteTrashed = true;
			this.error = e.message;
		} else if (e instanceof TypeError) {
			this.error = 'Could not reach the server. Your last change was not saved.';
		} else {
			this.error = e instanceof Error ? e.message : 'Something went wrong';
		}
	}

	// ============================================================================================ the write queues
	/**
	 * Resolves once every schema edit accepted so far has been saved (or refused). A row write waits for it: the server checks
	 * a cell against the SAVED schema, so a value that uses an option or property created a moment ago must not overtake it.
	 */
	#schemaSettled = () => this.#schemaQueue.then(NO_OP, NO_OP);

	/** Runs `job` after every earlier job of the same row. A failed job does not stop the ones behind it. */
	#enqueue<T>(rowId: string, job: () => Promise<T>): Promise<T> {
		const run = (this.#tails.get(rowId) ?? Promise.resolve()).then(this.#schemaSettled).then(job);
		const tail = run.then(NO_OP, NO_OP);
		this.#tails.set(rowId, tail);
		this.#inflight.add(tail);
		this.pending++;
		void tail.then(() => {
			this.pending--;
			this.#inflight.delete(tail);
			if (this.#tails.get(rowId) === tail) this.#tails.delete(rowId);
		});
		return run;
	}

	/** Runs `job` after every earlier job of ALL the given rows (a request that touches several rows). */
	#enqueueMany<T>(rowIds: string[], job: () => Promise<T>): Promise<T> {
		const run = Promise.all(rowIds.map((id) => this.#tails.get(id) ?? Promise.resolve())).then(this.#schemaSettled).then(job);
		const tail = run.then(NO_OP, NO_OP);
		for (const id of rowIds) this.#tails.set(id, tail);
		this.#inflight.add(tail);
		this.pending++;
		void tail.then(() => {
			this.pending--;
			this.#inflight.delete(tail);
			for (const id of rowIds) if (this.#tails.get(id) === tail) this.#tails.delete(id);
		});
		return run;
	}

	/** Commits what is typed in the focused field (without taking focus away), so a flush or a tab switch never loses it (audit defect 10). */
	commitDrafts() {
		for (const hook of this.flushHooks) hook();
		const el = typeof document === 'undefined' ? null : document.activeElement;
		if (!this.root || !el || !this.root.contains(el)) return;
		const textual = el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'range', 'color', 'file'].includes(el.type));
		if (textual) el.dispatchEvent(new Event('change', { bubbles: true }));
	}

	/** True while the user is typing in a field of the database (a refresh must not replace what they are typing in). */
	isEditing(): boolean {
		const el = typeof document === 'undefined' ? null : document.activeElement;
		if (!this.root || !el || !this.root.contains(el)) return false;
		return el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'range', 'color', 'file'].includes(el.type));
	}

	/** Commits drafts and resolves when everything accepted so far has reached the server (or failed). Used before navigating away. */
	async flush(): Promise<void> {
		this.commitDrafts();
		for (let i = 0; i < 20; i++) {
			const waiting = [...this.#inflight, this.#schemaQueue];
			await Promise.allSettled(waiting);
			if (this.#inflight.size === 0 && this.#edits.length === 0) return;
		}
	}

	// ============================================================================================ cells
	#updateRow(id: string, fn: (r: RowSummary) => RowSummary) {
		const i = this.rows.findIndex((r) => r.id === id);
		if (i < 0) return;
		const next = this.rows.slice();
		next[i] = fn(this.rows[i]!);
		this.rows = next;
	}
	#setLocalCell(rowId: string, propId: string, value: CellValue) {
		this.#updateRow(rowId, (r) => {
			const props = { ...r.props };
			if (value === null) delete props[propId];
			else props[propId] = value;
			return { ...r, props };
		});
	}

	/** Sets one cell. Empty values ('' / false / []) clear it. Returns false when nothing changed (same value, read-only, unknown row or property). */
	setCell(rowId: string, propId: string, value: unknown, opts: Opts = {}): boolean {
		if (this.readOnly) return false;
		const id = this.#rid(rowId);
		const row = this.byId.get(id);
		const prop = this.propertyById(propId);
		if (!row || !prop || prop.type === 'created_time' || prop.type === 'last_edited_time') return false;
		const after = normalizeCell(value);
		const before = normalizeCell(row.props[propId]);
		if (sameCell(before, after)) return false;
		this.error = null;
		this.#version++;
		this.#setLocalCell(id, propId, after);
		const entry = this.#record(opts, { kind: 'cell', rowId: id, propId, before, after });

		const key = `${id}\u0000${propId}`;
		let state = this.#cells.get(key);
		if (!state) this.#cells.set(key, (state = { confirmed: before, count: 0, failed: false }));
		const st = state;
		st.count++;
		this.#enqueue(id, async () => {
			if (this.#dead.has(id)) return;
			const saved = await dbApi.patchRow(this.#rid(id), { props: { [propId]: after } });
			st.confirmed = after;
			if (saved?.updated_at) this.#updateRow(this.#rid(id), (r) => ({ ...r, updated_at: saved.updated_at }));
		})
			.catch((e) => {
				st.failed = true;
				this.#fail(e);
				this.#forget(entry);
			})
			.finally(() => {
				st.count--;
				if (st.count > 0) return;
				this.#cells.delete(key);
				// Nothing newer is waiting: show what the server really has.
				if (st.failed) this.#setLocalCell(this.#rid(id), propId, st.confirmed);
			});
		return true;
	}

	/** Row metadata and body edits that are not cells (icon, cover, body). Queued like cells; not undoable. */
	patchRow(rowId: string, patch: { icon?: string | null; cover?: string | null; content?: unknown | null }): boolean {
		if (this.readOnly) return false;
		const id = this.#rid(rowId);
		const row = this.byId.get(id);
		if (!row) return false;
		this.error = null;
		this.#version++;
		const before = { icon: row.icon, cover: row.cover, has_content: row.has_content };
		this.#updateRow(id, (r) => ({
			...r,
			...(patch.icon !== undefined ? { icon: patch.icon } : {}),
			...(patch.cover !== undefined ? { cover: patch.cover } : {}),
			...(patch.content !== undefined ? { has_content: patch.content !== null } : {})
		}));
		this.#enqueue(id, async () => {
			if (this.#dead.has(id)) return;
			const saved = await dbApi.patchRow(this.#rid(id), patch);
			if (saved?.updated_at) this.#updateRow(this.#rid(id), (r) => ({ ...r, updated_at: saved.updated_at }));
		}).catch((e) => {
			this.#fail(e);
			this.#updateRow(this.#rid(id), (r) => ({ ...r, ...before }));
		});
		return true;
	}

	// ============================================================================================ rows
	/**
	 * Adds a row (visible at once). `props` are merged over `newRowDefaults()`. `slot` says where it goes (default: the end).
	 * Returns the new row, or undefined when the database is read-only or full.
	 */
	addRow(props: Record<string, unknown> = {}, slot: Slot = { end: true }, opts: Opts = {}): RowSummary | undefined {
		if (this.readOnly) return undefined;
		if (this.rows.length >= LIMITS.rows) {
			this.error = `A database can hold at most ${LIMITS.rows.toLocaleString()} rows.`;
			return undefined;
		}
		const cells: Record<string, CellValue> = {};
		for (const [k, v] of Object.entries({ ...this.newRowDefaults(), ...props })) {
			const n = normalizeCell(v);
			if (n !== null && this.propertyById(k)) cells[k] = n;
		}
		const now = Date.now();
		const row: RowSummary = {
			id: crypto.randomUUID(),
			page_id: this.pageId,
			props: cells,
			position: slotPosition(this.rows, slot) ?? slotPosition(this.rows, { end: true })!,
			created_at: now,
			updated_at: now,
			icon: null,
			cover: null,
			has_content: false
		};
		this.error = null;
		this.#version++;
		this.rows = insertSorted(this.rows, row);
		const entry = this.#record(opts, { kind: 'create', rows: [row] });
		this.#queueCreate(row, 'end' in slot ? {} : 'before' in slot ? { before_id: slot.before } : { after_id: slot.after }, entry);
		return row;
	}

	/** A new row right above or below another one. */
	insertRow(where: { before: string } | { after: string }, props: Record<string, unknown> = {}, opts: Opts = {}): RowSummary | undefined {
		const anchor = 'before' in where ? where.before : where.after;
		return this.addRow(props, 'before' in where ? { before: this.#rid(anchor) } : { after: this.#rid(anchor) }, opts);
	}

	#queueCreate(row: RowSnap, place: { before_id?: string; after_id?: string }, entry?: Undoable) {
		const id = row.id;
		this.#dead.delete(id);
		this.#enqueue(id, async () => {
			const saved = await dbApi.createRow(this.pageId, {
				id,
				props: row.props,
				...(row.content !== undefined && row.content !== null ? { content: row.content } : {}),
				...(row.icon ? { icon: row.icon } : {}),
				...(row.cover ? { cover: row.cover } : {}),
				...place
			});
			this.#adopt(id, saved);
		}).catch((e) => {
			this.#dead.add(id);
			this.rows = this.rows.filter((r) => r.id !== id);
			this.#fail(e);
			this.#forget(entry);
		});
	}

	/** Takes what the server decided (position, timestamps, issue_key, sprint_id, and an id of its own on an old server) into the local row. */
	#adopt(id: string, saved: RowLike | undefined) {
		if (!saved) return;
		if (saved.id !== id) this.#alias.set(id, saved.id);
		this.#updateRow(id, (r) => ({
			...r,
			id: saved.id,
			position: saved.position,
			created_at: saved.created_at,
			updated_at: saved.updated_at,
			issue_key: saved.issue_key ?? r.issue_key ?? null,
			sprint_id: saved.sprint_id !== undefined ? saved.sprint_id : (r.sprint_id ?? null)
		}));
		if (saved.id !== id) {
			const tail = this.#tails.get(id);
			if (tail) this.#tails.set(saved.id, tail);
		}
		if (saved.id === id) this.rows = [...this.rows].sort((a, b) => a.position - b.position || a.created_at - b.created_at);
	}

	/** Loads project key, sprints, and issue relations for this database (one fetch per project view). */
	async loadProjectMeta(): Promise<void> {
		if (this.trashed) return;
		const [keyRes, sprintsRes, relationsRes] = await Promise.all([
			api<{ projectKey: string | null }>(`/api/projects/key?pageId=${encodeURIComponent(this.pageId)}`).catch(
				() => null
			),
			api<{ sprints: SprintView[] }>(`/api/projects/sprints?pageId=${encodeURIComponent(this.pageId)}`).catch(
				() => null
			),
			api<{ relations: IssueRelation[] }>('/api/projects/relations').catch(() => null)
		]);
		if (keyRes) this.projectKey = keyRes.projectKey;
		if (sprintsRes) this.sprints = sprintsRes.sprints ?? [];
		if (relationsRes) this.relations = relationsRes.relations ?? [];
	}

	/** Return normalized relation views touching `rowId`, preserving the exact stored edge for deletion. */
	relationsForRow(rowId: string): { relation: IssueRelation; direction: IssueRelationKind; otherId: string }[] {
		const out: { relation: IssueRelation; direction: IssueRelationKind; otherId: string }[] = [];
		for (const rel of this.relations) {
			if (rel.sourceId === rel.targetId) continue;
			if (rel.sourceId === rowId) {
				out.push({ relation: rel, direction: rel.kind, otherId: rel.targetId });
			} else if (rel.targetId === rowId) {
				out.push({
					relation: rel,
					direction: rel.kind === 'blocks' ? 'blocked_by' : 'blocks',
					otherId: rel.sourceId
				});
			}
		}
		return out;
	}

	/** Add a typed `blocks` / `blocked_by` relation. Returns an error message or null on success. */
	async addRelation(sourceId: string, targetId: string, kind: IssueRelationKind): Promise<string | null> {
		if (this.readOnly) return 'Project is read-only.';
		if (sourceId === targetId) return 'An issue cannot relate to itself.';
		if (wouldCreateCycle(this.relations, sourceId, targetId, kind)) {
			return 'Relation would create a blocking cycle.';
		}
		try {
			const res = await api<{ relation: IssueRelation }>('/api/projects/relations', {
				method: 'POST',
				json: { sourceId, targetId, kind }
			});
			const created = res.relation ?? { sourceId, targetId, kind };
			const exists = this.relations.some(
				(r) => r.sourceId === created.sourceId && r.targetId === created.targetId && r.kind === created.kind
			);
			if (!exists) {
				this.relations = [...this.relations, created];
			}
			return null;
		} catch (err) {
			return err instanceof ApiError ? err.message : 'Could not add relation.';
		}
	}

	/** Remove a typed relation by its exact stored tuple. Returns an error message or null on success. */
	async removeRelation(sourceId: string, targetId: string, kind: IssueRelationKind): Promise<string | null> {
		if (this.readOnly) return 'Project is read-only.';
		try {
			const params = new URLSearchParams({ sourceId, targetId, kind });
			await api<{ removed: boolean }>(`/api/projects/relations?${params.toString()}`, {
				method: 'DELETE'
			});
			this.relations = this.relations.filter(
				(r) => !(r.sourceId === sourceId && r.targetId === targetId && r.kind === kind)
			);
			return null;
		} catch (err) {
			return err instanceof ApiError ? err.message : 'Could not remove relation.';
		}
	}

	/** Assigns a row to a sprint (or null for backlog). Optimistic with rollback on error. */
	setRowSprint(rowId: string, sprintId: string | null): boolean {
		if (this.readOnly) return false;
		const id = this.#rid(rowId);
		const row = this.byId.get(id);
		if (!row || (row.sprint_id ?? null) === sprintId) return false;
		const prev = row.sprint_id ?? null;
		this.error = null;
		this.#version++;
		this.#updateRow(id, (r) => ({ ...r, sprint_id: sprintId }));
		this.#enqueue(id, async () => {
			if (this.#dead.has(id)) return;
			const saved = await dbApi.patchRow(this.#rid(id), { sprint_id: sprintId });
			if (saved) this.#adopt(id, saved);
		}).catch((e) => {
			this.#updateRow(id, (r) => ({ ...r, sprint_id: prev }));
			this.#fail(e);
		});
		return true;
	}

	/** Duplicates a row (body, icon, cover and values) right below it. Waits for the server, which makes the copy. */
	async duplicateRow(rowId: string, opts: Opts = {}): Promise<RowSummary | undefined> {
		if (this.readOnly) return undefined;
		const id = this.#rid(rowId);
		if (!this.byId.has(id)) return undefined;
		if (this.rows.length >= LIMITS.rows) {
			this.error = `A database can hold at most ${LIMITS.rows.toLocaleString()} rows.`;
			return undefined;
		}
		this.error = null;
		try {
			const saved = await this.#enqueue(id, () => dbApi.duplicateRow(this.#rid(id)));
			const copy = toSummary(saved);
			this.#version++;
			if (!this.byId.has(copy.id)) this.rows = insertSorted(this.rows, copy);
			this.#record(opts, { kind: 'create', rows: [copy] });
			return copy;
		} catch (e) {
			this.#fail(e);
			return undefined;
		}
	}

	/** Deletes rows (they disappear at once; undo brings them back, body included). */
	deleteRows(rowIds: string[], opts: Opts = {}): boolean {
		if (this.readOnly) return false;
		const snaps = [...new Set(rowIds.map((i) => this.#rid(i)))].map((id) => this.byId.get(id)).filter((r): r is RowSummary => !!r).map((r): RowSnap => ({ ...r }));
		if (snaps.length === 0) return false;
		this.error = null;
		const entry = this.#record(opts, { kind: 'delete', rows: snaps });
		this.#removeRows(snaps, entry);
		return true;
	}

	/** Removes rows locally and on the server; each snapshot gets its body from the server's answer (for undo). */
	#removeRows(snaps: RowSnap[], entry?: Undoable) {
		this.#version++;
		const gone = new Set(snaps.map((s) => s.id));
		this.rows = this.rows.filter((r) => !gone.has(r.id));
		if (this.openRowId && gone.has(this.openRowId)) this.closeRow();
		const restore = (e: unknown, list: RowSnap[]) => {
			for (const s of list) if (!this.byId.has(s.id)) this.rows = insertSorted(this.rows, toSummary(s));
			this.#fail(e);
			this.#forget(entry);
		};
		// Rows without a body need nothing back from the server: many of them go in one atomic request.
		const light = snaps.filter((s) => !s.has_content);
		const bulk = light.length >= 2 ? light : [];
		for (const s of snaps) {
			if (bulk.includes(s)) continue;
			this.#enqueue(s.id, async () => {
				if (this.#dead.has(s.id)) return;
				const full = await dbApi.deleteRow(this.#rid(s.id), true);
				if (full && typeof full === 'object' && 'content' in full) s.content = full.content;
			}).catch((e) => restore(e, [s]));
		}
		if (bulk.length) {
			this.#enqueueMany(
				bulk.map((s) => s.id),
				async () => {
					const ids = bulk.map((s) => this.#rid(s.id)).filter((id) => !this.#dead.has(id));
					for (let i = 0; i < ids.length; i += LIMITS.bulk) await dbApi.bulkRows(this.pageId, { delete: ids.slice(i, i + LIMITS.bulk) });
				}
			).catch((e) => restore(e, bulk));
		}
	}

	/** Re-creates deleted rows under their old ids, in the place their position says (undo of a delete, redo of a create). */
	#restoreRows(snaps: RowSnap[]) {
		this.#version++;
		for (const snap of [...snaps].sort((a, b) => a.position - b.position)) {
			if (this.byId.has(snap.id)) continue;
			const next = this.rows.find((r) => r.position > snap.position);
			this.rows = insertSorted(this.rows, toSummary(snap));
			this.#queueCreate(snap, next ? { before_id: next.id } : {});
		}
	}

	/** Moves a row to a new place in the row order (the position the database keeps; views with a sort show their own order). */
	moveRow(rowId: string, slot: Slot, opts: Opts = {}): boolean {
		if (this.readOnly) return false;
		const id = this.#rid(rowId);
		const row = this.byId.get(id);
		if (!row) return false;
		const position = slotPosition(this.rows, slot, id);
		if (position === null || position === row.position) return false;
		this.error = null;
		this.#record(opts, { kind: 'move', rowId: id, before: row.position, after: position });
		this.#setPosition(id, position);
		return true;
	}

	#setPosition(rowId: string, position: number) {
		const id = this.#rid(rowId);
		const row = this.byId.get(id);
		if (!row || this.readOnly) return;
		const before = row.position;
		this.#version++;
		const next = this.rows.filter((r) => r.id !== id);
		this.rows = insertSorted(next, { ...row, position });
		this.#enqueue(id, async () => {
			if (this.#dead.has(id)) return;
			await dbApi.patchRow(this.#rid(id), { position });
		}).catch((e) => {
			this.#fail(e);
			const now = this.byId.get(this.#rid(id));
			if (now && now.position === position) this.rows = insertSorted(this.rows.filter((r) => r.id !== now.id), { ...now, position: before });
		});
	}

	// ============================================================================================ undo / redo
	/** Puts everything the callback records on the undo stack as ONE step (a card dropped in another column = a move and a value). */
	transaction<T>(fn: () => T): T {
		if (this.#group) return fn();
		this.#group = [];
		try {
			return fn();
		} finally {
			const group = this.#group;
			this.#group = null;
			if (group.length === 1) this.#push(group[0]!);
			else if (group.length > 1) this.#push({ kind: 'group', entries: group });
		}
	}

	#record(opts: Opts, entry: Undoable): Undoable | undefined {
		if (opts.record === false) return undefined;
		if (this.#group) this.#group.push(entry);
		else this.#push(entry);
		return entry;
	}
	#push(entry: Undoable) {
		this.undoStack = [...this.undoStack.slice(-(UNDO_LIMIT - 1)), entry];
		this.redoStack = [];
	}
	/** An entry whose change the server refused must not stay on the stack (undoing it would do nothing). */
	#forget(entry: Undoable | undefined) {
		if (!entry) return;
		const strip = (list: Undoable[]): Undoable[] =>
			list.filter((e) => e !== entry).map((e) => (e.kind === 'group' ? { ...e, entries: strip(e.entries) } : e));
		this.undoStack = strip(this.undoStack);
		this.redoStack = strip(this.redoStack);
		const g = this.#group;
		if (g) this.#group = strip(g);
	}

	undo(): boolean {
		const entry = this.undoStack[this.undoStack.length - 1];
		if (!entry || this.readOnly) return false;
		this.undoStack = this.undoStack.slice(0, -1);
		this.error = null;
		this.#apply(entry, 'undo');
		this.redoStack = [...this.redoStack.slice(-(UNDO_LIMIT - 1)), entry];
		return true;
	}
	redo(): boolean {
		const entry = this.redoStack[this.redoStack.length - 1];
		if (!entry || this.readOnly) return false;
		this.redoStack = this.redoStack.slice(0, -1);
		this.error = null;
		this.#apply(entry, 'redo');
		this.undoStack = [...this.undoStack.slice(-(UNDO_LIMIT - 1)), entry];
		return true;
	}
	clearHistory() {
		this.undoStack = [];
		this.redoStack = [];
	}

	#apply(e: Undoable, dir: 'undo' | 'redo') {
		const off: Opts = { record: false };
		switch (e.kind) {
			case 'cell':
				this.setCell(e.rowId, e.propId, dir === 'undo' ? e.before : e.after, off);
				break;
			case 'move':
				this.#setPosition(e.rowId, dir === 'undo' ? e.before : e.after);
				break;
			case 'create':
			case 'delete': {
				const bringBack = (e.kind === 'delete') === (dir === 'undo');
				if (bringBack) this.#restoreRows(e.rows);
				else this.#removeRows(e.rows.filter((r) => this.byId.has(this.#rid(r.id))).map((r) => this.#snapOf(r)), undefined);
				break;
			}
			case 'group':
				for (const inner of dir === 'undo' ? [...e.entries].reverse() : e.entries) this.#apply(inner, dir);
				break;
		}
	}
	/** The remembered row for `snap`, keeping its body (when known) but taking the latest cells; the SAME object so the body lands in the entry. */
	#snapOf(snap: RowSnap): RowSnap {
		const now = this.byId.get(this.#rid(snap.id));
		if (now) Object.assign(snap, now);
		return snap;
	}

	// ============================================================================================ schema
	/** The saved schema with every edit still waiting replayed on top. Edits that no longer make sense are skipped. */
	#build(): DatabaseSchema {
		let s = clone(this.#saved);
		for (const e of this.#edits) {
			const next = clone(s);
			try {
				e.run(next);
				repairSchema(next);
				if (validateSchema(next) === null) s = next;
			} catch {
				/* the edit refers to something that is gone */
			}
		}
		return s;
	}

	/**
	 * Applies `run` to the current schema; accepted only when the result is valid (then it shows at once and is saved in the
	 * background). Returns whether it was accepted; when not, `error` says why and nothing changed.
	 */
	#edit(run: (s: DatabaseSchema) => void, onSaved?: () => void): boolean {
		if (this.readOnly) return false;
		const next = clone(this.schema);
		try {
			run(next);
		} catch (e) {
			this.error = e instanceof Error ? e.message : 'That change could not be made.';
			return false;
		}
		repairSchema(next);
		const problem = validateSchema(next);
		if (problem) {
			this.error = problem;
			return false;
		}
		this.error = null;
		this.#version++;
		this.#edits.push({ run, onSaved });
		this.schema = next;
		this.pending++;
		this.#schemaQueue = this.#schemaQueue.then(() => this.#saveNext());
		return true;
	}

	/** Sends the oldest waiting edit, applied to the latest SAVED schema (never to a schema an earlier, failed edit left behind). */
	async #saveNext() {
		const edit = this.#edits[0];
		if (!edit) return;
		const next = clone(this.#saved);
		let problem: string | null = null;
		try {
			edit.run(next);
			repairSchema(next);
			problem = validateSchema(next);
		} catch {
			problem = 'That change no longer applies.';
		}
		try {
			if (problem) throw new Error(problem);
			const page = await dbApi.saveSchema(this.pageId, next);
			this.#saved = (page.schema as DatabaseSchema | null) ?? next;
			this.#finishEdit();
			edit.onSaved?.();
		} catch (e) {
			this.#finishEdit();
			this.#fail(e);
		}
	}
	#finishEdit() {
		this.#edits.shift();
		this.pending--;
		// Rebuild only when it could differ from what is on screen (a later edit waits, or the server changed something).
		const rebuilt = this.#build();
		if (JSON.stringify(rebuilt) !== JSON.stringify(this.schema)) this.schema = rebuilt;
	}

	// ---- views -----------------------------------------------------------------------------------------------------
	setActiveView(id: string) {
		if (!this.schema.views.some((v) => v.id === id)) return;
		this.activeViewId = id;
		try {
			localStorage.setItem(`flow:dbview:${this.pageId}`, id);
		} catch {
			/* storage blocked: the choice just is not remembered */
		}
	}
	/** Re-opens the view that was active last time (call once after hydration, not while rendering on the server). */
	restoreActiveView() {
		try {
			const id = localStorage.getItem(`flow:dbview:${this.pageId}`);
			if (id && this.schema.views.some((v) => v.id === id)) this.activeViewId = id;
		} catch {
			/* storage blocked */
		}
	}

	/** A new view with the given layout (and the properties that layout needs). Becomes the active view. Returns its id. */
	addView(type: ViewType, name?: string): string | undefined {
		const id = newId();
		const seeds = Array.from({ length: 8 }, newId);
		const ok = this.#edit((s) => {
			const fresh: View = { id, type: 'table', name: uniqueName(name?.trim() || VIEW_LABEL[type], s.views.map((v) => v.name)) };
			const r = applyLayout(s, fresh, type, idSequence(seeds));
			s.properties = r.schema.properties;
			s.views.push(r.view);
		});
		if (!ok) return undefined;
		this.setActiveView(id);
		return id;
	}
	renameView(id: string, name: string): boolean {
		const trimmed = name.trim();
		return this.#edit((s) => {
			const v = s.views.find((x) => x.id === id);
			if (v) v.name = trimmed;
		});
	}
	/** A deep copy of a view (new ids everywhere) right after the original. Becomes the active view. Returns its id. */
	duplicateView(id: string): string | undefined {
		const newViewId = newId();
		const seeds = Array.from({ length: 16 }, newId);
		const ok = this.#edit((s) => {
			const i = s.views.findIndex((v) => v.id === id);
			if (i < 0) return;
			const src = s.views[i]!;
			s.views.splice(i + 1, 0, copyView(src, newViewId, uniqueName(`${src.name} copy`, s.views.map((v) => v.name)), idSequence(seeds)));
		});
		if (!ok) return undefined;
		this.setActiveView(newViewId);
		return newViewId;
	}
	/** Deletes a view (never the last one). When it was the active view, a neighbour takes over. */
	deleteView(id: string): boolean {
		const views = this.schema.views;
		const i = views.findIndex((v) => v.id === id);
		if (i < 0) return false;
		if (views.length <= 1) {
			this.error = 'A project needs at least one view.';
			return false;
		}
		const neighbour = (views[i + 1] ?? views[i - 1])!.id;
		const wasActive = this.view.id === id;
		const ok = this.#edit((s) => void (s.views = s.views.filter((v) => v.id !== id)));
		if (ok && wasActive) this.setActiveView(neighbour);
		return ok;
	}
	/** Changes the layout of a view. Adds the property the new layout needs (board: a select, calendar: a date) when there is none. */
	changeLayout(id: string, type: ViewType): boolean {
		const seeds = Array.from({ length: 8 }, newId);
		return this.#edit((s) => {
			const i = s.views.findIndex((v) => v.id === id);
			if (i < 0) return;
			const r = applyLayout(s, s.views[i]!, type, idSequence(seeds));
			s.properties = r.schema.properties;
			s.views[i] = r.view;
		});
	}
	/** Changes settings of a view (default: the active one). A key set to undefined is removed. The id and the layout cannot change here. */
	updateView(patch: Partial<Omit<View, 'id' | 'type'>>, id: string = this.view.id): boolean {
		const copy = clone(patch);
		return this.#edit((s) => {
			const v = s.views.find((x) => x.id === id) as Record<string, unknown> | undefined;
			if (!v) return;
			for (const key of Object.keys(patch)) {
				if (key === 'id' || key === 'type') continue;
				const value = (copy as Record<string, unknown>)[key];
				if (value === undefined) delete v[key];
				else v[key] = clone(value);
			}
		});
	}

	// ---- properties --------------------------------------------------------------------------------------------------
	/** Adds a property at the end. Returns it (so the caller can open its options), or undefined when the edit was refused. */
	addProperty(input: NewProperty): Property | undefined {
		const prop: Property = { id: input.id ?? newId(), name: input.name.trim(), type: input.type };
		if (prop.type === 'select' || prop.type === 'multi_select') prop.options = clone(input.options ?? []);
		if (input.config) prop.config = clone(input.config);
		const ok = this.#edit((s) => void (s.properties.some((p) => p.id === prop.id) || s.properties.push(clone(prop))));
		return ok ? prop : undefined;
	}
	/** Renames a property, changes its type, options or settings. The title cannot change type. Changing the type re-reads the rows afterwards (the server may convert values). */
	updateProperty(id: string, patch: PropertyPatch): boolean {
		const retype = patch.type !== undefined && this.propertyById(id)?.type !== patch.type && this.propertyById(id)?.type !== 'title';
		const copy = clone(patch);
		return this.#edit((s) => patchProperty(s, id, clone(copy)), retype ? () => void this.refresh(true) : undefined);
	}
	/** Deletes a property and its values (the server erases them from every row). The title cannot be deleted. */
	removeProperty(id: string): boolean {
		if (this.propertyById(id)?.type === 'title') {
			this.error = 'The title property cannot be deleted.';
			return false;
		}
		return this.#edit(
			(s) => dropProperty(s, id),
			() => {
				if (this.rows.some((r) => id in r.props)) {
					this.rows = this.rows.map((r) => {
						if (!(id in r.props)) return r;
						const props = { ...r.props };
						delete props[id];
						return { ...r, props };
					});
				}
			}
		);
	}
	/** Moves a property in front of another in the order of a view (default: the active one); null = to the end. The title stays first. */
	moveProperty(id: string, beforeId: string | null, viewId: string = this.view.id): boolean {
		return this.#edit((s) => {
			const v = s.views.find((x) => x.id === viewId);
			if (v) v.order = movedOrder(s, v, id, beforeId);
		});
	}

	// ---- select options ----------------------------------------------------------------------------------------------
	addOption(propId: string, name?: string): SelectOption | undefined {
		const p = this.propertyById(propId);
		if (!p) return undefined;
		const option = { ...nextOption(p), ...(name ? { name: name.trim() } : {}) };
		const ok = this.#edit((s) => {
			const target = s.properties.find((x) => x.id === propId);
			if (target && !(target.options ?? []).some((o) => o.id === option.id)) (target.options ??= []).push({ ...option });
		});
		return ok ? option : undefined;
	}
	/** Renames / recolours an option. Returns false (and sets `error`) when the name is empty or already used: the caller should put the old name back. */
	updateOption(propId: string, optionId: string, patch: Partial<Pick<SelectOption, 'name' | 'color' | 'isComplete'>>): boolean {
		return this.#edit((s) => {
			const o = s.properties.find((x) => x.id === propId)?.options?.find((x) => x.id === optionId);
			if (!o) return;
			if (patch.name !== undefined) o.name = patch.name.trim();
			if (patch.color !== undefined) o.color = patch.color;
			if (patch.isComplete !== undefined) {
				if (patch.isComplete) o.isComplete = true;
				else delete o.isComplete;
			}
		});
	}
	/** Removes an option and clears it from the rows that had it (so no card or chip is left pointing at nothing). */
	removeOption(propId: string, optionId: string): boolean {
		const multi = this.propertyById(propId)?.type === 'multi_select';
		const ok = this.#edit((s) => dropOption(s, propId, optionId));
		if (ok) void this.#stripOption(propId, optionId, multi);
		return ok;
	}

	async #stripOption(propId: string, optionId: string, multi: boolean) {
		const hit = (r: RowSummary) => (multi ? Array.isArray(r.props[propId]) && (r.props[propId] as string[]).includes(optionId) : r.props[propId] === optionId);
		const affected = this.rows.filter(hit);
		if (affected.length === 0) return;
		const nextValue = (r: RowSummary): CellValue => (multi ? normalizeCell((r.props[propId] as string[]).filter((x) => x !== optionId)) : null);
		const updates: { id: string; props: Record<string, CellValue> }[] = affected.map((r) => ({ id: r.id, props: { [propId]: nextValue(r) } }));
		const byRow = new Map(updates.map((u) => [u.id, u.props[propId] ?? null] as const));
		this.#version++;
		this.rows = this.rows.map((r) => {
			if (!byRow.has(r.id)) return r;
			const props = { ...r.props };
			const v = byRow.get(r.id) ?? null;
			if (v === null) delete props[propId];
			else props[propId] = v;
			return { ...r, props };
		});
		try {
			await this.#enqueueMany(
				affected.map((r) => r.id),
				async () => {
					for (let i = 0; i < updates.length; i += LIMITS.bulk) await dbApi.bulkRows(this.pageId, { update: updates.slice(i, i + LIMITS.bulk) });
				}
			);
		} catch (e) {
			this.#fail(e);
			void this.refresh(true);
		}
	}

	// ============================================================================================ the open row (?row=<id>)
	/** Opens a row in the peek / detail view by putting `?row=<id>` in the address (other parameters stay; no history entry). */
	openRow(id: string) {
		const url = new URL(route.url.href);
		url.searchParams.set('row', id);
		void goto(url.pathname + url.search + url.hash, { replace: true, reset: false });
	}
	closeRow() {
		if (!route.url.searchParams.has('row')) return;
		const url = new URL(route.url.href);
		url.searchParams.delete('row');
		void goto(url.pathname + url.search + url.hash, { replace: true, reset: false });
	}

	// ============================================================================================ re-reading from the server
	/**
	 * Re-reads the schema and the rows (audit defect 8: another window changed them). Does nothing while a write is waiting,
	 * while the user is typing in a field, or when a change was made while the answer was on its way: those would be
	 * overwritten by older data. `force` skips the typing and spacing checks (not the pending one).
	 */
	async refresh(force = false): Promise<void> {
		if (this.#refreshing || this.#edits.length > 0 || this.pending > 0 || this.trashed) return;
		if (!force && (this.isEditing() || Date.now() - this.#lastRefresh < REFRESH_GAP_MS)) return;
		this.#refreshing = true;
		this.#lastRefresh = Date.now();
		const version = this.#version;
		try {
			const [page, list] = await Promise.all([dbApi.getPage(this.pageId), dbApi.listRows(this.pageId)]);
			if (version !== this.#version || this.pending > 0 || this.#edits.length > 0) return;
			if (page.schema && JSON.stringify(page.schema) !== JSON.stringify(this.#saved)) {
				this.#saved = clone(page.schema as DatabaseSchema);
				this.schema = clone(this.#saved);
			}
			const have = this.byId;
			const fresh = list.map((r) => {
				const n = toSummary(r);
				const old = have.get(n.id);
				return old && sameRow(old, n) ? old : n;
			});
			const unchanged = fresh.length === this.rows.length && fresh.every((r, i) => r === this.rows[i]);
			if (!unchanged) this.rows = fresh;
			this.remoteLocked = page.locked === true;
			if (page.trashed_at !== null) this.remoteTrashed = true;
		} catch (e) {
			// A refresh that fails is not worth a banner, except when it says the page is gone or locked.
			if (e instanceof ApiError && (e.status === 404 || e.status === 423)) this.#fail(e);
		} finally {
			this.#refreshing = false;
		}
	}
}
