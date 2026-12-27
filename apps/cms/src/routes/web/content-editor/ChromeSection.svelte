<script lang="ts">
	import { ArrowDown, ArrowUp, Plus, Trash2 } from '@lucide/svelte';
	import type { SiteContent, SiteContentLink } from '#lib/site-content.js';
	import Switch from '#ui/components/Switch.svelte';
	import { inputClass, labelClass, monoInputClass } from './styles.js';

	let {
		header = $bindable(),
		footer = $bindable()
	}: {
		header: SiteContent['header'];
		footer: SiteContent['footer'];
	} = $props();

	function addFooterLink() {
		if (footer.links.length >= 16) return;
		footer.links = [...footer.links, { label: '', href: '/' }];
	}

	function removeFooterLink(index: number) {
		footer.links = footer.links.filter((_, i) => i !== index);
	}

	function moveFooterLink(index: number, delta: -1 | 1) {
		const target = index + delta;
		if (target < 0 || target >= footer.links.length) return;
		const next = [...footer.links];
		const tmp: SiteContentLink = next[index];
		next[index] = next[target];
		next[target] = tmp;
		footer.links = next;
	}
</script>

<div class="space-y-4">
	<h3 class="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Header</h3>
	<div class="grid gap-4 sm:grid-cols-2">
		<div class="space-y-1">
			<label for="header-cta-label" class={labelClass}>Header CTA Label</label>
			<input id="header-cta-label" type="text" maxlength="60" bind:value={header.ctaLabel} placeholder="e.g. Subscribe" class={inputClass} />
		</div>
		<div class="space-y-1">
			<label for="header-cta-href" class={labelClass}>Header CTA URL</label>
			<input id="header-cta-href" type="text" maxlength="1000" bind:value={header.ctaHref} placeholder="/about or https://…" class={monoInputClass} />
		</div>
	</div>

	<div class="flex items-center justify-between rounded-xl border border-border bg-surface-alt/35 px-3.5 py-2.5">
		<div>
			<label for="header-show-search" class="cursor-pointer text-sm font-medium text-text">Show header search</label>
			<p class="text-[11px] text-muted">Display a quick search trigger in the public navbar.</p>
		</div>
		<Switch id="header-show-search" bind:checked={header.showSearch} ariaLabel="Show header search" />
	</div>

	<div class="space-y-3 rounded-xl border border-border bg-surface-alt/35 p-3.5">
		<div class="flex items-center justify-between">
			<div>
				<label for="header-announcement-enabled" class="cursor-pointer text-sm font-medium text-text">Announcement banner</label>
				<p class="text-[11px] text-muted">Optional thin bar displayed above the navbar.</p>
			</div>
			<Switch id="header-announcement-enabled" bind:checked={header.announcementEnabled} ariaLabel="Enable announcement banner" />
		</div>
		{#if header.announcementEnabled}
			<div class="grid gap-3 pt-1 sm:grid-cols-2">
				<div class="space-y-1">
					<label for="header-announcement-text" class={labelClass}>Banner text</label>
					<input id="header-announcement-text" type="text" maxlength="240" bind:value={header.announcementText} placeholder="New post live →" class={inputClass} />
				</div>
				<div class="space-y-1">
					<label for="header-announcement-href" class={labelClass}>Banner link URL (optional)</label>
					<input id="header-announcement-href" type="text" maxlength="1000" bind:value={header.announcementHref} placeholder="/lab/my-post" class={monoInputClass} />
				</div>
			</div>
		{/if}
	</div>
</div>

<hr class="border-border" />

<div class="space-y-4">
	<h3 class="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Footer</h3>
	<div class="grid gap-4 sm:grid-cols-2">
		<div class="space-y-1">
			<label for="footer-tagline" class={labelClass}>Footer Tagline</label>
			<input id="footer-tagline" type="text" maxlength="200" bind:value={footer.tagline} placeholder="Build. Track. Publish." class={inputClass} />
		</div>
		<div class="space-y-1">
			<label for="footer-copyright" class={labelClass}>Copyright text</label>
			<input id="footer-copyright" type="text" maxlength="200" bind:value={footer.copyright} placeholder={'© {year} Your Name'} class={inputClass} />
			<p class="text-[10.5px] text-muted">Use <code class="rounded bg-surface-alt px-1 font-mono">{'{year}'}</code> to insert the current year automatically.</p>
		</div>
	</div>

	<div class="space-y-2.5">
		<div class="flex items-center justify-between">
			<p class={labelClass}>Footer Links ({footer.links.length}/16)</p>
			<button
				type="button"
				disabled={footer.links.length >= 16}
				onclick={addFooterLink}
				class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-medium text-text hover:bg-surface-alt disabled:opacity-50"
			>
				<Plus size={12} aria-hidden="true" />
				Add link
			</button>
		</div>

		{#if footer.links.length === 0}
			<p class="rounded-xl border border-dashed border-border px-4 py-3 text-xs text-muted">
				No custom footer links yet. Add links like Privacy, Colophon, or RSS.
			</p>
		{:else}
			<div class="space-y-2">
				{#each footer.links as link, idx (idx)}
					<div class="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-alt/30 p-2.5 sm:flex-nowrap">
						<input
							type="text"
							maxlength="80"
							aria-label="Footer link label {idx + 1}"
							placeholder="Label"
							bind:value={link.label}
							class="min-w-[140px] flex-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text focus:border-accent focus:outline-none"
						/>
						<input
							type="text"
							maxlength="1000"
							aria-label="Footer link URL {idx + 1}"
							placeholder="/path or https://…"
							bind:value={link.href}
							class="min-w-[180px] flex-[1.5] rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-text focus:border-accent focus:outline-none"
						/>
						<div class="flex items-center gap-1">
							<button
								type="button"
								disabled={idx === 0}
								onclick={() => moveFooterLink(idx, -1)}
								aria-label="Move link up"
								class="cursor-pointer rounded-lg border border-border bg-surface p-1.5 text-muted hover:text-text disabled:cursor-not-allowed disabled:opacity-35"
							>
								<ArrowUp size={12} aria-hidden="true" />
							</button>
							<button
								type="button"
								disabled={idx === footer.links.length - 1}
								onclick={() => moveFooterLink(idx, 1)}
								aria-label="Move link down"
								class="cursor-pointer rounded-lg border border-border bg-surface p-1.5 text-muted hover:text-text disabled:cursor-not-allowed disabled:opacity-35"
							>
								<ArrowDown size={12} aria-hidden="true" />
							</button>
							<button
								type="button"
								onclick={() => removeFooterLink(idx)}
								aria-label="Remove footer link"
								class="cursor-pointer rounded-lg border border-border bg-surface p-1.5 text-muted hover:text-red-600"
							>
								<Trash2 size={12} aria-hidden="true" />
							</button>
						</div>
					</div>
				{/each}
			</div>
		{/if}
	</div>
</div>
