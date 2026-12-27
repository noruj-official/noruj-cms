<script lang="ts">
	import { ImageUp, Loader2, X } from '@lucide/svelte';
	import { api } from '#lib/api.js';

	export type BrandAssetKind = 'logo' | 'logo-dark' | 'favicon' | 'og';

	const MAX_BYTES = 2 * 1024 * 1024;

	let {
		id,
		label,
		hint = '',
		kind,
		value = $bindable(''),
		previewBg = 'light',
		aspect = 'logo',
		placeholder = 'https://… or /api/public/brand-assets/…'
	}: {
		id: string;
		label: string;
		hint?: string;
		kind: BrandAssetKind;
		value: string;
		previewBg?: 'light' | 'dark' | 'neutral';
		aspect?: 'logo' | 'favicon' | 'og';
		placeholder?: string;
	} = $props();

	let uploading = $state(false);
	let uploadError = $state('');

	const accept = $derived.by(() => {
		if (kind === 'favicon') {
			return 'image/png,image/jpeg,image/webp,image/gif,image/x-icon,image/vnd.microsoft.icon,image/svg+xml,.ico,.svg';
		}
		if (kind === 'og') {
			return 'image/png,image/jpeg,image/webp,image/gif';
		}
		return 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml,.svg';
	});

	const formatNote = $derived.by(() => {
		if (kind === 'favicon') return 'PNG, JPG, WebP, GIF, ICO, or safe SVG · max 2 MB';
		if (kind === 'og') return 'PNG, JPG, WebP, or GIF (SVG blocked for OG) · max 2 MB';
		return 'PNG, JPG, WebP, GIF, or safe SVG · max 2 MB';
	});

	const previewSurfaceClass = $derived(
		previewBg === 'dark'
			? 'bg-zinc-900 text-zinc-100 border-zinc-700'
			: previewBg === 'light'
				? 'bg-white text-zinc-900 border-zinc-200'
				: 'bg-surface-alt text-text border-border'
	);

	async function handleFileChange(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;

		uploadError = '';
		if (file.size > MAX_BYTES) {
			uploadError = 'File exceeds 2 MB limit.';
			input.value = '';
			return;
		}

		uploading = true;
		try {
			const form = new FormData();
			form.set('file', file);
			form.set('kind', kind);
			const res = await api<{ url: string; id: string; contentType: string; size: number }>(
				'/api/site/brand-asset',
				{
					method: 'POST',
					body: form
				}
			);
			value = res.url;
		} catch (err) {
			uploadError = err instanceof Error ? err.message : 'Upload failed';
		} finally {
			uploading = false;
			input.value = '';
		}
	}

	function clearAsset() {
		value = '';
		uploadError = '';
	}
</script>

<div class="rounded-xl border border-border bg-surface-alt/35 p-3.5">
	<div class="flex flex-wrap items-start justify-between gap-2">
		<div class="min-w-0">
			<label for={id} class="block text-xs font-semibold text-text">{label}</label>
			{#if hint}
				<p class="mt-0.5 text-[11px] text-muted">{hint}</p>
			{/if}
		</div>
		<div class="flex items-center gap-1.5">
			<input
				id="{id}-file"
				type="file"
				{accept}
				disabled={uploading}
				class="peer sr-only"
				aria-label="Upload {label}"
				onchange={(e) => void handleFileChange(e)}
			/>
			<label
				for="{id}-file"
				class={[
					'inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-text shadow-xs transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-accent',
					uploading ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-surface-alt'
				]}
				data-testid="upload-brand-asset-{kind}"
			>
				{#if uploading}
					<Loader2 size={13} class="animate-spin" aria-hidden="true" />
					Uploading…
				{:else}
					<ImageUp size={13} aria-hidden="true" />
					Upload
				{/if}
			</label>
			{#if value}
				<button
					type="button"
					onclick={clearAsset}
					aria-label="Clear {label}"
					title="Clear image"
					class="inline-flex cursor-pointer items-center justify-center rounded-lg border border-border bg-surface p-1.5 text-muted transition-colors hover:text-red-600"
				>
					<X size={13} aria-hidden="true" />
				</button>
			{/if}
		</div>
	</div>

	<div class="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center">
		<div
			class={[
				'flex shrink-0 items-center justify-center overflow-hidden rounded-lg border',
				previewSurfaceClass,
				aspect === 'og' ? 'h-16 w-28' : aspect === 'favicon' ? 'h-11 w-11' : 'h-12 w-24 px-2'
			]}
		>
			{#if value}
				<img
					src={value}
					alt="{label} preview"
					class={[
						aspect === 'og'
							? 'h-full w-full object-cover'
							: aspect === 'favicon'
								? 'h-6 w-6 object-contain'
								: 'max-h-8 max-w-full object-contain'
					]}
				/>
			{:else}
				<span class="font-mono text-[10px] opacity-45">None</span>
			{/if}
		</div>

		<div class="min-w-0 flex-1 space-y-1">
			<input
				{id}
				type="text"
				maxlength="1000"
				bind:value
				{placeholder}
				class="w-full rounded-lg border border-border bg-surface px-3 py-1.5 font-mono text-xs text-text placeholder:text-muted/60 focus:border-accent focus:outline-none"
			/>
			<p class="text-[10.5px] text-muted">{formatNote}</p>
		</div>
	</div>

	{#if uploadError}
		<p role="alert" class="mt-2 rounded-lg bg-red-600/10 px-2.5 py-1.5 text-xs text-red-700 dark:text-red-400">
			{uploadError}
		</p>
	{/if}
</div>
