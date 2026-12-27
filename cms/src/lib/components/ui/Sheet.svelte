<script lang="ts">
	import BaseSheet from '#ui/components/Sheet.svelte';
	import type { Snippet } from 'svelte';

	let {
		open = $bindable(false),
		...rest
	}: {
		open: boolean;
		side?: 'left' | 'right';
		widthClass?: string;
		ariaLabel?: string;
		children: Snippet;
	} = $props();
</script>

<BaseSheet bind:open {...rest} />
