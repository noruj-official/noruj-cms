<script lang="ts">
	import type { HeaderVariant } from '../site-content.js';

	let { variant }: { variant: HeaderVariant } = $props();
</script>

{#if variant === 'glass-pill'}
	<div class="flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface-alt)]/55 px-2.5">
		<div class="flex items-center gap-1">
			<span class="size-2.5 rounded-sm bg-[var(--accent)]"></span>
			<span class="h-1.5 w-6 rounded-full bg-[var(--text)]/75"></span>
		</div>
		<div class="flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)]/75 px-1.5 py-1 backdrop-blur-xs">
			<span class="h-1 w-3 rounded-full bg-[var(--text-muted)]/60"></span>
			<span class="h-1 w-3 rounded-full bg-[var(--text-muted)]/60"></span>
			<span class="h-1 w-3 rounded-full bg-[var(--text-muted)]/60"></span>
			<span class="h-3 w-6 rounded bg-[var(--text)]"></span>
		</div>
		<div class="flex items-center gap-0.5 rounded-md border border-[var(--border)] bg-[var(--surface)]/75 p-0.5">
			<span class="size-2.5 rounded-xs bg-[var(--text)]/20"></span>
			<span class="size-2.5 rounded-xs"></span>
		</div>
	</div>
{:else if variant === 'rounded-bar'}
	<div class="flex h-10 w-full items-start rounded-lg bg-[var(--surface-alt)] px-1 pb-1">
		<div class="flex h-8 w-full items-center justify-between rounded-b-lg border border-t-0 border-[var(--border)] bg-[var(--surface)] px-2.5">
			<div class="flex items-center gap-1">
				<span class="size-2.5 rounded-sm bg-[var(--accent)]"></span>
				<span class="h-1.5 w-7 rounded-full bg-[var(--text)]/75"></span>
			</div>
			<div class="flex items-center gap-1.5">
				<span class="h-1 w-3 rounded-full bg-[var(--text-muted)]/55"></span>
				<span class="h-1 w-3 rounded-full bg-[var(--text-muted)]/55"></span>
				<span class="h-1 w-3 rounded-full bg-[var(--text-muted)]/55"></span>
				<span class="h-4 w-8 rounded-full bg-[var(--text)]"></span>
			</div>
		</div>
	</div>
{:else if variant === 'overlay-fluted'}
	<div class="flex h-10 w-full items-end rounded-lg bg-[var(--surface-alt)]/40 px-1 pt-1">
		<div class="flex h-8 w-full items-center justify-between rounded-t-md border border-b-0 border-[var(--border)] bg-[var(--surface)]/65 px-2.5 backdrop-blur-xs">
			<div class="flex items-center gap-1">
				<span class="size-2.5 rounded-sm bg-[var(--accent)]"></span>
				<span class="h-1.5 w-6 rounded-full bg-[var(--text)]/75"></span>
			</div>
			<div class="flex items-center gap-1.5">
				<span class="h-1 w-3 rounded-full bg-[var(--text-muted)]/60"></span>
				<span class="h-1 w-3 rounded-full bg-[var(--text-muted)]/60"></span>
				<span class="h-3.5 w-7 rounded-full border border-[var(--border)] bg-[var(--surface)]"></span>
			</div>
		</div>
	</div>
{:else if variant === 'floating-island'}
	<div class="flex h-10 w-full items-center justify-center rounded-lg bg-[var(--surface-alt)]/50 px-2.5">
		<div class="flex h-7 w-[92%] items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 shadow-2xs">
			<span class="h-1.5 w-6 rounded-full bg-[var(--text)]/80"></span>
			<div class="flex items-center gap-1">
				<span class="h-1 w-2.5 rounded-full bg-[var(--text-muted)]/55"></span>
				<span class="h-1 w-2.5 rounded-full bg-[var(--text-muted)]/55"></span>
				<span class="h-1 w-2.5 rounded-full bg-[var(--text-muted)]/55"></span>
			</div>
			<div class="flex items-center gap-1">
				<span class="h-3.5 w-5 rounded border border-[var(--border)] bg-[var(--surface)]"></span>
				<span class="h-3.5 w-6 rounded bg-[var(--text)]"></span>
			</div>
		</div>
	</div>
{:else if variant === 'minimal-split'}
	<div class="flex h-10 w-full items-end rounded-lg bg-[var(--surface-alt)] px-1 pt-1">
		<div class="flex h-8 w-full items-center justify-between rounded-t-md border border-b-0 border-[var(--border)] bg-[var(--surface)] px-2.5">
			<div class="flex items-center gap-1">
				<span class="grid size-3 place-items-center rounded-xs border border-[var(--border)] bg-[var(--surface)]">
					<span class="size-1.5 rounded-xs bg-[var(--accent)]"></span>
				</span>
				<span class="h-1.5 w-6 rounded-full bg-[var(--text)]/80"></span>
			</div>
			<div class="flex items-center gap-1.5">
				<span class="h-1 w-2.5 rounded-full bg-[var(--text-muted)]/55"></span>
				<span class="h-1 w-2.5 rounded-full bg-[var(--text-muted)]/55"></span>
				<span class="h-1 w-2.5 rounded-full bg-[var(--text-muted)]/55"></span>
			</div>
			<div class="flex items-center gap-1">
				<span class="h-1 w-3 rounded-full bg-[var(--text-muted)]/55"></span>
				<span class="h-3.5 w-6 rounded bg-[var(--text)]"></span>
			</div>
		</div>
	</div>
{:else}
	<div class="flex h-10 w-full items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5">
		<div class="flex items-center gap-1">
			<span class="size-2.5 rounded-sm bg-[var(--accent)]"></span>
			<span class="h-1.5 w-6 rounded-full bg-[var(--text)]/80"></span>
		</div>
		<div class="flex items-center gap-1.5">
			<span class="h-1 w-3 rounded-full bg-[var(--text-muted)]/60"></span>
			<span class="h-1 w-3 rounded-full bg-[var(--text-muted)]/60"></span>
			<span class="h-1 w-3 rounded-full bg-[var(--text-muted)]/60"></span>
		</div>
		<span class="size-3 rounded-full bg-[var(--surface-alt)]"></span>
	</div>
{/if}
