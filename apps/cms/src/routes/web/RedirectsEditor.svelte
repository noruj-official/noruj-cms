<script lang="ts">
	import { ArrowRight, Plus, Trash2 } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { api } from '#lib/api.js';
	import type { SiteRedirectStatus, SiteRedirectView } from '#lib/server/site-redirects.js';
	import ConfirmDialog from '#ui/components/ConfirmDialog.svelte';
	import Select from '#ui/components/Select.svelte';
	import Switch from '#ui/components/Switch.svelte';

	const STATUS_OPTIONS = [
		{ value: '308', label: '308 Permanent' },
		{ value: '301', label: '301 Permanent' },
		{ value: '302', label: '302 Temporary' }
	] as const;

	let {
		initialRedirects,
		onSaved,
		siteHost
	}: {
		initialRedirects: SiteRedirectView[];
		onSaved: (value: SiteRedirectView[]) => void;
		siteHost: string;
	} = $props();

	let redirects = $state<SiteRedirectView[]>(untrack(() => initialRedirects));
	let fromPath = $state('');
	let toPath = $state('');
	let statusCode = $state<'301' | '302' | '308'>('308');
	let adding = $state(false);
	let errorMsg = $state('');
	let pendingDelete = $state<SiteRedirectView | null>(null);
	let deleting = $state(false);
	let togglingId = $state<string | null>(null);

	export function hasChanges() { return Boolean(fromPath.trim() || toPath.trim()); }
	export function isSaving() { return adding || deleting || Boolean(togglingId); }

	async function addRedirect(e: SubmitEvent) {
		e.preventDefault();
		if (adding) return;
		errorMsg = '';
		adding = true;
		try {
			const res = await api<{ redirect: SiteRedirectView }>('/api/web/redirects', {
				method: 'POST',
				json: {
					fromPath,
					toPath,
					statusCode: Number(statusCode) as SiteRedirectStatus,
					enabled: true
				}
			});
			redirects = [res.redirect, ...redirects];
			onSaved(redirects);
			fromPath = '';
			toPath = '';
			statusCode = '308';
		} catch (err) {
			errorMsg = err instanceof Error ? err.message : 'Could not create redirect.';
		} finally {
			adding = false;
		}
	}

	async function toggleEnabled(rule: SiteRedirectView, next: boolean) {
		if (togglingId) return;
		togglingId = rule.id;
		errorMsg = '';
		try {
			const res = await api<{ redirect: SiteRedirectView }>('/api/web/redirects', {
				method: 'PATCH',
				json: { id: rule.id, enabled: next }
			});
			redirects = redirects.map((r) => (r.id === rule.id ? res.redirect : r));
			onSaved(redirects);
		} catch (err) {
			errorMsg = err instanceof Error ? err.message : 'Could not update redirect.';
		} finally {
			togglingId = null;
		}
	}

	async function confirmDelete() {
		const target = pendingDelete;
		if (!target || deleting) return;
		deleting = true;
		errorMsg = '';
		try {
			await api('/api/web/redirects', {
				method: 'DELETE',
				json: { id: target.id }
			});
			redirects = redirects.filter((r) => r.id !== target.id);
			onSaved(redirects);
			pendingDelete = null;
		} catch (err) {
			errorMsg = err instanceof Error ? err.message : 'Could not delete redirect.';
		} finally {
			deleting = false;
		}
	}
</script>

<section
	id="site-redirects"
	aria-labelledby="site-redirects-title"
	class="rounded-xl border border-border bg-surface shadow-xs"
