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
		disabled = false
	}: {
		id?: string;
		value: string;
		options: readonly SelectOption[];
		placeholder?: string;
		ariaLabel?: string;
		disabled?: boolean;
	} = $props();

	const selectedLabel = $derived(options.find((opt) => opt.value === value)?.label ?? placeholder);
</script>

<Select.Root type="single" bind:value {disabled}>
	<Select.Trigger
		{id}
		aria-label={ariaLabel}
		class="group inline-flex min-h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-1.5 text-left text-sm text-text transition-colors hover:not-disabled:border-accent focus-visible:outline-2 focus-visible:outline-accent data-[state=open]:border-accent"
	>
		<span class="truncate">{selectedLabel}</span>
		<ChevronDown
			size={14}
			class="shrink-0 text-muted transition-transform duration-150 group-data-[state=open]:rotate-180"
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
							class="z-90 max-h-64 min-w-[var(--bits-select-anchor-width)] overflow-hidden rounded-xl border border-border bg-surface shadow-xl"
						>
							<Select.Viewport class="max-h-60 overflow-y-auto p-1">
								{#each options as opt (opt.value)}
									<Select.Item
										value={opt.value}
										label={opt.label}
										class="flex cursor-pointer select-none items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-sm text-text outline-none transition-colors data-[highlighted]:bg-surface-alt data-[selected]:bg-accent-soft data-[selected]:font-semibold data-[selected]:text-accent"
									>
										{#snippet children({ selected })}
											<span class="truncate">{opt.label}</span>
											{#if selected}
												<Check size={14} class="shrink-0" aria-hidden="true" />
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
