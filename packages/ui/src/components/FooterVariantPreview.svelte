<script lang="ts">
	import type { FooterVariant } from '../site-content.js';

	let { variant }: { variant: FooterVariant } = $props();
</script>

{#if variant === 'brand-3col'}
	<div class="flex h-14 w-full items-start justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5">
		<div class="space-y-1.5">
			<div class="flex items-center gap-1">
				<span class="size-2.5 rounded-sm bg-[var(--accent)]"></span>
				<span class="h-1.5 w-8 rounded-full bg-[var(--text)]/80"></span>
			</div>
			<span class="block h-1 w-12 rounded-full bg-[var(--text-muted)]/45"></span>
			<div class="flex gap-1">
				<span class="size-2 rounded-xs bg-[var(--surface-alt)]"></span>
				<span class="size-2 rounded-xs bg-[var(--surface-alt)]"></span>
				<span class="size-2 rounded-xs bg-[var(--surface-alt)]"></span>
			</div>
		</div>
		<div class="grid grid-cols-3 gap-3 pt-0.5">
			{#each [1, 2, 3] as col (col)}
				<div class="space-y-1">
					<span class="block h-1 w-5 rounded-full bg-[var(--text-muted)]/50"></span>
					<span class="block h-1 w-6 rounded-full bg-[var(--text)]/65"></span>
					<span class="block h-1 w-4 rounded-full bg-[var(--text)]/65"></span>
				</div>
			{/each}
		</div>
	</div>
{:else if variant === 'editorial-watermark'}
	<div class="flex h-14 w-full flex-col justify-between overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 pt-2">
		<div class="grid grid-cols-4 gap-2">
			{#each [1, 2, 3, 4] as col (col)}
				<div class="space-y-1">
					<span class="block h-1 w-4 rounded-full bg-[var(--text-muted)]/50"></span>
					<span class="block h-1 w-6 rounded-full bg-[var(--text)]/65"></span>
				</div>
			{/each}
		</div>
		<div class="flex items-center justify-between border-t border-[var(--border)] pt-1">
			<span class="size-2 rounded-xs bg-[var(--accent)]"></span>
			<span class="h-1 w-10 rounded-full bg-[var(--text-muted)]/40"></span>
		</div>
		<span class="-mb-1 block text-center font-serif text-base leading-none tracking-tight text-[var(--text)]/15">
			Brand
		</span>
	</div>
{:else if variant === 'sitemap-6col'}
	<div class="flex h-14 w-full flex-col justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
		<div class="flex items-center gap-1">
			<span class="size-2 rounded-xs bg-[var(--accent)]"></span>
			<span class="h-1.5 w-6 rounded-full bg-[var(--text)]/80"></span>
		</div>
		<div class="grid grid-cols-6 gap-1">
			{#each [1, 2, 3, 4, 5, 6] as col (col)}
				<div class="space-y-0.5">
					<span class="block h-1 w-full rounded-full bg-[var(--text-muted)]/45"></span>
					<span class="block h-1 w-3/4 rounded-full bg-[var(--text)]/55"></span>
				</div>
			{/each}
		</div>
		<div class="flex items-center justify-between border-t border-[var(--border)] pt-1">
			<span class="h-1 w-10 rounded-full bg-[var(--text-muted)]/40"></span>
			<div class="flex gap-0.5">
				<span class="size-1.5 rounded-full bg-[var(--text-muted)]/50"></span>
				<span class="size-1.5 rounded-full bg-[var(--text-muted)]/50"></span>
				<span class="size-1.5 rounded-full bg-[var(--text-muted)]/50"></span>
			</div>
		</div>
	</div>
{:else if variant === 'brand-4col'}
	<div class="flex h-14 w-full flex-col justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
		<div class="flex items-start justify-between gap-2">
			<div class="space-y-1">
				<div class="flex items-center gap-1">
					<span class="size-2 rounded-xs bg-[var(--accent)]"></span>
					<span class="h-1.5 w-6 rounded-full bg-[var(--text)]/80"></span>
				</div>
				<span class="block h-1 w-10 rounded-full bg-[var(--text-muted)]/40"></span>
			</div>
			<div class="grid grid-cols-4 gap-2">
				{#each [1, 2, 3, 4] as col (col)}
					<div class="space-y-0.5">
						<span class="block h-1 w-4 rounded-full bg-[var(--text)]/70"></span>
						<span class="block h-1 w-3 rounded-full bg-[var(--text-muted)]/45"></span>
					</div>
				{/each}
			</div>
		</div>
		<div class="flex items-center justify-between border-t border-[var(--border)] pt-1">
			<span class="h-1 w-10 rounded-full bg-[var(--text-muted)]/40"></span>
			<span class="h-1 w-8 rounded-full bg-[var(--text-muted)]/40"></span>
		</div>
	</div>
{:else if variant === 'brand-4col-boxed'}
	<div class="flex h-14 w-full flex-col justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
		<div class="flex items-start justify-between gap-2">
			<div class="space-y-1">
				<div class="flex items-center gap-1">
					<span class="size-2 rounded-xs bg-[var(--accent)]"></span>
					<span class="h-1.5 w-6 rounded-full bg-[var(--text)]/80"></span>
				</div>
				<div class="flex gap-0.5">
					<span class="size-2.5 rounded-xs border border-[var(--border)]"></span>
					<span class="size-2.5 rounded-xs border border-[var(--border)]"></span>
					<span class="size-2.5 rounded-xs border border-[var(--border)]"></span>
				</div>
			</div>
			<div class="grid grid-cols-4 gap-2">
				{#each [1, 2, 3, 4] as col (col)}
					<div class="space-y-0.5">
						<span class="block h-1 w-4 rounded-full bg-[var(--text)]/70"></span>
						<span class="block h-1 w-3 rounded-full bg-[var(--text-muted)]/45"></span>
					</div>
				{/each}
			</div>
		</div>
		<div class="flex items-center justify-between border-t border-[var(--border)] pt-1">
			<span class="h-1 w-10 rounded-full bg-[var(--text-muted)]/40"></span>
			<span class="h-1 w-8 rounded-full bg-[var(--text-muted)]/40"></span>
		</div>
	</div>
{:else if variant === 'minimal-split-grid'}
	<div class="flex h-14 w-full flex-col justify-between rounded-lg border border-[var(--border)] bg-[var(--surface-alt)]/55 p-2">
		<div class="flex items-start justify-between gap-2">
			<div class="space-y-1">
				<span class="block h-1.5 w-9 rounded-full bg-[var(--text)]/85"></span>
				<div class="flex gap-0.5">
					<span class="size-2 rounded-xs bg-[var(--text)]"></span>
					<span class="size-2 rounded-xs bg-[var(--text)]"></span>
					<span class="size-2 rounded-xs bg-[var(--text)]"></span>
				</div>
			</div>
			<div class="grid grid-cols-4 gap-2">
				{#each [1, 2, 3, 4] as col (col)}
					<div class="space-y-0.5">
						<span class="block h-1 w-4 rounded-full bg-[var(--text-muted)]/60"></span>
						<span class="block h-1 w-3 rounded-full bg-[var(--text)]/65"></span>
					</div>
				{/each}
			</div>
		</div>
		<span class="h-1 w-10 rounded-full bg-[var(--text-muted)]/40"></span>
	</div>
{:else}
	<div class="flex h-14 w-full items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5">
		<span class="h-1.5 w-14 rounded-full bg-[var(--text-muted)]/55"></span>
		<div class="flex items-center gap-1.5">
			<span class="h-1 w-4 rounded-full bg-[var(--text-muted)]/45"></span>
			<span class="h-1 w-4 rounded-full bg-[var(--text-muted)]/45"></span>
			<span class="h-1 w-4 rounded-full bg-[var(--text-muted)]/45"></span>
		</div>
	</div>
{/if}
