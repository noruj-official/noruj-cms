<script lang="ts">
	import { docIsBlank, toPreviewBlocks, type PreviewBlock } from '#lib/page-doc.js';

	// Read-only rendering of an editor document (ProseMirror JSON). Everything is emitted through text interpolation
	// and fixed class names, never as HTML, so a hostile document cannot inject markup or script.
	let { content }: { content: unknown } = $props();

	const blocks = $derived(docIsBlank(content) ? [] : toPreviewBlocks(content));

	const TEXT: Record<'p' | 'h1' | 'h2' | 'h3' | 'h4', string> = {
		p: 'text-sm leading-relaxed',
		h1: 'text-2xl font-bold leading-snug',
		h2: 'text-xl font-semibold leading-snug',
		h3: 'text-lg font-semibold leading-snug',
		h4: 'text-base font-semibold'
	};
	const quote = (b: PreviewBlock) => (b.quote ? 'border-l-4 border-neutral-300 pl-3 text-neutral-600 dark:border-neutral-600 dark:text-neutral-300' : '');
</script>

<div class="space-y-1.5 text-neutral-900 dark:text-neutral-100" data-testid="version-preview-body">
	{#each blocks as b, i (i)}
		<div style:margin-left="{b.depth * 1.25}rem" class={quote(b)}>
			{#if b.kind === 'text'}
				<div class="flex gap-2 {TEXT[b.style]}">
					{#if b.marker}<span class="w-5 shrink-0 text-right text-neutral-600 dark:text-neutral-400" aria-hidden="true">{b.marker}</span>{/if}
					<p class="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere] {b.checked ? 'line-through opacity-60' : ''}">{#each b.runs as r, j (j)}<span class="{r.bold ? 'font-bold' : ''} {r.italic ? 'italic' : ''} {r.strike ? 'line-through' : ''} {r.link ? 'underline' : ''} {r.code ? 'rounded bg-neutral-200 px-1 font-mono text-[0.9em] dark:bg-neutral-700' : ''}">{r.text}</span>{/each}</p>
				</div>
			{:else if b.kind === 'code'}
				<pre class="overflow-x-auto rounded-md bg-neutral-900 p-3 font-mono text-xs text-neutral-100 dark:bg-neutral-800">{b.text}</pre>
			{:else if b.kind === 'hr'}
				<hr class="my-3 border-neutral-300 dark:border-neutral-600" />
			{:else if b.src}
				<img src={b.src} alt={b.alt} class="max-h-64 max-w-full rounded-md" loading="lazy" />
			{:else}
				<p class="text-xs text-neutral-600 dark:text-neutral-400">[image]</p>
			{/if}
		</div>
	{:else}
		<p class="text-sm text-neutral-600 dark:text-neutral-400">This version is empty.</p>
	{/each}
</div>
