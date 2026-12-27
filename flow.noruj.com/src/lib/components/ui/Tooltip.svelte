<script lang="ts">
	import BaseTooltip from '#ui/components/Tooltip.svelte';
	import type { Snippet } from 'svelte';

	let props: {
		text: string;
		side?: 'top' | 'bottom' | 'left' | 'right';
		children: Snippet;
	} = $props();
</script>

<BaseTooltip {...props} />
