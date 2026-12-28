<script lang="ts">
	import ArrowLeft from "@lucide/svelte/icons/arrow-left";
	import Check from "@lucide/svelte/icons/check";
	import Copy from "@lucide/svelte/icons/copy";
	import ExternalLink from "@lucide/svelte/icons/external-link";
	import { Button, Separator } from "bits-ui";
	import { page } from "$app/state";
	import { motionScrollProgress } from "#lib/client/motion";
	import UiTooltip from "#lib/components/UiTooltip.svelte";
	import type { LabEntryView } from "#lib/server/studio";
	import type { SiteContent } from "#lib/shared/site";
	import { extractYoutubeId } from "#lib/shared/youtube";
	import type { Attachment } from "svelte/attachments";

	interface Props {
		entry: LabEntryView;
		categoryLabel?: string;
		html: string;
		backHref: string;
		backLabel: string;
	}

	let { entry, categoryLabel, html, backHref, backLabel }: Props = $props();

	let failedCover = $state("");
	let copied = $state(false);
	let articleEl = $state<HTMLElement | undefined>(undefined);

	const seo = $derived((page.data as { siteContent?: SiteContent } | undefined)?.siteContent?.seo);
	const locale = $derived(seo?.locale?.trim() || "en-IN");
	const currencySymbol = $derived(seo?.currencySymbol?.trim() || "₹");

	const dateLabel = $derived.by(() => {
		const date = new Date(entry.publishedAt);
		try {
			return date.toLocaleDateString(locale, {
				year: "numeric",
				month: "long",
				day: "numeric",
			});
		} catch {
			return date.toLocaleDateString("en-IN", {
				year: "numeric",
				month: "long",
				day: "numeric",
			});
		}
	});

	function formatCurrency(amount: number): string {
		try {
			return `${currencySymbol}${amount.toLocaleString(locale)}`;
		} catch {
			return `${currencySymbol}${amount.toLocaleString("en-IN")}`;
		}
	}

	const youtubeId = $derived(extractYoutubeId(entry.youtubeUrl));

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(page.url.href);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {}
	}

	const proseCopy: Attachment<HTMLElement> = (node) => {
		const onClick = async (event: MouseEvent) => {
			const target = event.target as HTMLElement | null;
			const btn = target?.closest<HTMLButtonElement>(".code-copy-btn");
			if (!btn) return;
			const code = btn.closest(".code-block")?.querySelector("pre code")?.textContent ?? "";
			if (!code) return;
			try {
				await navigator.clipboard.writeText(code);
				const original = btn.textContent ?? "Copy";
				btn.textContent = "Copied";
				btn.dataset.copied = "true";
				setTimeout(() => {
					btn.textContent = original;
					delete btn.dataset.copied;
				}, 1800);
			} catch {}
		};
		node.addEventListener("click", onClick);
		return () => {
			node.removeEventListener("click", onClick);
		};
	};

	const setArticleEl: Attachment<HTMLElement> = (node) => {
		articleEl = node;
		return () => {
			if (articleEl === node) articleEl = undefined;
		};
	};
</script>

<div class="reading-progress" aria-hidden="true" {@attach motionScrollProgress(() => articleEl)}></div>

