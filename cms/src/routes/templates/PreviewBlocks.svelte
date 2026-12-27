<script lang="ts">
	import type { Block, Run } from '#lib/templates/preview.js';
	import Self from './PreviewBlocks.svelte';

	// Read-only rendering of a document preview tree (see src/lib/templates/preview.ts). Everything is emitted through text
	// interpolation and fixed class names, never as HTML, so a hostile template cannot inject markup or script. Sizes are in
	// `em`, so the wrapper decides how big the preview is.
	let { blocks }: { blocks: Block[] } = $props();
</script>

{#snippet runs(rs: Run[])}{#each rs as r, i (i)}<span class="{r.bold ? 'font-semibold' : ''} {r.italic ? 'italic' : ''} {r.strike ? 'line-through' : ''} {r.underline ? 'underline' : ''} {r.code ? 'rounded bg-neutral-200 px-1 font-mono text-[0.9em] dark:bg-neutral-700' : ''}">{r.text}</span>{/each}{/snippet}

<div class="space-y-[0.45em] text-neutral-900 dark:text-neutral-100">
	{#each blocks as b, i (i)}
		{#if b.t === 'p'}
			<p class="min-h-[1.2em] whitespace-pre-wrap [overflow-wrap:anywhere]">{@render runs(b.runs)}</p>
		{:else if b.t === 'h1'}
			<p class="pt-[0.3em] text-[1.6em] leading-tight font-bold [overflow-wrap:anywhere]">{@render runs(b.runs)}</p>
		{:else if b.t === 'h2'}
			<p class="pt-[0.3em] text-[1.3em] leading-tight font-semibold [overflow-wrap:anywhere]">{@render runs(b.runs)}</p>
		{:else if b.t === 'h3'}
			<p class="pt-[0.2em] text-[1.1em] leading-tight font-semibold [overflow-wrap:anywhere]">{@render runs(b.runs)}</p>
		{:else if b.t === 'list'}
			<ul class="space-y-[0.25em]">
				{#each b.items as item, j (j)}
					<li class="flex gap-[0.6em]">
						<span class="w-[1.4em] shrink-0 text-right text-neutral-600 dark:text-neutral-400" aria-hidden="true">{b.ordered ? `${b.start + j}.` : '•'}</span>
						<div class="min-w-0 flex-1"><Self blocks={item} /></div>
					</li>
				{/each}
			</ul>
		{:else if b.t === 'tasks'}
			<ul class="space-y-[0.25em]">
				{#each b.items as item, j (j)}
					<li class="flex gap-[0.6em]">
						<span class="w-[1.4em] shrink-0 text-right text-neutral-600 dark:text-neutral-400" aria-hidden="true">{item.checked ? '☑' : '☐'}</span>
						<span class="sr-only">{item.checked ? 'Done:' : 'To do:'}</span>
						<div class="min-w-0 flex-1 {item.checked ? 'line-through opacity-80' : ''}"><Self blocks={item.blocks} /></div>
					</li>
				{/each}
			</ul>
		{:else if b.t === 'quote'}
			<div class="border-l-[0.25em] border-neutral-300 pl-[0.8em] text-neutral-700 dark:border-neutral-600 dark:text-neutral-300"><Self blocks={b.blocks} /></div>
		{:else if b.t === 'callout'}
			<div class="flex gap-[0.7em] rounded-md bg-neutral-100 p-[0.7em] dark:bg-neutral-800">
				<span aria-hidden="true">{b.icon}</span>
				<div class="min-w-0 flex-1"><Self blocks={b.blocks} /></div>
			</div>
		{:else if b.t === 'toggle'}
			<div>
				<p class="flex gap-[0.5em] font-semibold"><span class="text-neutral-600 dark:text-neutral-400" aria-hidden="true">▸</span><span>{@render runs(b.summary)}</span></p>
				{#if b.blocks.length}<div class="mt-[0.3em] ml-[1.3em] border-l border-neutral-300 pl-[0.8em] dark:border-neutral-700"><Self blocks={b.blocks} /></div>{/if}
			</div>
		{:else if b.t === 'table'}
			<div class="overflow-hidden rounded-md border border-neutral-300 dark:border-neutral-700">
				<table class="w-full border-collapse text-left">
					<tbody>
						{#each b.rows as row, r (r)}
							<tr class={row.header ? 'bg-neutral-100 font-semibold dark:bg-neutral-800' : ''}>
								{#each row.cells as cell, c (c)}
									<td class="border border-neutral-300 px-[0.6em] py-[0.35em] align-top dark:border-neutral-700">{@render runs(cell)}</td>
								{/each}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{:else if b.t === 'code'}
			<pre class="overflow-hidden rounded-md bg-neutral-900 p-[0.8em] font-mono text-[0.9em] whitespace-pre-wrap text-neutral-100 dark:bg-neutral-800">{b.text}</pre>
		{:else if b.t === 'hr'}
			<hr class="my-[0.8em] border-neutral-300 dark:border-neutral-600" />
		{:else if b.t === 'image'}
			{#if b.src}
				<img src={b.src} alt={b.alt} class="max-h-[16em] max-w-full rounded-md" loading="lazy" />
			{:else}
				<p class="text-neutral-600 dark:text-neutral-400">[image{b.alt ? `: ${b.alt}` : ''}]</p>
			{/if}
		{/if}
	{/each}
</div>
