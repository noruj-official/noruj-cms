<script lang="ts">
	import { Select } from 'bits-ui';
	import { Check, ChevronDown } from '@lucide/svelte';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';

	export interface SelectOption {
		value: string;
		label: string;
	}

	let {
		id,
		value = $bindable(''),
		options,
		placeholder = 'Select…',
		ariaLabel,
		disabled = false,
		size = 'md',
		variant = 'default',
		onValueChange,
		class: className = '',
		testId
	}: {
		id?: string;
		value: string;
		options: readonly SelectOption[];
		placeholder?: string;
		ariaLabel?: string;
		disabled?: boolean;
		size?: 'sm' | 'md';
		variant?: 'default' | 'bare';
		onValueChange?: (value: string) => void;
		class?: string;
		testId?: string;
	} = $props();

	const selectedLabel = $derived(options.find((opt) => opt.value === value)?.label ?? placeholder);
</script>

<Select.Root
	type="single"
	bind:value
	{disabled}
	onValueChange={(next) => {
		if (onValueChange) onValueChange(next);
	}}
>
	<Select.Trigger
		{id}
		aria-label={ariaLabel}
		data-testid={testId}
		class={[
			'group inline-flex w-full cursor-pointer items-center justify-between gap-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50',
			variant === 'default' &&
				'rounded-lg border border-border bg-surface text-text hover:not-disabled:border-accent data-[state=open]:border-accent',
			size === 'sm' ? 'min-h-7 rounded-md px-2 py-1 text-xs' : 'min-h-9 rounded-lg px-3 py-1.5 text-sm',
			className
		]}
	>
		<span class="truncate">{selectedLabel}</span>
		<ChevronDown
			size={size === 'sm' ? 12 : 14}
			class={[
				'shrink-0 transition-transform duration-150 group-data-[state=open]:rotate-180',
				variant === 'default' ? 'text-muted' : 'opacity-65'
			]}
			aria-hidden="true"
		/>
	</Select.Trigger>
	<Select.Portal>
		<Select.Content sideOffset={6} forceMount>
			{#snippet child({ wrapperProps, props, open })}
				{#if open}
					<div {...wrapperProps}>
						<div
							{...props}
							transition:fly={{ y: -6, duration: 150, easing: cubicOut }}
							class="z-90 max-h-64 min-w-[max(8rem,var(--bits-select-anchor-width))] overflow-hidden rounded-xl border border-border bg-surface shadow-xl"
						>
							<Select.Viewport class="max-h-60 overflow-y-auto p-1">
								{#each options as opt (opt.value)}
									<Select.Item
										value={opt.value}
										label={opt.label}
										class={[
											'flex cursor-pointer select-none items-center justify-between gap-2 rounded-lg text-text outline-none transition-colors data-[highlighted]:bg-surface-alt data-[selected]:bg-accent-soft data-[selected]:font-semibold data-[selected]:text-accent',
											size === 'sm' ? 'px-2 py-1 text-xs' : 'px-2.5 py-1.5 text-sm'
										]}
									>
										{#snippet children({ selected })}
											<span class="truncate">{opt.label}</span>
											{#if selected}
												<Check size={size === 'sm' ? 12 : 14} class="shrink-0" aria-hidden="true" />
											{/if}
										{/snippet}
									</Select.Item>
								{/each}
							</Select.Viewport>
						</div>
					</div>
				{/if}
			{/snippet}
		</Select.Content>
	</Select.Portal>
</Select.Root>