>
	<div class="border-b border-border px-5 py-4">
		<h2 id="site-redirects-title" class="text-base font-semibold tracking-tight text-text">
			Redirects
		</h2>
		<p class="mt-0.5 text-xs text-muted">
			Manage 301/302/308 redirects served by <span class="font-mono text-text">{siteHost}</span> without redeploying.
		</p>
	</div>

	<form onsubmit={addRedirect} class="grid gap-3 border-b border-border bg-surface-alt/25 px-5 py-4 sm:grid-cols-[1fr_1fr_150px_auto] sm:items-end">
		<div class="space-y-1">
			<label for="redirect-from" class="block text-xs font-medium text-muted">From path</label>
			<input
				id="redirect-from"
				type="text"
				required
				maxlength="300"
				bind:value={fromPath}
				placeholder="/old-slug"
				class="w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-text placeholder:text-muted/60 focus:border-accent focus:outline-none"
			/>
		</div>
		<div class="space-y-1">
			<label for="redirect-to" class="block text-xs font-medium text-muted">To path or URL</label>
			<input
				id="redirect-to"
				type="text"
				required
				maxlength="1000"
				bind:value={toPath}
				placeholder="/new-slug or https://…"
				class="w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-text placeholder:text-muted/60 focus:border-accent focus:outline-none"
			/>
		</div>
		<div class="space-y-1">
			<label for="redirect-status" class="block text-xs font-medium text-muted">Status</label>
			<Select id="redirect-status" bind:value={statusCode} options={STATUS_OPTIONS} ariaLabel="Redirect status code" />
		</div>
		<button
			type="submit"
			disabled={adding}
			class="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white shadow-xs transition-opacity hover:opacity-90 disabled:opacity-60"
			data-testid="add-redirect-btn"
		>
			<Plus size={13} aria-hidden="true" />
			{adding ? 'Adding…' : 'Add rule'}
		</button>
	</form>

	{#if errorMsg}
		<p role="alert" class="mx-5 mt-4 rounded-xl bg-red-600/10 px-4 py-2.5 text-xs font-medium text-red-700 dark:text-red-400">
			{errorMsg}
		</p>
	{/if}

	<div class="p-5">
		{#if redirects.length === 0}
			<p class="rounded-xl border border-dashed border-border px-4 py-6 text-center text-xs text-muted">
				No custom redirects yet. Add a rule above when renaming URLs or moving legacy paths.
			</p>
		{:else}
			<ul class="divide-y divide-border overflow-hidden rounded-xl border border-border">
				{#each redirects as rule (rule.id)}
					<li class="flex flex-wrap items-center gap-3 px-4 py-3 text-xs sm:flex-nowrap">
						<div class="flex min-w-0 flex-1 flex-wrap items-center gap-2 font-mono">
							<span class={['truncate font-medium', rule.enabled ? 'text-text' : 'text-muted line-through']}>
								{rule.fromPath}
							</span>
							<ArrowRight size={12} class="shrink-0 text-muted" aria-hidden="true" />
							<span class="truncate text-muted">{rule.toPath}</span>
						</div>
						<span class="rounded-md bg-surface-alt px-2 py-0.5 font-mono text-[11px] font-medium text-muted">
							{rule.statusCode}
						</span>
						<Switch
							bind:checked={() => rule.enabled, (v) => void toggleEnabled(rule, v)}
							disabled={togglingId === rule.id}
							ariaLabel="Toggle redirect {rule.fromPath}"
						/>
						<button
							type="button"
							onclick={() => (pendingDelete = rule)}
							aria-label="Delete redirect {rule.fromPath}"
							class="cursor-pointer rounded-lg border border-border bg-surface p-1.5 text-muted hover:text-red-600"
						>
							<Trash2 size={13} aria-hidden="true" />
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</section>

<ConfirmDialog
	open={pendingDelete !== null}
	title="Delete redirect?"
	message={pendingDelete ? `Remove redirect from "${pendingDelete.fromPath}" to "${pendingDelete.toPath}"?` : ''}
	confirmLabel="Delete"
	danger={true}
	busy={deleting}
	testid="delete-redirect-dialog"
	oncancel={() => (pendingDelete = null)}
	onconfirm={() => void confirmDelete()}
/>
