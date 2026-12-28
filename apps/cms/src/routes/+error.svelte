<script lang="ts">
	import { AlertTriangle, Home, RotateCcw } from '@lucide/svelte';
	import { page } from '$app/state';
</script>

<svelte:head><title>{page.status} · Error</title></svelte:head>

<div class="flex min-h-[60vh] items-center justify-center px-6 py-16">
	<div class="w-full max-w-md rounded-2xl border border-border bg-surface p-8 text-center shadow-xs">
		<span class="mx-auto grid size-12 place-items-center rounded-2xl bg-red-500/10 text-red-600 dark:text-red-400">
			<AlertTriangle size={22} aria-hidden="true" />
		</span>
		<p class="mt-4 font-mono text-xs font-medium uppercase tracking-[0.12em] text-muted">
			Error {page.status}
		</p>
		<h1 class="mt-1 font-serif text-3xl font-normal tracking-tight text-text">
			Something went wrong
		</h1>
		<p class="mt-2 text-sm text-muted">
			{page.error?.message || 'An unexpected error occurred while loading this page.'}
		</p>
		<div class="mt-6 flex flex-wrap items-center justify-center gap-2">
			<a
				href="/"
				class="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white shadow-xs transition-opacity hover:opacity-90"
			>
				<Home size={14} aria-hidden="true" />
				Back to Home
			</a>
			<button
				type="button"
				onclick={() => location.reload()}
				class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-4 py-2 text-xs font-medium text-text transition-colors hover:bg-surface-alt"
			>
				<RotateCcw size={14} aria-hidden="true" />
				Reload
			</button>
		</div>
	</div>
</div>
