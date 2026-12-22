<script lang="ts">
	import { Select } from "bits-ui";
	import Check from "@lucide/svelte/icons/check";
	import ChevronDown from "@lucide/svelte/icons/chevron-down";
	import { cubicOut } from "svelte/easing";
	import { fly } from "svelte/transition";

	export interface SelectOption {
		value: string;
		label: string;
	}

	interface Props {
		id?: string;
		value: string;
		options: readonly SelectOption[];
		placeholder?: string;
		ariaLabel?: string;
		disabled?: boolean;
	}

	let {
		id,
		value = $bindable(),
		options,
		placeholder = "Select…",
		ariaLabel,
		disabled = false,
	}: Props = $props();

	const selectedLabel = $derived(
		options.find((opt) => opt.value === value)?.label ?? placeholder,
	);
</script>

<Select.Root type="single" bind:value {disabled}>
	<Select.Trigger
		{id}
		aria-label={ariaLabel}
		class="group inline-flex min-h-[42px] w-full cursor-pointer items-center justify-between gap-2.5 rounded-[9px] border border-border bg-surface px-3.5 py-2 text-left text-[0.93rem] text-text transition-[border-color,box-shadow] duration-150 hover:not-disabled:border-accent data-[state=open]:border-accent data-[state=open]:shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_14%,transparent)]"
	>
		<span class="truncate">{selectedLabel}</span>
		<ChevronDown
			size={15}
			class="shrink-0 text-muted transition-transform duration-180 group-data-[state=open]:rotate-180"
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
							transition:fly={{ y: -6, duration: 160, easing: cubicOut }}
							class="z-90 max-h-[280px] min-w-[var(--bits-select-anchor-width)] overflow-hidden rounded-2xl border border-border bg-[color-mix(in_srgb,var(--surface)_94%,transparent)] shadow-lg backdrop-blur-xl"
						>
							<Select.Viewport class="max-h-[268px] overflow-y-auto p-1.5">
								{#each options as opt (opt.value)}
									<Select.Item
										value={opt.value}
										label={opt.label}
										class="flex cursor-pointer select-none items-center justify-between gap-3 rounded-lg px-3 py-2 text-[0.9rem] text-text outline-none transition-colors duration-120 data-[highlighted]:bg-surface-alt data-[selected]:bg-accent-soft data-[selected]:font-semibold data-[selected]:text-accent"
									>
										{#snippet children({ selected })}
											<span>{opt.label}</span>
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
