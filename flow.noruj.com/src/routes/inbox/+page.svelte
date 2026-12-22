<script lang="ts">
	import { Inbox, Mail, Trash2 } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { slide } from 'svelte/transition';
	import { api } from '#lib/api.js';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import type { ContactMessageView } from '#lib/noruj-lab.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let messages = $state<ContactMessageView[]>(untrack(() => data.messages));
	let pendingDelete = $state<ContactMessageView | null>(null);
	let busy = $state(false);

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

<div class="mx-auto max-w-5xl px-6 pt-1 pb-8">
	<div class="mb-6">
		<p class="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-accent">Publishing</p>
		<h1 class="mt-1 font-serif text-3xl font-normal tracking-tight sm:text-4xl">Contact Inbox</h1>
	</div>

	{#if messages.length === 0}
		<div class="rounded-2xl border border-dashed border-border bg-surface/60 p-10 text-center">
			<Inbox size={24} class="mx-auto mb-2 text-muted" />
			<p class="text-sm text-muted">No contact messages yet.</p>
		</div>
	{:else}
		<div class="space-y-3">
			{#each messages as msg (msg.id)}
				<article
					transition:slide={{ duration: 180, easing: cubicOut }}
					class="rounded-2xl border border-border bg-surface p-5 shadow-xs transition-colors hover:border-border-strong"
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
