<script lang="ts">
	import { Combobox } from 'bits-ui';
	import { Check, ChevronDown, Search } from '@lucide/svelte';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';

	export interface ComboboxOption {
		value: string;
		label: string;
		hint?: string;
	}

	let {
		value = $bindable(''),
		options,
		placeholder = 'Search…',
		emptyText = 'No matches',
		ariaLabel,
		disabled = false,
		size = 'sm',
		onValueChange,
		class: className = '',
		testId
	}: {
		value: string;
		options: readonly ComboboxOption[];
		placeholder?: string;
		emptyText?: string;
		ariaLabel?: string;
		disabled?: boolean;
		size?: 'sm' | 'md';
		onValueChange?: (value: string) => void;
		class?: string;
		testId?: string;
	} = $props();

	let search = $state('');
	let open = $state(false);

	const selectedLabel = $derived(options.find((opt) => opt.value === value)?.label ?? '');
	const filtered = $derived.by(() => {
		const q = search.trim().toLowerCase();
		if (!q) return options;
		return options.filter(
			(opt) => opt.label.toLowerCase().includes(q) || (opt.hint?.toLowerCase().includes(q) ?? false)
		);
	});
</script>

<Combobox.Root
	type="single"
	{value}
	bind:open
	inputValue={open ? search : selectedLabel}
	items={filtered.map((o) => ({ value: o.value, label: o.label }))}
	{disabled}
	onOpenChange={(next) => {
		if (!next) search = '';
	}}
	onValueChange={(next) => {
		value = next;
		search = '';
		onValueChange?.(next);
	}}
>
	<div class={['relative inline-flex w-full items-center', className]}>
		<Search
			size={size === 'sm' ? 11 : 13}
			class="pointer-events-none absolute left-2 text-muted"
			aria-hidden="true"
		/>
		<Combobox.Input
			aria-label={ariaLabel}
			data-testid={testId}
			placeholder={selectedLabel || placeholder}
			oninput={(e) => (search = e.currentTarget.value)}
			class={[
				'w-full rounded-lg border border-border bg-surface pr-7 text-text placeholder:text-muted transition-colors hover:not-disabled:border-accent focus:border-accent focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
				size === 'sm' ? 'h-7 rounded-md pl-6 text-xs' : 'h-9 pl-7 text-sm'
			]}
		/>
		<Combobox.Trigger
			aria-label="Toggle options"
			class="absolute right-1.5 inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-muted hover:text-text disabled:cursor-not-allowed"
		>
			<ChevronDown size={size === 'sm' ? 12 : 14} aria-hidden="true" />
		</Combobox.Trigger>
	</div>

	<Combobox.Portal>
		<Combobox.Content sideOffset={6} forceMount>
			{#snippet child({ wrapperProps, props, open: isOpen })}
				{#if isOpen}
					<div {...wrapperProps}>
						<div
							{...props}
							transition:fly={{ y: -6, duration: 150, easing: cubicOut }}
							class="z-90 max-h-64 min-w-[max(10rem,var(--bits-combobox-anchor-width))] overflow-hidden rounded-xl border border-border bg-surface shadow-xl"
						>
							<Combobox.Viewport class="max-h-60 overflow-y-auto p-1">
								{#each filtered as opt (opt.value)}
									<Combobox.Item
										value={opt.value}
										label={opt.label}
										class={[
											'flex cursor-pointer select-none items-center justify-between gap-2 rounded-lg text-text outline-none transition-colors data-[highlighted]:bg-surface-alt data-[selected]:bg-accent-soft data-[selected]:font-semibold data-[selected]:text-accent',
											size === 'sm' ? 'px-2 py-1 text-xs' : 'px-2.5 py-1.5 text-sm'
										]}
									>
										{#snippet children({ selected })}
											<span class="min-w-0 truncate">
												{opt.label}
												{#if opt.hint}
													<span class="ml-1.5 text-[11px] font-normal text-muted">{opt.hint}</span>
												{/if}
											</span>
											{#if selected}
												<Check size={size === 'sm' ? 12 : 14} class="shrink-0" aria-hidden="true" />
											{/if}
										{/snippet}
									</Combobox.Item>
								{:else}
									<div class="px-2.5 py-2 text-center text-xs text-muted">{emptyText}</div>
								{/each}
							</Combobox.Viewport>
						</div>
					</div>
				{/if}
			{/snippet}
		</Combobox.Content>
	</Combobox.Portal>
</Combobox.Root>
