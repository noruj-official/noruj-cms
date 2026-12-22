<script lang="ts">
	// "/Database (linked)": a small search box and the list of the user's databases under the caret. Same list look as the
	// "@" page picker (SuggestionList). Focus moves into the search box; Esc closes it and hands focus back to the editor,
	// Tab or a click elsewhere just closes it (no focus trap).
	import { workspace } from '#lib/workspace.svelte.js';
	import { UNTITLED, suggestPages } from './page-suggest.js';
	import SuggestionList from './SuggestionList.svelte';
	import type { ListItem } from './suggestion-list.svelte.js';

	let {
		x,
		y,
		onpick,
		onclose
	}: {
		x: number;
		y: number;
		onpick: (id: string) => void;
		/** `refocus` is false when focus already went somewhere else (a click or Tab elsewhere). */
		onclose: (refocus: boolean) => void;
	} = $props();

	const listId = 'db-picker-list';
	let query = $state('');
	let selected = $state(0);

	// Databases only (the sidebar list holds every live page of the user); the newest five without a query, else title matches.
	const databases = $derived(workspace.pages.filter((p) => p.kind === 'database'));
	const items = $derived<ListItem[]>(
		suggestPages(databases, query, null).map((p) => {
			const parent = p.parent_id ? workspace.byId(p.parent_id) : undefined;
			return { id: p.id, title: p.title || UNTITLED, hint: parent ? `in ${parent.title || UNTITLED}` : undefined, lead: { type: 'page', icon: p.icon, kind: p.kind } };
		})
	);
	const focusNow = (node: HTMLInputElement) => node.focus();

	function pick(i: number) {
		const item = items[i];
		if (item) onpick(item.id);
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.isComposing) return;
		if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			onclose(true);
		} else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			if (items.length) selected = (selected + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
		} else if (e.key === 'Enter') {
			e.preventDefault();
			pick(selected);
		}
	}

	const emptyText = (q: string) =>
		!workspace.loaded ? 'Loading your databases…' : q.trim() ? `No database matches "${q.trim()}"` : 'You have no databases yet. Use "Database (new)" to make one.';
</script>

<!-- A click outside, or Tab away, closes the picker; focus then stays where the reader put it. -->
<div
	role="presentation"
	class="fixed z-[60] w-72 max-w-[calc(100vw-1rem)] space-y-1 text-sm"
	style:left="{x}px"
	style:top="{y}px"
	data-testid="db-picker"
	onfocusout={(e) => {
		if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onclose(false);
	}}
>
	<input
		bind:value={query}
		oninput={() => (selected = 0)}
		{@attach focusNow}
		type="text"
		role="combobox"
		aria-expanded="true"
		aria-controls={listId}
		aria-activedescendant={items.length ? `${listId}-${selected}` : undefined}
		aria-label="Search your databases"
		placeholder="Search databases…"
		maxlength="80"
		autocomplete="off"
		class="w-full rounded-lg border border-neutral-300 bg-white shadow-xl px-2 py-1.5 text-sm text-neutral-900 placeholder:text-neutral-600 focus:border-blue-600 focus:ring-1 focus:ring-blue-600 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder:text-neutral-400"
		{onkeydown}
		data-testid="db-picker-input"
	/>
	<SuggestionList {items} {selected} {listId} {query} label="Pick a database" testid="db-picker" {emptyText} onpick={pick} onhover={(i) => (selected = i)} />
</div>
