<script lang="ts">
	import { GripVertical, Layers, Plus, Search, Sparkles, X } from '@lucide/svelte';
	import {
		BLOCK_CATALOG,
		BLOCK_CATEGORIES,
		BLOCK_PRESETS,
		type BlockCategory,
		type BlockPreset,
		type BlockType,
		type BuilderDragPayload
	} from '#ui/blocks.js';

	interface Props {
		disabled?: boolean;
		insertAtIndex?: number | null;
		onAddBlock: (type: BlockType) => void;
		onAddPreset: (preset: BlockPreset) => void;
		onCancelInsertAt?: () => void;
		onDragStartPayload?: (payload: BuilderDragPayload) => void;
		onDragEndPayload?: () => void;
	}

	let {
		disabled = false,
		insertAtIndex = null,
		onAddBlock,
		onAddPreset,
		onCancelInsertAt,
		onDragStartPayload,
		onDragEndPayload
	}: Props = $props();

	let view = $state<'blocks' | 'presets'>('blocks');
	let searchQuery = $state('');
	let activeCategory = $state<BlockCategory | 'All'>('All');

	const filteredCatalog = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		return BLOCK_CATALOG.filter((b) => {
			if (activeCategory !== 'All' && b.category !== activeCategory) return false;
			if (!q) return true;
			return (
				b.label.toLowerCase().includes(q) ||
				b.description.toLowerCase().includes(q) ||
				b.category.toLowerCase().includes(q)
			);
		});
	});

	const filteredPresets = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		if (!q) return BLOCK_PRESETS;
		return BLOCK_PRESETS.filter(
			(p) =>
				p.label.toLowerCase().includes(q) ||
				p.description.toLowerCase().includes(q) ||
				p.badge.toLowerCase().includes(q)
		);
	});
</script>

