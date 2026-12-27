<script lang="ts">
	import { HIGHLIGHT_COLORS, TEXT_COLORS } from './palette.js';

	let {
		kind,
		current,
		onpick,
		onclose
	}: { kind: 'color' | 'highlight'; current: string | null; onpick: (value: string | null) => void; onclose: () => void } = $props();

	const colors: readonly string[] = $derived(kind === 'color' ? TEXT_COLORS : HIGHLIGHT_COLORS);
	const label = $derived(kind === 'color' ? 'Text colour' : 'Highlight colour');
	let root: HTMLDivElement;

	$effect(() => {
		(root.querySelector<HTMLElement>('[aria-pressed="true"]') ?? root.querySelector<HTMLElement>('button'))?.focus();
	});
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
	bind:this={root}
	class="flex flex-wrap items-center gap-1.5 rounded-xl border border-neutral-200 bg-white p-2 text-sm text-neutral-900 shadow-lg dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
	role="group"
	aria-label={label}
	data-testid="palette-popover"
	data-kind={kind}
	tabindex="-1"
	onkeydown={(e) => {
		if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			onclose();
		}
	}}
>
	{#each colors as color (color)}
		<button
			type="button"
			class="flex h-8 w-8 items-center justify-center rounded-md border border-neutral-300 text-base font-semibold dark:border-neutral-600 {current === color ? 'ring-2 ring-blue-500' : ''}"
			aria-label={color}
			aria-pressed={current === color}
			data-testid="swatch-{color}"
			onclick={() => onpick(color)}
		>
			{#if kind === 'color'}
				<span data-text-color={color}>A</span>
			{:else}
				<mark data-highlight={color} class="rounded px-1">A</mark>
			{/if}
		</button>
	{/each}
	<button
		type="button"
		class="rounded-md border border-neutral-300 px-2 py-1.5 dark:border-neutral-600"
		data-testid="swatch-none"
		onclick={() => onpick(null)}
	>
		{kind === 'color' ? 'Default' : 'None'}
	</button>
</div>
