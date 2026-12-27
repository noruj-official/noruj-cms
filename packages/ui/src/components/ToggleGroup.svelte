<script lang="ts">
	import { ToggleGroup } from 'bits-ui';

	export interface ToggleOption {
		value: string;
		label: string;
	}

	let {
		value = $bindable(''),
		options,
		ariaLabel,
		disabled = false,
		onValueChange,
		class: className = '',
		testId
	}: {
		value: string;
		options: readonly ToggleOption[];
		ariaLabel?: string;
		disabled?: boolean;
		onValueChange?: (value: string) => void;
		class?: string;
		testId?: string;
	} = $props();
</script>

<ToggleGroup.Root
	type="single"
	{value}
	{disabled}
	aria-label={ariaLabel}
	data-testid={testId}
	onValueChange={(next) => {
		if (!next) return;
		value = next;
		onValueChange?.(next);
	}}
	class={[
		'inline-flex items-center rounded-lg border border-border bg-surface-alt p-0.5',
		disabled ? 'opacity-50' : '',
		className
	]}
>
	{#each options as opt (opt.value)}
		<ToggleGroup.Item
			value={opt.value}
			class="cursor-pointer rounded-md px-2 py-0.5 text-xs font-medium text-muted transition-colors hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed data-[state=on]:bg-surface data-[state=on]:text-text data-[state=on]:shadow-xs"
		>
			{opt.label}
		</ToggleGroup.Item>
	{/each}
</ToggleGroup.Root>