<div class="flex min-h-0 flex-1 flex-col">
	{#if insertAtIndex !== null}
		<div class="flex shrink-0 items-center justify-between gap-2 border-b border-accent/25 bg-accent-soft/60 px-3 py-2 text-[11px] text-accent">
			<span class="font-medium">Inserting at position #{insertAtIndex + 1}</span>
			{#if onCancelInsertAt}
				<button
					type="button"
					onclick={onCancelInsertAt}
					aria-label="Cancel insert position"
					class="cursor-pointer rounded p-0.5 hover:bg-accent/15"
				>
					<X size={12} aria-hidden="true" />
				</button>
			{/if}
		</div>
	{/if}

	<div class="shrink-0 space-y-2.5 border-b border-border p-3">
		<div class="grid grid-cols-2 rounded-lg border border-border bg-surface-alt/60 p-0.5">
			<button
				type="button"
				onclick={() => (view = 'blocks')}
				class={[
					'inline-flex cursor-pointer items-center justify-center gap-1 rounded-md py-1 text-[11px] font-medium transition-colors',
					view === 'blocks' ? 'bg-surface text-text shadow-xs' : 'text-muted hover:text-text'
				]}
			>
				<Layers size={12} aria-hidden="true" />
				<span>Blocks</span>
			</button>
			<button
				type="button"
				onclick={() => (view = 'presets')}
				class={[
					'inline-flex cursor-pointer items-center justify-center gap-1 rounded-md py-1 text-[11px] font-medium transition-colors',
					view === 'presets' ? 'bg-surface text-text shadow-xs' : 'text-muted hover:text-text'
				]}
			>
				<Sparkles size={12} aria-hidden="true" />
				<span>Presets</span>
			</button>
		</div>

		<div class="relative">
			<Search size={13} class="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted" aria-hidden="true" />
			<input
				type="search"
				bind:value={searchQuery}
				placeholder={view === 'blocks' ? `Search ${BLOCK_CATALOG.length} blocks…` : 'Search section presets…'}
				class="w-full rounded-lg border border-border bg-surface py-1.5 pr-3 pl-8 text-xs text-text placeholder:text-muted/60 focus:border-accent focus:outline-none"
			/>
		</div>

		{#if view === 'blocks'}
			<div class="flex flex-wrap gap-1">
				{#each ['All', ...BLOCK_CATEGORIES] as cat (cat)}
					{const active = $derived(activeCategory === cat)}
					<button
						type="button"
						onclick={() => (activeCategory = cat as BlockCategory | 'All')}
						class={[
							'cursor-pointer rounded-full px-2 py-0.5 text-[10.5px] font-medium transition-colors',
							active
								? 'bg-accent text-white'
								: 'bg-surface-alt text-muted hover:text-text'
						]}
					>
						{cat}
					</button>
				{/each}
			</div>
		{/if}
	</div>

	<div class="flex-1 space-y-4 overflow-y-auto p-3">
		{#if view === 'blocks'}
			{#each BLOCK_CATEGORIES as category (category)}
				{const entries = $derived(filteredCatalog.filter((b) => b.category === category))}
				{#if entries.length > 0}
					<div class="space-y-1.5">
						<span class="block px-1 font-mono text-[10px] font-semibold tracking-wider text-muted uppercase">
							{category}
						</span>
						<div class="space-y-1">
							{#each entries as entry (entry.type)}
								<div
									role="button"
									tabindex={disabled ? -1 : 0}
									aria-disabled={disabled}
									draggable={!disabled}
									ondragstart={(e) => {
										if (disabled) {
											e.preventDefault();
											return;
										}
										onDragStartPayload?.({ kind: 'block', type: entry.type });
										if (e.dataTransfer) {
											e.dataTransfer.effectAllowed = 'copy';
											e.dataTransfer.setData('application/x-noruj-block', entry.type);
											e.dataTransfer.setData('text/plain', `block:${entry.type}`);
										}
									}}
									ondragend={() => onDragEndPayload?.()}
									onclick={() => {
										if (!disabled) onAddBlock(entry.type);
									}}
									onkeydown={(e) => {
										if (disabled) return;
										if (e.key === 'Enter' || e.key === ' ') {
											e.preventDefault();
											onAddBlock(entry.type);
										}
									}}
									data-testid="add-block-{entry.type}"
									class={[
										'group flex w-full select-none items-start justify-between gap-2 rounded-xl border border-border bg-surface p-2.5 text-left transition-all',
										disabled
											? 'cursor-not-allowed opacity-45'
											: 'cursor-grab hover:border-accent hover:bg-accent-soft/30 active:cursor-grabbing'
									]}
								>
									<GripVertical size={13} class="pointer-events-none mt-0.5 shrink-0 text-muted/40 transition-colors group-hover:text-accent" aria-hidden="true" />
									<span class="pointer-events-none min-w-0 flex-1">
										<span class="flex items-center gap-1.5 text-xs font-semibold text-text">
											<span>{entry.label}</span>
											{#if entry.type === 'header' || entry.type === 'footer'}
												<span class="rounded bg-accent-soft px-1.5 py-0.5 font-mono text-[9px] font-medium text-accent">
													Global
												</span>
											{/if}
										</span>
										<span class="mt-0.5 block text-[11px] leading-snug text-muted">{entry.description}</span>
									</span>
									<Plus size={13} class="pointer-events-none mt-0.5 shrink-0 text-muted/40 transition-colors group-hover:text-accent" aria-hidden="true" />
								</div>
							{/each}
						</div>
					</div>
				{/if}
			{/each}
			{#if filteredCatalog.length === 0}
				<p class="py-8 text-center text-xs text-muted">No blocks match “{searchQuery}”.</p>
			{/if}
		{:else}
			<div class="space-y-2">
				<p class="px-1 text-[10.5px] text-muted">Drag any preset onto the canvas or click to insert.</p>
				{#each filteredPresets as preset (preset.id)}
					<div
						role="button"
						tabindex={disabled ? -1 : 0}
						aria-disabled={disabled}
						draggable={!disabled}
						ondragstart={(e) => {
							if (disabled) {
								e.preventDefault();
								return;
							}
							onDragStartPayload?.({ kind: 'preset', presetId: preset.id });
							if (e.dataTransfer) {
								e.dataTransfer.effectAllowed = 'copy';
								e.dataTransfer.setData('application/x-noruj-preset', preset.id);
								e.dataTransfer.setData('text/plain', `preset:${preset.id}`);
							}
						}}
						ondragend={() => onDragEndPayload?.()}
						onclick={() => {
							if (!disabled) onAddPreset(preset);
						}}
						onkeydown={(e) => {
							if (disabled) return;
							if (e.key === 'Enter' || e.key === ' ') {
								e.preventDefault();
								onAddPreset(preset);
							}
						}}
						data-testid="add-preset-{preset.id}"
						class={[
							'group flex w-full select-none flex-col rounded-xl border border-border bg-surface p-3 text-left transition-all',
							disabled
								? 'cursor-not-allowed opacity-45'
								: 'cursor-grab hover:border-accent hover:bg-accent-soft/30 active:cursor-grabbing'
						]}
					>
						<div class="pointer-events-none flex w-full items-center justify-between gap-2">
							<span class="flex items-center gap-1.5 text-xs font-semibold text-text">
								<GripVertical size={12} class="text-muted/40 group-hover:text-accent" aria-hidden="true" />
								{preset.label}
							</span>
							<span class="rounded-full bg-surface-alt px-2 py-0.5 font-mono text-[9.5px] font-medium text-muted">
								{preset.badge}
							</span>
						</div>
						<span class="pointer-events-none mt-1 pl-4 text-[11px] leading-snug text-muted">{preset.description}</span>
					</div>
				{/each}
				{#if filteredPresets.length === 0}
					<p class="py-8 text-center text-xs text-muted">No presets match “{searchQuery}”.</p>
				{/if}
			</div>
		{/if}
	</div>
</div>
