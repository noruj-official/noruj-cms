<script lang="ts">
	import { api } from '#lib/api.js';
	import { isAllowedLinkUrl } from './palette.js';

	let {
		url,
		title,
		description,
		siteName,
		onupdate
	}: {
		url: string;
		title: string;
		description: string;
		siteName: string;
		onupdate: (attrs: { url: string; title: string; description: string; siteName: string }) => void;
	} = $props();

	let draft = $state('');
	let busy = $state(false);
	let err = $state<string | null>(null);

	async function loadPreview() {
		const candidate = draft.trim();
		if (!isAllowedLinkUrl(candidate)) {
			err = 'Enter a valid http:// or https:// URL.';
			return;
		}
		busy = true;
		err = null;
		try {
			const res = await api<{ url: string; title: string; description: string; siteName: string }>('/api/unfurl', {
				method: 'POST',
				json: { url: candidate }
			});
			onupdate(res);
		} catch (e) {
			err = e instanceof Error ? e.message : 'Could not fetch link preview.';
		} finally {
			busy = false;
		}
	}
</script>

<div class="not-prose my-2" contenteditable="false" data-testid="bookmark-card">
	{#if url && isAllowedLinkUrl(url)}
		<a
			href={url}
			target="_blank"
			rel="noopener noreferrer nofollow"
			class="block rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-left no-underline transition hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:hover:bg-neutral-800"
		>
			<div class="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">{title || url}</div>
			{#if description}
				<p class="mt-0.5 line-clamp-2 text-xs text-neutral-600 dark:text-neutral-400">{description}</p>
			{/if}
			<div class="mt-1 truncate text-[11px] text-neutral-500 dark:text-neutral-400">{siteName || url}</div>
		</a>
	{:else}
		<form
			class="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-neutral-300 bg-neutral-50 p-2.5 dark:border-neutral-700 dark:bg-neutral-900"
			onsubmit={(e) => {
				e.preventDefault();
				void loadPreview();
			}}
		>
			<input
				type="url"
				class="min-w-0 flex-1 rounded-md border border-neutral-300 bg-white px-2.5 py-1 text-sm text-neutral-900 placeholder:text-neutral-500 dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-100"
				placeholder="Paste a URL (https://...) to create a bookmark"
				bind:value={draft}
				data-testid="bookmark-url-input"
			/>
			<button
				type="submit"
				disabled={busy || !draft.trim()}
				class="rounded-md bg-neutral-900 px-3 py-1 text-xs font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
				data-testid="bookmark-fetch"
			>
				{busy ? 'Loading…' : 'Create bookmark'}
			</button>
			{#if err}
				<p class="basis-full text-xs text-red-700 dark:text-red-400" role="alert">{err}</p>
			{/if}
		</form>
	{/if}
</div>
