<script lang="ts">
	// The entry the page view renders for a database page. Everything lives in ./database/: this file only builds the store
	// for the page (PageView remounts per page, so the initial values are captured on purpose) and renders the shell.
	import { untrack } from 'svelte';
	import type { Page, Row } from '#lib/schemas.js';
	import Shell from './database/Shell.svelte';
	import { DatabaseStore } from './database/store.svelte.js';

	// `embedded` is passed on to the shell (compact layout inside a document). The embed in a document (database/embed/) builds its own store.
	let { page, rows, readonly = false, embedded = false }: { page: Page; rows: Row[]; readonly?: boolean; embedded?: boolean } = $props();

	const store = untrack(() => new DatabaseStore({ page, rows, readonly: () => readonly }));
</script>

<Shell {store} {embedded} />