<article class="lab-article" {@attach setArticleEl}>
	<div class="mb-5 flex flex-wrap items-center justify-between gap-3">
		<Button.Root
			href={backHref}
			class="inline-flex h-9 items-center justify-center gap-1.5 rounded-[9px] border border-border bg-surface px-3 text-sm font-medium text-text shadow-xs transition-all hover:border-border-strong hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none active:scale-[0.98]"
		>
			<ArrowLeft size={15} /> {backLabel}
		</Button.Root>
		<UiTooltip text={copied ? "Copied to clipboard" : "Copy article link"}>
			<Button.Root
				type="button"
				onclick={copyLink}
				class="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-[9px] border border-border bg-surface px-3 text-sm font-medium text-text shadow-xs transition-all hover:border-border-strong hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none active:scale-[0.98]"
			>
				{#if copied}
					<Check size={15} class="text-ok" /> Link copied
				{:else}
					<Copy size={15} /> Share
				{/if}
			</Button.Root>
		</UiTooltip>
		<span class="sr-only" aria-live="polite">{copied ? "Article link copied to clipboard" : ""}</span>
	</div>

	<div>
		<p class="eyebrow">{categoryLabel ?? entry.category} · {dateLabel}</p>
		<h1>{entry.title}</h1>
		{#if entry.summary}<p class="lead">{entry.summary}</p>{/if}
	</div>

	<Separator.Root class="my-6 h-px w-full bg-border" />

	{#if entry.coverUrl && failedCover !== entry.coverUrl}
		<div class="cover">
			<img src={entry.coverUrl} alt={entry.title} fetchpriority="high" decoding="async" onerror={() => (failedCover = entry.coverUrl)} />
		</div>
	{/if}

	{#if youtubeId}
		<div class="video-frame">
			<iframe
				src="https://www.youtube-nocookie.com/embed/{youtubeId}"
				title="{entry.title} - YouTube video"
				loading="lazy"
				allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
				allowfullscreen
			></iframe>
		</div>
	{/if}

	{#if entry.problem}
		<div class="lab-panel">
			<p class="eyebrow">Problem Being Explored</p>
			<p style="margin: 0;">{entry.problem}</p>
		</div>
	{/if}

	{#if entry.components.length > 0 || entry.costInr > 0}
		<div class="lab-panel">
			<p class="eyebrow">Components &amp; Expenditure</p>
			<table class="bom-table">
				<thead>
					<tr>
						<th>Component / Resource</th>
						<th>Notes</th>
						<th>Cost ({currencySymbol})</th>
					</tr>
				</thead>
				<tbody>
					{#each entry.components as item, idx (`${item.name}-${idx}`)}
						<tr>
							<td>{item.name}</td>
							<td>{item.note ?? "-"}</td>
							<td class="tabular">{formatCurrency(item.costInr)}</td>
						</tr>
					{/each}
				</tbody>
				<tfoot>
					<tr>
						<th colspan="2">Total Expenditure</th>
						<th class="tabular">{formatCurrency(entry.costInr)}</th>
					</tr>
				</tfoot>
			</table>
		</div>
	{/if}

	{#if html}
		<div class="prose dark:prose-invert max-w-none" {@attach proseCopy}>
			{@html html}
		</div>
	{/if}

	{#if entry.results}
		<div class="lab-panel">
			<p class="eyebrow">Results &amp; Outcome</p>
			<p style="margin: 0;">{entry.results}</p>
		</div>
	{/if}

	{#if entry.youtubeUrl || entry.repoUrl}
		<Separator.Root class="my-6 h-px w-full bg-border" />
		<div class="flex flex-wrap items-center gap-3">
			{#if entry.youtubeUrl}
				<Button.Root
					href={entry.youtubeUrl}
					target="_blank"
					rel="noopener noreferrer"
					class="inline-flex h-10 items-center justify-center gap-1.5 rounded-[9px] bg-text px-4 text-sm font-semibold text-bg shadow-xs transition-all hover:bg-accent focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none active:scale-[0.98]"
				>
					Watch on YouTube <ExternalLink size={15} />
				</Button.Root>
			{/if}
			{#if entry.repoUrl}
				<Button.Root
					href={entry.repoUrl}
					target="_blank"
					rel="noopener noreferrer"
					class="inline-flex h-10 items-center justify-center gap-1.5 rounded-[9px] border border-border bg-surface px-4 text-sm font-medium text-text shadow-xs transition-all hover:border-border-strong hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none active:scale-[0.98]"
				>
					Source Code <ExternalLink size={15} />
				</Button.Root>
			{/if}
		</div>
	{/if}
</article>
