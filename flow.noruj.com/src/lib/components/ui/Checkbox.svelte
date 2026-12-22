<script lang="ts">
	import { Check, Minus } from '@lucide/svelte';
	import { Checkbox } from 'bits-ui';

	let {
		checked = $bindable(false),
		indeterminate = $bindable(false),
		disabled = false,
		name,
		value,
		id,
		class: className = '',
		onCheckedChange,
		...rest
	}: {
		checked?: boolean;
		indeterminate?: boolean;
		disabled?: boolean;
		name?: string;
		value?: string;
		id?: string;
		class?: string;
		onCheckedChange?: (checked: boolean) => void;
		[key: string]: unknown;
	} = $props();
</script>

<Checkbox.Root
	bind:checked
	bind:indeterminate
	{disabled}
	{name}
	{value}
	{id}
	{onCheckedChange}
	class={[
		'inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded border border-border bg-surface text-white transition-colors duration-150 outline-none',
		'data-[state=checked]:border-accent data-[state=checked]:bg-accent',
		'data-[state=indeterminate]:border-accent data-[state=indeterminate]:bg-accent',
		'hover:border-accent/70 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-bg',
		'disabled:cursor-not-allowed disabled:opacity-45',
		className
	]}
	{...rest}
>
	{#snippet children({ checked: isChecked, indeterminate: isIndeterminate })}
		{#if isIndeterminate}
			<Minus size={11} strokeWidth={3} aria-hidden="true" />
		{:else if isChecked}
			<Check size={11} strokeWidth={3} aria-hidden="true" />
		{/if}
	{/snippet}
</Checkbox.Root>
