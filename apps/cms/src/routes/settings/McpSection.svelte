<script lang="ts">
	import { onMount } from 'svelte';
	import { Copy, RefreshCw } from '@lucide/svelte';
	import { api } from '#lib/api.js';
	import type { McpClientStats } from '#lib/server/mcp-usage.js';
	import ConfirmDialog from '#ui/components/ConfirmDialog.svelte';

	const endpoint = '/api/mcp/clients';
	let clients = $state.raw<McpClientStats[]>([]);
	let pending = $state<McpClientStats | null>(null);
	let loading = $state(true);
	let revoking = $state(false);
	let error = $state('');
	let updated = $state('');
	let serverUrl = $state('');
	let copyStatus = $state('');

	async function copyServerUrl() {
		try {
			await navigator.clipboard.writeText(serverUrl);
			copyStatus = 'Copied';
		} catch {
			copyStatus = 'Select the address to copy it manually.';
		}
	}

	const metrics = $derived([
		{ label: 'Authorized clients', count: clients.filter(c => c.activeGrants > 0).length },
		{ label: 'Today', count: clients.reduce((n, c) => n + c.today, 0) },
		{ label: '7 days', count: clients.reduce((n, c) => n + c.week, 0) },
		{ label: '30 days', count: clients.reduce((n, c) => n + c.month, 0) },
		{ label: 'Failed · 30 days', count: clients.reduce((n, c) => n + c.failures, 0) }
	]);

	async function refresh() {
		loading = true;
		error = '';
		try {
			clients = await api<McpClientStats[]>(endpoint);
			updated = new Date().toLocaleTimeString();
		} catch {
			error = 'Could not load MCP activity. Refresh to try again.';
		} finally {
			loading = false;
		}
	}

	async function revoke() {
		if (!pending || revoking) return;
		revoking = true;
		try {
			await api(endpoint, { method: 'DELETE', json: { clientId: pending.clientId } });
			await refresh();
		} catch {
			error = 'Could not revoke access. Refresh and try again.';
		} finally {
			revoking = false;
			pending = null;
		}
	}

	onMount(() => {
		serverUrl = new URL('/mcp', window.location.origin).href;
		void refresh();
	});
</script>

<section class="rounded-2xl border border-border bg-surface p-4 shadow-xs sm:p-6" aria-labelledby="mcp-title">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<h2 id="mcp-title" class="text-lg font-semibold">MCP connections</h2>
		<button type="button" class="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-surface-alt disabled:opacity-50" onclick={refresh} disabled={loading || revoking}>
			<RefreshCw size={14} aria-hidden="true" /> {loading ? 'Loading…' : 'Refresh'}
		</button>
	</div>
	<div class="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-border px-3 py-2">
		<code class="min-w-0 flex-1 select-all text-xs wrap-anywhere">{serverUrl}</code>
		<button type="button" class="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium hover:underline" onclick={copyServerUrl}>
			<Copy size={14} aria-hidden="true" /> Copy server URL
		</button>
		<span role="status" class="text-xs text-muted empty:hidden">{copyStatus}</span>
	</div>
	<p class="mt-4 text-sm text-muted">Each authenticated POST counts once, including batches. Day totals use UTC.</p>
	{#if error}
		<p role="alert" class="mt-4 text-sm text-red-600 dark:text-red-400">{error}</p>
	{:else if updated}
		<dl class="my-5 grid grid-cols-2 gap-4 border-y border-border py-4 sm:grid-cols-3 lg:grid-cols-5">
			{#each metrics as metric (metric.label)}
				<div>
					<dt class="text-xs text-muted">{metric.label}</dt>
					<dd class="mt-1 text-2xl font-semibold tabular-nums">{metric.count.toLocaleString()}</dd>
				</div>
			{/each}
		</dl>
		<div class="flex flex-wrap items-center justify-between gap-2">
			<h3 class="text-sm font-semibold">Client access and recent activity</h3>
			<span class="text-xs text-muted" role="status">Updated {updated}</span>
		</div>
		<ul class="mt-2 divide-y divide-border">
			{#each clients as client (client.clientId)}
				<li class="flex flex-wrap items-center justify-between gap-3 py-4">
					<div class="min-w-0 flex-1 basis-64 wrap-anywhere">
						<p class="text-sm font-medium"><bdi>{client.name}</bdi></p>
						{#if client.name !== client.clientId}<p class="font-mono text-xs text-muted"><bdi>{client.clientId}</bdi></p>{/if}
						<p class="mt-2 text-xs text-muted">
							{client.activeGrants ? 'Authorized' : 'Inactive'} · {client.lastUsed ? 'Last used ' + new Date(client.lastUsed).toLocaleString() : 'Never used'}
						</p>
						<p class="mt-1 text-xs text-muted">{client.today} today · {client.week} in 7 days · {client.month} in 30 days ({client.failures} failed)</p>
					</div>
					{#if client.activeGrants}
						<button type="button" disabled={loading || revoking} class="cursor-pointer rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-surface-alt" onclick={() => pending = client}>Revoke access</button>
					{/if}
				</li>
			{:else}
				<li class="py-6 text-sm text-muted">No authorized clients or requests in the past 30 days.</li>
			{/each}
		</ul>
	{/if}
</section>

<ConfirmDialog
	open={pending !== null}
	title="Revoke MCP access?"
	message={`All sessions for ${pending?.name} will require authorization again. Recent usage will remain visible.`}
	confirmLabel="Revoke access"
	danger
	busy={revoking}
	onconfirm={revoke}
	oncancel={() => pending = null}
/>
