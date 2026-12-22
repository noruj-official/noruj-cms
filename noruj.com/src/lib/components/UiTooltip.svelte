<script lang="ts">
	import { Tooltip } from "bits-ui";
	import type { Snippet } from "svelte";
	import { fade } from "svelte/transition";

	interface Props {
		text: string;
		side?: "top" | "bottom" | "left" | "right";
		children: Snippet;
	}

	let { text, side = "top", children }: Props = $props();
</script>

<Tooltip.Root>
	<Tooltip.Trigger>
		{#snippet child({ props })}
			<span {...props} class="inline-flex">
				{@render children()}
			</span>
		{/snippet}
	</Tooltip.Trigger>
	<Tooltip.Portal>
		<Tooltip.Content {side} sideOffset={6} forceMount>
			{#snippet child({ wrapperProps, props, open })}
				{#if open}
					<div {...wrapperProps}>
						<div
							{...props}
							transition:fade={{ duration: 130 }}
							class="z-95 rounded-lg bg-text px-2.5 py-1.5 text-[0.78rem] font-medium text-bg shadow-[0_8px_20px_rgba(0,0,0,0.2)]"
						>
							{text}
						</div>
					</div>
				{/if}
			{/snippet}
		</Tooltip.Content>
	</Tooltip.Portal>
</Tooltip.Root>
