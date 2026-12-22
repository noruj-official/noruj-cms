<script lang="ts">
	import { onMount, untrack } from 'svelte';

	let { value, oncommit, oncancel }: { value: string; oncommit: (title: string) => void; oncancel: () => void } = $props();

	let draft = $state(untrack(() => value));
	let el: HTMLInputElement;
	let done = false; // Enter/Escape and the blur that follows them must not both act

	onMount(() => {
		el.focus();
		el.select();
	});

	function finish(commit: boolean) {
		if (done) return;
		done = true;
		if (commit) oncommit(draft);
		else oncancel();
	}
</script>

<input
	bind:this={el}
	bind:value={draft}
	type="text"
	maxlength="300"
	autocomplete="off"
	spellcheck="false"
	aria-label="Page title"
	class="min-w-0 flex-1 rounded border border-neutral-300 px-1 py-0 text-sm focus:ring-1 focus:ring-blue-500 dark:border-neutral-600"
	data-testid="rename-input"
	onkeydown={(e) => {
		if (e.key === 'Enter') {
			e.preventDefault();
			finish(true);
		} else if (e.key === 'Escape') {
			e.preventDefault();
			finish(false);
		}
	}}
	onblur={() => finish(true)}
/>
