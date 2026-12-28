<script lang="ts">
	import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
	import { page } from "$app/state";
	import type { LabEntrySummary } from "#lib/server/studio";
	import { getEntryPath } from "#lib/shared/seo";
	import type { SiteContent } from "#lib/shared/site";

	let { entry, categoryLabel }: { entry: LabEntrySummary; categoryLabel?: string } = $props();

	const href = $derived(getEntryPath(entry));
	const seo = $derived((page.data as { siteContent?: SiteContent } | undefined)?.siteContent?.seo);
	const locale = $derived(seo?.locale?.trim() || "en-IN");
	const currencySymbol = $derived(seo?.currencySymbol?.trim() || "₹");

	let failedCover = $state("");
	const dateLabel = $derived.by(() => {
		const date = new Date(entry.publishedAt);
		try {
			return date.toLocaleDateString(locale, {
				year: "numeric",
				month: "short",
				day: "numeric",
			});
		} catch {
			return date.toLocaleDateString("en-IN", {
				year: "numeric",
				month: "short",
				day: "numeric",
			});
		}
	});
	const costLabel = $derived.by(() => {
		try {
			return `${currencySymbol}${entry.costInr.toLocaleString(locale)}`;
		} catch {
			return `${currencySymbol}${entry.costInr.toLocaleString("en-IN")}`;
		}
	});
</script>

<a {href} class="card">
	{#if entry.coverUrl && failedCover !== entry.coverUrl}
		<div class="cover">
			<img src={entry.coverUrl} alt="" loading="lazy" decoding="async" onerror={() => (failedCover = entry.coverUrl)} />
			<span class="card-badge">{categoryLabel ?? entry.category}</span>
		</div>
	{:else}
		<div class="cover cover-placeholder" aria-hidden="true">
			<span>{categoryLabel ?? entry.category}</span>
		</div>
	{/if}
	<div class="card-meta">
		<span>{categoryLabel ?? entry.category}</span>
		<span class="tabular">{dateLabel}</span>
	</div>
	<h3 class="card-clamp-2">{entry.title}</h3>
	{#if entry.summary}<p class="card-clamp-3 card-body-gap">{entry.summary}</p>{/if}
	<div class="card-foot card-foot-divider">
		<span class="tabular">
			{#if entry.costInr > 0}
				{costLabel}
			{:else}
				Read note
			{/if}
		</span>
		<ArrowUpRight size={16} />
	</div>
</a>
