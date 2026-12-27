<script lang="ts">
	import { resolveRelativeDates } from '#lib/templates/payload.js';
	import type { DatabasePayload } from '#lib/templates/types.js';

	// A read-only table of a database template: its columns and its first rows. Text interpolation only.
	let { payload, maxRows = 6, maxColumns = 5 }: { payload: DatabasePayload; maxRows?: number; maxColumns?: number } = $props();

	const CHIP: Record<string, string> = {
		gray: 'bg-neutral-200 text-neutral-800 dark:bg-neutral-700 dark:text-neutral-100',
		red: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-100',
		orange: 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-100',
		yellow: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-100',
		green: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100',
		blue: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-100',
		purple: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-100',
		pink: 'bg-pink-100 text-pink-800 dark:bg-pink-900 dark:text-pink-100'
	};

	const columns = $derived(payload.schema.properties.slice(0, maxColumns));
	const hidden = $derived(Math.max(0, payload.schema.properties.length - columns.length));
	// built-in templates write dates as "+3d"; the preview shows the real date it would get today
	const rows = $derived(resolveRelativeDates(payload, new Date()).slice(0, maxRows));
	const more = $derived(Math.max(0, payload.rows.length - rows.length));
	const views = $derived(payload.schema.views.map((v) => v.name).join(' · '));

	const chips = (colId: string, value: unknown): { name: string; color: string }[] => {
		const prop = payload.schema.properties.find((p) => p.id === colId);
		const ids = Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
		return ids.flatMap((id) => {
			const o = prop?.options?.find((x) => x.id === id);
			return o ? [{ name: o.name, color: o.color }] : [];
		});
	};
</script>

<div class="space-y-[0.5em] text-neutral-900 dark:text-neutral-100">
	<div class="overflow-hidden rounded-md border border-neutral-300 dark:border-neutral-700">
		<table class="w-full table-fixed border-collapse text-left">
			<thead>
				<tr class="bg-neutral-100 dark:bg-neutral-800">
					{#each columns as c (c.id)}
						<th class="truncate border border-neutral-300 px-[0.6em] py-[0.35em] font-semibold dark:border-neutral-700" scope="col">{c.name}</th>
					{/each}
				</tr>
			</thead>
			<tbody>
				{#each rows as r, i (i)}
					<tr>
						{#each columns as c (c.id)}
							{const v = $derived(r.props[c.id])}
							<td class="truncate border border-neutral-300 px-[0.6em] py-[0.35em] align-top dark:border-neutral-700">
								{#if c.type === 'select' || c.type === 'multi_select'}
									{#each chips(c.id, v) as chip (chip.name)}<span class="mr-[0.3em] inline-block rounded-full px-[0.7em] py-[0.1em] {CHIP[chip.color] ?? CHIP.gray}">{chip.name}</span>{/each}
								{:else if c.type === 'checkbox'}
									<span aria-hidden="true">{v === true ? '☑' : '☐'}</span><span class="sr-only">{v === true ? 'Yes' : 'No'}</span>
								{:else if v !== undefined && v !== null}{String(v)}{/if}
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	<p class="text-neutral-600 dark:text-neutral-400">
		{payload.rows.length} sample {payload.rows.length === 1 ? 'row' : 'rows'}{more > 0 ? ` (${more} more not shown)` : ''}{hidden > 0 ? ` · ${hidden} more ${hidden === 1 ? 'column' : 'columns'}` : ''} · Views: {views}
	</p>
</div>
