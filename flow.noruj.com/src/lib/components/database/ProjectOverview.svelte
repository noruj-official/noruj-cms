<script lang="ts">
	import { CheckCircle2, CircleDashed, Hash, Layers } from '@lucide/svelte';
	import type { DatabaseStore } from './store.svelte.js';

	let {
		store,
		onopenproject
	}: {
		store: DatabaseStore;
		onopenproject: () => void;
	} = $props();

	const total = $derived(store.rows.length);

	const statusProp = $derived(
		store.properties.find((p) => p.type === 'select' && (p.id === 'status' || p.name.toLowerCase() === 'status'))
	);

	const doneOptionIds = $derived(
		new Set(
			(statusProp?.options ?? [])
				.filter((o) => /^(done|complete|completed|shipped|closed)$/i.test(o.name.trim()) || o.id === 'done')
				.map((o) => o.id)
		)
	);

	const doneCount = $derived.by(() => {
		if (!statusProp || doneOptionIds.size === 0) return 0;
		return store.rows.filter((r) => {
			const val = r.props[statusProp.id];
			return typeof val === 'string' && doneOptionIds.has(val);
		}).length;
	});

	const progressPct = $derived(total > 0 ? Math.round((doneCount / total) * 100) : 0);
	const activeSprint = $derived(store.sprints.find((s) => s.status === 'active') ?? null);
</script>

<div
	class="mb-2.5 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border bg-surface px-3 py-2 text-xs text-muted"
	data-testid="project-overview"
>
	<div class="flex flex-wrap items-center gap-3">
		<span class="inline-flex items-center gap-1.5 text-text">
			{#if total > 0 && doneCount === total}
				<CheckCircle2 size={14} class="text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
			{:else}
				<CircleDashed size={14} class="text-muted" aria-hidden="true" />
			{/if}
			<span class="font-medium">{total}</span>
			<span class="text-muted">{total === 1 ? 'item' : 'items'}</span>
		</span>

		{#if statusProp && total > 0}
			<div class="flex items-center gap-2">
				<div
					class="h-1.5 w-20 overflow-hidden rounded-full bg-surface-alt"
					role="progressbar"
					aria-valuenow={progressPct}
					aria-valuemin={0}
					aria-valuemax={100}
					aria-label="Project completion"
				>
					<div
						class="h-full rounded-full bg-accent transition-[width] duration-300 ease-out"
						style="width: {progressPct}%"
					></div>
				</div>
				<span class="tabular-nums text-[11px] font-medium text-text">{progressPct}%</span>
			</div>
		{/if}

		{#if store.projectKey}
			<span class="inline-flex items-center gap-1 rounded-md border border-border bg-surface-alt px-1.5 py-0.5 font-mono text-[11px] font-medium text-text">
				<Hash size={11} class="text-muted" aria-hidden="true" />
				{store.projectKey}
			</span>
		{/if}

		{#if activeSprint}
			<button
				type="button"
				onclick={onopenproject}
				class="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-accent/25 bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent transition-opacity hover:opacity-85"
			>
				<Layers size={11} aria-hidden="true" />
				<span>{activeSprint.name}</span>
			</button>
		{/if}
	</div>

	<span class="hidden text-[11px] text-muted sm:inline">
		Every item is a page — click to edit or publish
	</span>
</div>
