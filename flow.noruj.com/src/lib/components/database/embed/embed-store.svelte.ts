// The store of a database that sits inside a document. It is the ordinary DatabaseStore with three differences, so that
// several embeds (and the page that holds them) can coexist without fighting over the address bar or the browser's storage:
//   - the open row (the peek) is kept here, not in `?row=` of the address: that parameter belongs to the page being viewed;
//   - the active view starts on the view the document names (`attrs.view`), and a change of tab is reported to the document
//     (instead of being written to localStorage, where the full-page view of the same database keeps its own choice);
//   - nothing else changes: rows, schema, undo, refresh and read-only behave exactly as on the database's own page.

import { DatabaseStore } from '../store.svelte.js';

type StoreInit = ConstructorParameters<typeof DatabaseStore>[0];

export class EmbeddedStore extends DatabaseStore {
	#open = $state<string | null>(null);
	#initialView: string | null;
	#onViewChange: ((viewId: string) => void) | undefined;

	override openRowId = $derived(this.#open);

	constructor(init: StoreInit & { view?: string | null; onviewchange?: (viewId: string) => void }) {
		super(init);
		this.#initialView = init.view ?? null;
		this.#onViewChange = init.onviewchange;
		if (this.#initialView && this.schema.views.some((v) => v.id === this.#initialView)) this.activeViewId = this.#initialView;
	}

	override openRow(id: string) {
		this.#open = id;
	}
	override closeRow() {
		this.#open = null;
	}

	override setActiveView(id: string) {
		if (!this.schema.views.some((v) => v.id === id)) return;
		this.activeViewId = id;
		this.#onViewChange?.(id);
	}

	/** The shell calls this once after hydration: the document's view wins, else the one remembered for the database. */
	override restoreActiveView() {
		if (this.#initialView && this.schema.views.some((v) => v.id === this.#initialView)) {
			this.activeViewId = this.#initialView;
			return;
		}
		super.restoreActiveView();
	}
}
