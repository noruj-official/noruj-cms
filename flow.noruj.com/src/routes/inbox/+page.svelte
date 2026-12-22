<script lang="ts">
	import { Inbox, Mail, Trash2 } from '@lucide/svelte';
	import { onMount } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { slide } from 'svelte/transition';
	import { api } from '#lib/api.js';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import type { ContactMessageView } from '#lib/noruj-lab.js';

	let messages = $state<ContactMessageView[]>([]);
	let loading = $state(true);
	let errorMsg = $state('');
	let pendingDelete = $state<ContactMessageView | null>(null);
	let busy = $state(false);

	async function load() {
		loading = true;
		errorMsg = '';
		try {
			const res = await api<{ messages: ContactMessageView[] }>('/api/lab/inbox');
			messages = res.messages;
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Failed to load messages';
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		void load();
	});

	async function confirmDelete() {
		if (!pendingDelete) return;
		busy = true;
		try {
			await api(`/api/lab/inbox?id=${encodeURIComponent(pendingDelete.id)}`, { method: 'DELETE' });
			messages = messages.filter((m) => m.id !== pendingDelete?.id);
			pendingDelete = null;
		} finally {
			busy = false;
		}
	}
</script>

<div class="mx-auto max-w-4xl px-6 py-8">
	<div class="mb-6">
		<p class="font-mono text-xs uppercase tracking-wider text-accent">noruj.com</p>
		<h1 class="text-2xl font-bold tracking-tight">Contact Inbox</h1>
	</div>

	{#if errorMsg}
		<p role="alert" class="mb-4 rounded-lg bg-red-600/10 px-4 py-3 text-sm text-red-700 dark:text-red-400">
			{errorMsg}
		</p>
	{/if}

	{#if loading}
		<p class="text-sm text-muted">Loading messages…</p>
	{:else if messages.length === 0}
		<div class="rounded-xl border border-dashed border-border bg-surface p-10 text-center">
			<Inbox size={24} class="mx-auto mb-2 text-muted" />
			<p class="text-sm text-muted">No contact messages yet.</p>
		</div>
	{:else}
		<div class="space-y-3">
			{#each messages as msg (msg.id)}
				<article
					transition:slide={{ duration: 180, easing: cubicOut }}
					class="rounded-xl border border-border bg-surface p-4 shadow-sm"
				>
					<div class="flex items-start justify-between gap-4">
						<div>
							<span class="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-accent">
								{msg.topic}
							</span>
							<h2 class="mt-1.5 text-base font-semibold">{msg.name}</h2>
							<p class="text-xs text-muted">{msg.email}</p>
						</div>
						<button
							type="button"
							class="cursor-pointer rounded-lg border border-border p-1.5 text-muted hover:text-red-600"
							aria-label="Delete message"
							onclick={() => (pendingDelete = msg)}
						>
							<Trash2 size={14} />
						</button>
					</div>
					<p class="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-text">{msg.message}</p>
					<a
						href="mailto:{msg.email}"
						class="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline"
					>
						<Mail size={13} /> Reply by email
					</a>
				</article>
			{/each}
		</div>
	{/if}
</div>

<ConfirmDialog
	open={Boolean(pendingDelete)}
	title="Delete message?"
	message={pendingDelete ? `Remove message from ${pendingDelete.name}?` : ''}
	confirmLabel="Delete"
	danger
	{busy}
	oncancel={() => (pendingDelete = null)}
	onconfirm={() => void confirmDelete()}
/>
