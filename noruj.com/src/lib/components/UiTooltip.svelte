<script lang="ts">
	import BaseTooltip from "#ui/components/Tooltip.svelte";
	import type { Snippet } from "svelte";

	interface Props {
		text: string;
		side?: "top" | "bottom" | "left" | "right";
		children: Snippet;
	}

	let props: Props = $props();
</script>

<BaseTooltip {...props} />
