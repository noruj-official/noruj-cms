<script lang="ts">
	import { Plus, Trash2 } from '@lucide/svelte';
	import type { SiteContent, SiteContentVideoEra } from '#lib/site-content.js';
	import { inputClass, labelClass, monoInputClass } from './styles.js';

	let {
		videos = $bindable(),
		lab = $bindable(),
		youtubeHandle = '',
		onManageYouTube
	}: {
		videos: SiteContent['videos'];
		lab: SiteContent['lab'];
		youtubeHandle?: string;
		onManageYouTube: () => void;
	} = $props();

	function addVideoEra() {
		if (videos.eras.length >= 12) return;
		const era: SiteContentVideoEra = { from: '', title: '', note: '' };
		videos.eras = [...videos.eras, era];
	}

	function removeVideoEra(index: number) {
		videos.eras = videos.eras.filter((_, i) => i !== index);
	}
</script>

<div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-alt/40 px-4 py-3">
	<div class="text-xs text-muted">
		YouTube channel handle:
		<span class="font-mono font-medium text-text">{youtubeHandle || 'Not configured'}</span>
	</div>
	<button type="button" onclick={onManageYouTube} class="cursor-pointer text-xs font-medium text-accent hover:underline">
		Manage YouTube integration
	</button>
</div>

<div class="space-y-4">
	<h3 class="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Videos Page</h3>
	<div class="grid gap-4 sm:grid-cols-2">
		<div class="space-y-1">
			<label for="videos-eyebrow" class={labelClass}>Eyebrow</label>
			<input id="videos-eyebrow" type="text" maxlength="100" bind:value={videos.eyebrow} class={inputClass} />
		</div>
		<div class="space-y-1">
			<label for="videos-headline" class={labelClass}>Headline</label>
			<input id="videos-headline" type="text" maxlength="160" bind:value={videos.headline} class={inputClass} />
		</div>
		<div class="space-y-1 sm:col-span-2">
			<label for="videos-subtitle" class={labelClass}>Subtitle</label>
			<textarea id="videos-subtitle" rows="2" maxlength="400" bind:value={videos.subtitle} class={inputClass}></textarea>
		</div>
		<div class="space-y-1">
			<label for="videos-diary-start" class={labelClass}>Diary Start Date</label>
			<input id="videos-diary-start" type="text" maxlength="32" bind:value={videos.diaryStart} placeholder="e.g. 2024-01" class={monoInputClass} />
		</div>
	</div>

	<div class="space-y-2.5">
		<div class="flex items-center justify-between">
			<p class={labelClass}>Video Eras ({videos.eras.length}/12)</p>
			<button
				type="button"
				disabled={videos.eras.length >= 12}
				onclick={addVideoEra}
				class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-medium text-text hover:bg-surface-alt disabled:opacity-50"
			>
				<Plus size={12} aria-hidden="true" />
				Add era
			</button>
		</div>
		{#if videos.eras.length === 0}
			<p class="rounded-xl border border-dashed border-border px-4 py-3 text-xs text-muted">
				No video eras added yet. Group your channel history into chapters.
			</p>
		{:else}
			<div class="space-y-2">
				{#each videos.eras as era, idx (idx)}
					<div class="grid gap-2 rounded-xl border border-border bg-surface-alt/30 p-3 sm:grid-cols-[120px_1fr_1.5fr_auto]">
						<input
							type="text"
							maxlength="32"
							aria-label="Era start date {idx + 1}"
							placeholder="2024-01"
							bind:value={era.from}
							class="rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-text focus:border-accent focus:outline-none"
						/>
						<input
							type="text"
							maxlength="120"
							aria-label="Era title {idx + 1}"
							placeholder="Chapter title"
							bind:value={era.title}
							class="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text focus:border-accent focus:outline-none"
						/>
						<input
							type="text"
							maxlength="400"
							aria-label="Era note {idx + 1}"
							placeholder="Short note"
							bind:value={era.note}
							class="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text focus:border-accent focus:outline-none"
						/>
						<button
							type="button"
							onclick={() => removeVideoEra(idx)}
							aria-label="Remove era {idx + 1}"
							class="cursor-pointer justify-self-end rounded-lg border border-border bg-surface p-1.5 text-muted hover:text-red-600"
						>
							<Trash2 size={13} aria-hidden="true" />
						</button>
					</div>
				{/each}
			</div>
		{/if}
	</div>
</div>

<hr class="border-border" />

<div class="space-y-4">
	<h3 class="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Collection / Entries Page</h3>
	<div class="grid gap-4 sm:grid-cols-2">
		<div class="space-y-1">
			<label for="lab-eyebrow" class={labelClass}>Eyebrow</label>
			<input id="lab-eyebrow" type="text" maxlength="100" bind:value={lab.eyebrow} class={inputClass} />
		</div>
		<div class="space-y-1">
			<label for="lab-headline" class={labelClass}>Headline</label>
			<input id="lab-headline" type="text" maxlength="160" bind:value={lab.headline} class={inputClass} />
		</div>
		<div class="space-y-1 sm:col-span-2">
			<label for="lab-subtitle" class={labelClass}>Subtitle</label>
			<textarea id="lab-subtitle" rows="2" maxlength="400" bind:value={lab.subtitle} class={inputClass}></textarea>
		</div>
		<div class="space-y-1 sm:col-span-2">
			<label for="lab-empty-text" class={labelClass}>Empty State Text</label>
			<input id="lab-empty-text" type="text" maxlength="200" bind:value={lab.emptyText} class={inputClass} />
		</div>
	</div>
</div>
