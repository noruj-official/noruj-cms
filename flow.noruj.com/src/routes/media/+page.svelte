<script lang="ts">
	import { Check, Copy, FileIcon, Image as ImageIcon } from '@lucide/svelte';
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';

	interface MediaFile {
		key: string;
		filename: string;
		content_type: string;
		size: number;
		created_at: number;
		url: string;
		isImage: boolean;
	}

	let files = $state<MediaFile[]>([]);
	let loading = $state(true);
	let errorMsg = $state('');
	let copiedKey = $state('');

	async function load() {
		loading = true;
		errorMsg = '';
		try {
			const res = await api<{ files: MediaFile[] }>('/api/lab/media');
			files = res.files;
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Failed to load media';
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		void load();
	});

	async function copyUrl(file: MediaFile) {
		try {
			await navigator.clipboard.writeText(file.url);
			copiedKey = file.key;
			setTimeout(() => {
				if (copiedKey === file.key) copiedKey = '';
			}, 1600);
		} catch {}
	}

	function formatBytes(bytes: number): string {
		if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
		if (bytes >= 1_024) return `${Math.round(bytes / 1_024)} KB`;
		return `${bytes} B`;
	}
</script>

<div class="mx-auto max-w-5xl px-6 py-8">
	<div class="mb-6">
		<p class="font-mono text-xs uppercase tracking-wider text-accent">noruj.com · R2</p>
		<h1 class="text-2xl font-bold tracking-tight">Media Library</h1>
	</div>

	{#if errorMsg}
		<p role="alert" class="mb-4 rounded-lg bg-red-600/10 px-4 py-3 text-sm text-red-700 dark:text-red-400">
			{errorMsg}
		</p>
	{/if}

	{#if loading}
		<p class="text-sm text-muted">Loading media…</p>
	{:else if files.length === 0}
		<div class="rounded-xl border border-dashed border-border bg-surface p-10 text-center">
			<ImageIcon size={24} class="mx-auto mb-2 text-muted" />
			<p class="text-sm text-muted">No files uploaded yet. Paste or upload images inside any document.</p>
		</div>
	{:else}
		<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
			{#each files as file (file.key)}
				<div class="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
					{#if file.isImage}
						<div class="aspect-video overflow-hidden bg-surface-alt">
							<img src={file.url} alt={file.filename} loading="lazy" class="size-full object-cover" />
						</div>
					{:else}
						<div class="grid aspect-video place-items-center bg-surface-alt text-muted">
							<FileIcon size={28} />
						</div>
					{/if}
					<div class="flex items-center justify-between gap-2 p-3">
						<div class="min-w-0">
							<p class="truncate text-sm font-medium">{file.filename}</p>
							<p class="font-mono text-[11px] text-muted tabular-nums">{formatBytes(file.size)}</p>
						</div>
						<button
							type="button"
							class="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-surface-alt"
							onclick={() => void copyUrl(file)}
						>
							{#if copiedKey === file.key}
								<Check size={12} class="text-emerald-600" /> Copied
							{:else}
								<Copy size={12} /> Copy
							{/if}
						</button>
					</div>
				</div>
			{/each}
		</div>
	{/if}
</div>
