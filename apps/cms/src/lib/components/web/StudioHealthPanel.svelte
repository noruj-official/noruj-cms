<script lang="ts">
	import { Activity, RefreshCw } from '@lucide/svelte';
	import { api } from '#lib/api.js';

	type HealthData = {
		checkedAt: number;
		configSource: string;
		pages: { total: number; published: number; drafts: number; lastPublishedAt: number | null };
		lab: { total: number; published: number; drafts: number; stagedDrafts: number; lastPublishedAt: number | null };
		routes: { total: number; navVisible: number };
		redirects: { total: number };
		credentials: { turnstileSource: string; openrouterSource: string };
		cachePolicy: { publicFeed: string; preview: string };
	};

	let expanded = $state(false);
	let loading = $state(false);
	let errorMsg = $state('');
	let data = $state<HealthData | null>(null);

	async function loadHealth() {
		loading = true;
		errorMsg = '';
		try {
			data = await api<HealthData>('/api/site/health');
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Could not load diagnostics';
		} finally {
			loading = false;
		}
	}

	function formatTime(ts: number | null): string {
		if (!ts) return 'Never';
		return new Date(ts).toLocaleString();
	}
</script>

<section class="mt-6 rounded-2xl border border-border bg-surface/80 text-xs">
	<div class="flex items-center justify-between gap-2 px-4 py-3">
		<button
			type="button"
			aria-expanded={expanded}
			class="flex flex-1 cursor-pointer items-center gap-2 text-left font-semibold text-text"
			onclick={() => {
				expanded = !expanded;
				if (expanded && !data) void loadHealth();
			}}
		>
			<Activity size={14} class="text-accent" aria-hidden="true" />
			<span>Studio diagnostics &amp; health</span>
			<span class="ml-auto font-normal text-muted">{expanded ? 'Hide' : 'Show'}</span>
		</button>
		{#if expanded}
			<button
				type="button"
				disabled={loading}
				class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border px-2.5 py-1 font-medium hover:bg-surface-alt disabled:opacity-50"
				onclick={() => void loadHealth()}
			>
				<RefreshCw size={12} class={loading ? 'animate-spin' : ''} aria-hidden="true" />
				Refresh
			</button>
		{/if}
	</div>

	{#if expanded}
		<div class="border-t border-border px-4 py-3.5">
			{#if loading && !data}
				<p role="status" class="text-muted">Checking Studio status…</p>
			{:else if errorMsg}
				<p role="alert" class="rounded-lg bg-red-600/10 px-3 py-2 text-red-700 dark:text-red-400">
					{errorMsg}
				</p>
			{:else if data}
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					<div class="rounded-xl border border-border bg-surface-alt/40 p-3">
						<p class="font-mono text-[10px] uppercase tracking-wider text-muted">Site pages</p>
						<p class="mt-1 text-sm font-semibold tabular-nums">{data.pages.published} live · {data.pages.drafts} draft</p>
						<p class="mt-0.5 text-[11px] text-muted">Last live: {formatTime(data.pages.lastPublishedAt)}</p>
					</div>
					<div class="rounded-xl border border-border bg-surface-alt/40 p-3">
						<p class="font-mono text-[10px] uppercase tracking-wider text-muted">Studio posts</p>
						<p class="mt-1 text-sm font-semibold tabular-nums">{data.lab.published} live · {data.lab.drafts} draft</p>
						<p class="mt-0.5 text-[11px] text-muted">Last live: {formatTime(data.lab.lastPublishedAt)}</p>
					</div>
					<div class="rounded-xl border border-border bg-surface-alt/40 p-3">
						<p class="font-mono text-[10px] uppercase tracking-wider text-muted">Config &amp; cache</p>
						<p class="mt-1 text-sm font-semibold capitalize">{data.configSource}</p>
						<p class="mt-0.5 font-mono text-[10.5px] text-muted">{data.cachePolicy.publicFeed}</p>
					</div>
					<div class="rounded-xl border border-border bg-surface-alt/40 p-3">
						<p class="font-mono text-[10px] uppercase tracking-wider text-muted">Credential sources</p>
						<p class="mt-1 text-[11px] text-text">Turnstile: <strong class="capitalize">{data.credentials.turnstileSource}</strong></p>
						<p class="mt-0.5 text-[11px] text-text">OpenRouter: <strong class="capitalize">{data.credentials.openrouterSource}</strong></p>
					</div>
				</div>
				<p class="mt-2.5 text-[11px] text-muted">
					{data.routes.total} routes ({data.routes.navVisible} in nav) · {data.redirects.total} redirects · Checked {formatTime(data.checkedAt)}
				</p>
			{/if}
		</div>
	{/if}
</section>
