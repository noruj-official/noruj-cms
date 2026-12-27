<script lang="ts">
	import { Plus, Trash2 } from '@lucide/svelte';
	import type { SiteContent, SiteContentHighlight } from '#lib/site-content.js';
	import { inputClass, labelClass } from './styles.js';

	let { about = $bindable() }: { about: SiteContent['about'] } = $props();

	function addParagraph() {
		if (about.paragraphs.length >= 12) return;
		about.paragraphs = [...about.paragraphs, ''];
	}

	function removeParagraph(index: number) {
		about.paragraphs = about.paragraphs.filter((_, i) => i !== index);
	}

	function addHighlight() {
		if (about.highlights.length >= 12) return;
		const item: SiteContentHighlight = { title: '', detail: '' };
		about.highlights = [...about.highlights, item];
	}

	function removeHighlight(index: number) {
		about.highlights = about.highlights.filter((_, i) => i !== index);
	}
</script>

<div class="grid gap-4 sm:grid-cols-2">
	<div class="space-y-1">
		<label for="about-eyebrow" class={labelClass}>Eyebrow</label>
		<input id="about-eyebrow" type="text" maxlength="100" bind:value={about.eyebrow} class={inputClass} />
	</div>
	<div class="space-y-1">
		<label for="about-headline" class={labelClass}>Headline</label>
		<input id="about-headline" type="text" maxlength="160" bind:value={about.headline} class={inputClass} />
	</div>
	<div class="space-y-1 sm:col-span-2">
		<label for="about-intro" class={labelClass}>Intro</label>
		<textarea id="about-intro" rows="2" maxlength="400" bind:value={about.intro} class={inputClass}></textarea>
	</div>
</div>

<div class="grid gap-4 sm:grid-cols-3">
	<div class="space-y-1">
		<label for="about-role" class={labelClass}>Role</label>
		<input id="about-role" type="text" maxlength="120" bind:value={about.role} placeholder="Engineer / Creator" class={inputClass} />
	</div>
	<div class="space-y-1">
		<label for="about-location" class={labelClass}>Location</label>
		<input id="about-location" type="text" maxlength="120" bind:value={about.location} placeholder="City, Country" class={inputClass} />
	</div>
	<div class="space-y-1">
		<label for="about-availability" class={labelClass}>Availability</label>
		<input id="about-availability" type="text" maxlength="120" bind:value={about.availability} placeholder="Open to collaborations" class={inputClass} />
	</div>
</div>

<div class="space-y-2.5">
	<div class="flex items-center justify-between">
		<p class={labelClass}>Bio Paragraphs ({about.paragraphs.length}/12)</p>
		<button
			type="button"
			disabled={about.paragraphs.length >= 12}
			onclick={addParagraph}
			class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-medium text-text hover:bg-surface-alt disabled:opacity-50"
		>
			<Plus size={12} aria-hidden="true" />
			Add paragraph
		</button>
	</div>
	{#if about.paragraphs.length === 0}
		<p class="rounded-xl border border-dashed border-border px-4 py-3 text-xs text-muted">
			No bio paragraphs added yet. Click “Add paragraph” to write your story.
		</p>
	{:else}
		<div class="space-y-2">
			{#each about.paragraphs as _, idx (idx)}
				<div class="flex items-start gap-2">
					<textarea
						rows="2"
						maxlength="1500"
						aria-label="Bio paragraph {idx + 1}"
						placeholder="Write paragraph {idx + 1}…"
						bind:value={about.paragraphs[idx]}
						class={inputClass}
					></textarea>
					<button
						type="button"
						onclick={() => removeParagraph(idx)}
						aria-label="Remove paragraph {idx + 1}"
						class="mt-1 cursor-pointer rounded-lg border border-border bg-surface p-2 text-muted hover:text-red-600"
					>
						<Trash2 size={13} aria-hidden="true" />
					</button>
				</div>
			{/each}
		</div>
	{/if}
</div>

<div class="space-y-2.5">
	<div class="flex items-center justify-between">
		<p class={labelClass}>Highlights ({about.highlights.length}/12)</p>
		<button
			type="button"
			disabled={about.highlights.length >= 12}
			onclick={addHighlight}
			class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-medium text-text hover:bg-surface-alt disabled:opacity-50"
		>
			<Plus size={12} aria-hidden="true" />
			Add highlight
		</button>
	</div>
	{#if about.highlights.length === 0}
		<p class="rounded-xl border border-dashed border-border px-4 py-3 text-xs text-muted">
			No highlights added yet. Add notable projects, milestones, or focus areas.
		</p>
	{:else}
		<div class="space-y-2">
			{#each about.highlights as highlight, idx (idx)}
				<div class="grid gap-2 rounded-xl border border-border bg-surface-alt/30 p-3 sm:grid-cols-[1fr_2fr_auto]">
					<input
						type="text"
						maxlength="120"
						aria-label="Highlight title {idx + 1}"
						placeholder="Title"
						bind:value={highlight.title}
						class="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text focus:border-accent focus:outline-none"
					/>
					<input
						type="text"
						maxlength="600"
						aria-label="Highlight detail {idx + 1}"
						placeholder="Detail or short description"
						bind:value={highlight.detail}
						class="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text focus:border-accent focus:outline-none"
					/>
					<button
						type="button"
						onclick={() => removeHighlight(idx)}
						aria-label="Remove highlight {idx + 1}"
						class="cursor-pointer justify-self-end rounded-lg border border-border bg-surface p-1.5 text-muted hover:text-red-600"
					>
						<Trash2 size={13} aria-hidden="true" />
					</button>
				</div>
			{/each}
		</div>
	{/if}
</div>

<div class="grid gap-4 sm:grid-cols-2">
	<div class="space-y-1">
		<label for="about-contact-heading" class={labelClass}>Contact Heading</label>
		<input id="about-contact-heading" type="text" maxlength="120" bind:value={about.contactHeading} class={inputClass} />
	</div>
	<div class="space-y-1">
		<label for="about-contact-text" class={labelClass}>Contact Text</label>
		<input id="about-contact-text" type="text" maxlength="400" bind:value={about.contactText} class={inputClass} />
	</div>
</div>
