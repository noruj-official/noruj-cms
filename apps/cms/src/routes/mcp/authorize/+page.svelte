<script lang="ts">
	import { ShieldCheck, AlertTriangle, Check, X } from '@lucide/svelte';
	import { onMount } from 'svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// Navigate independently of the completed POST, only to the registered callback
	// validated by the server. Desktop clients may still require a user gesture.
	onMount(() => {
		if (form?.callbackUrl) window.location.replace(form.callbackUrl);
	});
</script>

<svelte:head>
	<title>Authorize MCP Access · {data.appName}</title>
</svelte:head>

<div class="min-h-screen bg-[var(--bg)] text-[var(--text)] flex items-center justify-center p-6">
	<div class="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-xl p-7 space-y-6">
		{#if form?.callbackUrl}
			<h1 class="text-lg font-semibold">Returning to {data.client.name}</h1>
			<a href={form.callbackUrl} rel="external noreferrer" class="text-sm text-accent underline">
				Continue to {data.client.name}
			</a>
		{:else}
			<div class="flex items-start gap-3">
				<div class="size-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
					<ShieldCheck class="size-5" />
				</div>
				<div>
					<h1 class="text-lg font-semibold tracking-tight">Authorize MCP Client</h1>
					<p class="text-sm text-[var(--text-muted)] mt-0.5">
						<strong class="text-[var(--text)]">{data.client.name}</strong> is requesting full owner access to
						<strong class="text-[var(--text)]">{data.appName}</strong>.
					</p>
				</div>
			</div>

			<div class="rounded-xl border border-[var(--border)] bg-[var(--surface-alt)] p-4 text-sm space-y-2.5">
				<div class="flex items-center justify-between gap-2">
					<span class="text-[var(--text-muted)]">Signed in as</span>
					<span class="font-medium truncate">{data.user.email}</span>
				</div>
				<div class="flex items-center justify-between gap-2">
					<span class="text-[var(--text-muted)]">Scopes</span>
					<span class="font-mono text-xs px-2 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)]">
						{data.scope}
					</span>
				</div>
				<div class="flex items-center justify-between gap-2">
					<span class="text-[var(--text-muted)]">Resource</span>
					<span class="font-mono text-xs truncate max-w-[220px]" title={data.resource}>
						{data.resource}
					</span>
				</div>
			</div>

			<div class="text-xs text-[var(--text-muted)] space-y-1">
				<p class="font-medium text-[var(--text)]">This client will be able to:</p>
				<ul class="list-disc pl-5 space-y-0.5">
					<li>Manage public site theme, templates, brand content, and SEO</li>
					<li>Create, edit, and publish Site Builder pages, routes, and redirects</li>
					<li>Publish Lab entries, categories, and read/manage inbox messages</li>
					<li>Manage workspace docs, projects, issues, sprints, templates, and reminders</li>
				</ul>
			</div>

			{#if !data.isOwner}
				<div class="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-sm text-amber-700 dark:text-amber-300">
					<AlertTriangle class="size-4 shrink-0 mt-0.5" />
					<p>
						This account is not the configured <code class="font-mono text-xs">ADMIN_EMAIL</code> owner for this CMS.
						Sign in with the owner account to authorize MCP access.
					</p>
				</div>
			{/if}

			<form method="POST" class="flex items-center gap-3 pt-1">
				<button
					type="submit"
					name="decision"
					value="deny"
					class="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-alt)] px-4 py-2.5 text-sm font-medium hover:bg-[var(--surface-elevated)] transition-colors cursor-pointer"
				>
					<X class="size-4" />
					Deny
				</button>
				<button
					type="submit"
					name="decision"
					value="approve"
					disabled={!data.isOwner}
					class="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] text-white px-4 py-2.5 text-sm font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity cursor-pointer"
				>
					<Check class="size-4" />
					Authorize
				</button>
			</form>
		{/if}
	</div>
</div>
