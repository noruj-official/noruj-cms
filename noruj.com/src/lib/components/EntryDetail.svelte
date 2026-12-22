<script lang="ts">
	import ArrowLeft from "@lucide/svelte/icons/arrow-left";
	import Check from "@lucide/svelte/icons/check";
	import Copy from "@lucide/svelte/icons/copy";
	import ExternalLink from "@lucide/svelte/icons/external-link";
	import { page } from "$app/state";
	import { motionScrollProgress } from "#lib/client/motion";
	import UiTooltip from "#lib/components/UiTooltip.svelte";
	import type { LabEntryView } from "#lib/server/lab";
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

	const dateLabel = $derived(
		new Date(entry.publishedAt).toLocaleDateString("en-IN", {
			year: "numeric",
			month: "long",
			day: "numeric",
		}),
	);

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
	<div style="display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.75rem; margin-bottom: 1.25rem;">
		<a href={backHref} class="btn"><ArrowLeft size={16} /> {backLabel}</a>
		<UiTooltip text={copied ? "Copied to clipboard" : "Copy article link"}>
			<button type="button" class="btn" onclick={copyLink}>
				{#if copied}
					<Check size={16} /> Link copied
				{:else}
					<Copy size={16} /> Share
				{/if}
			</button>
		</UiTooltip>
		<span class="sr-only" aria-live="polite">{copied ? "Article link copied to clipboard" : ""}</span>
	</div>

	<div>
		<p class="eyebrow">{categoryLabel ?? entry.category} · {dateLabel}</p>
		<h1>{entry.title}</h1>
		{#if entry.summary}<p class="lead">{entry.summary}</p>{/if}
	</div>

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
						<th>Cost (₹)</th>
					</tr>
				</thead>
				<tbody>
					{#each entry.components as item, idx (`${item.name}-${idx}`)}
						<tr>
							<td>{item.name}</td>
							<td>{item.note ?? "-"}</td>
							<td class="tabular">₹{item.costInr.toLocaleString("en-IN")}</td>
						</tr>
					{/each}
				</tbody>
				<tfoot>
					<tr>
						<th colspan="2">Total Expenditure</th>
						<th class="tabular">₹{entry.costInr.toLocaleString("en-IN")}</th>
					</tr>
				</tfoot>
			</table>
		</div>
	{/if}

	{#if html}
		<div class="prose" {@attach proseCopy}>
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
		<div class="btn-row" style="margin-top: 1.5rem;">
			{#if entry.youtubeUrl}
				<a href={entry.youtubeUrl} target="_blank" rel="noopener noreferrer" class="btn btn-primary">
					Watch on YouTube <ExternalLink size={15} />
				</a>
			{/if}
			{#if entry.repoUrl}
				<a href={entry.repoUrl} target="_blank" rel="noopener noreferrer" class="btn">
					Source Code <ExternalLink size={15} />
				</a>
			{/if}
		</div>
	{/if}
</article>
