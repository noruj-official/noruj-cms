<script lang="ts">
	import { Dialog } from 'bits-ui';
	import {
		FileText,
		Layers,
		Monitor,
		Moon,
		PanelTop,
		Save,
		Search,
		Send,
		Sparkles,
		Sun,
		X
	} from '@lucide/svelte';
	import {
		BLOCK_CATALOG,
		BLOCK_PRESETS,
		type BlockPreset,
		type BlockType,
		type SitePageRecord
	} from '#ui/blocks.js';

	interface Props {
		open: boolean;
		pages: SitePageRecord[];
		previewDark: boolean;
		showChrome: boolean;
		onSelectPage: (id: string) => void;
		onAddBlock: (type: BlockType) => void;
		onAddPreset: (preset: BlockPreset) => void;
		onSetViewport: (vp: 'desktop' | 'tablet' | 'mobile') => void;
		onToggleDark: () => void;
		onToggleChrome: () => void;
		published: boolean;
		onSaveDraft: () => void;
		onPublish: () => void;
	}

	let {
		open = $bindable(false),
		pages,
		previewDark,
		showChrome,
		onSelectPage,
		onAddBlock,
		onAddPreset,
		onSetViewport,
		onToggleDark,
		onToggleChrome,
		published,
		onSaveDraft,
		onPublish
	}: Props = $props();

	let query = $state('');

	function runAndClose(fn: () => void) {
		open = false;
		query = '';
		fn();
	}

	const q = $derived(query.trim().toLowerCase());

	const matchedPages = $derived(
		q ? pages.filter((p) => p.title.toLowerCase().includes(q) || p.slug.toLowerCase().includes(q)) : pages.slice(0, 5)
	);
	const matchedBlocks = $derived(
		q
			? BLOCK_CATALOG.filter((b) => b.label.toLowerCase().includes(q) || b.description.toLowerCase().includes(q))
			: BLOCK_CATALOG.slice(0, 6)
	);
	const matchedPresets = $derived(
		q
			? BLOCK_PRESETS.filter((p) => p.label.toLowerCase().includes(q) || p.badge.toLowerCase().includes(q))
			: BLOCK_PRESETS.slice(0, 4)
	);
</script>

<Dialog.Root bind:open onOpenChange={(next) => { if (!next) query = ''; }}>
	<Dialog.Portal>
		<Dialog.Overlay class="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px]" />
		<Dialog.Content
			class="fixed top-[16vh] left-1/2 z-50 w-[min(92vw,540px)] -translate-x-1/2 overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl outline-none"
			data-testid="builder-command-palette"
		>
			<div class="flex items-center gap-2.5 border-b border-border px-4 py-3">
				<Search size={15} class="shrink-0 text-muted" aria-hidden="true" />
				<input
					type="search"
					bind:value={query}
					placeholder="Jump to page, insert block, or run action…"
					class="min-w-0 flex-1 bg-transparent text-sm text-text placeholder:text-muted/60 focus:outline-none"
					aria-label="Command palette search"
				/>
				<Dialog.Close
					aria-label="Close command palette"
					class="grid size-7 cursor-pointer place-items-center rounded-lg text-muted hover:bg-surface-alt hover:text-text"
				>
					<X size={14} aria-hidden="true" />
				</Dialog.Close>
			</div>

			<div class="max-h-[58vh] space-y-4 overflow-y-auto p-3">
				<div class="space-y-1">
					<span class="block px-2 font-mono text-[10px] font-semibold tracking-wider text-muted uppercase">
						Actions
					</span>
					<div class="grid grid-cols-2 gap-1">
						<button type="button" onclick={() => runAndClose(onSaveDraft)} class="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-text hover:bg-surface-alt">
							<Save size={13} class="text-muted" aria-hidden="true" /> Save draft
						</button>
						<button type="button" onclick={() => runAndClose(onPublish)} class="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-text hover:bg-surface-alt">
							<Send size={13} class="text-accent" aria-hidden="true" /> {published ? 'Update live' : 'Publish page'}
						</button>
						<button type="button" onclick={() => runAndClose(onToggleDark)} class="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-text hover:bg-surface-alt">
							{#if previewDark}<Sun size={13} class="text-muted" aria-hidden="true" />{:else}<Moon size={13} class="text-muted" aria-hidden="true" />{/if}
							{previewDark ? 'Light preview' : 'Dark preview'}
						</button>
						<button type="button" onclick={() => runAndClose(onToggleChrome)} class="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-text hover:bg-surface-alt">
							<PanelTop size={13} class="text-muted" aria-hidden="true" />
							{showChrome ? 'Hide site chrome' : 'Show site chrome'}
						</button>
						<button type="button" onclick={() => runAndClose(() => onSetViewport('desktop'))} class="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-text hover:bg-surface-alt">
							<Monitor size={13} class="text-muted" aria-hidden="true" /> Desktop (100%)
						</button>
						<button type="button" onclick={() => runAndClose(() => onSetViewport('mobile'))} class="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-text hover:bg-surface-alt">
							<Monitor size={13} class="text-muted" aria-hidden="true" /> Mobile (390px)
						</button>
					</div>
				</div>

				{#if matchedPresets.length > 0}
					<div class="space-y-1">
						<span class="block px-2 font-mono text-[10px] font-semibold tracking-wider text-muted uppercase">
							Insert Preset
						</span>
						{#each matchedPresets as preset (preset.id)}
							<button
								type="button"
								onclick={() => runAndClose(() => onAddPreset(preset))}
								class="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-surface-alt"
							>
								<span class="flex items-center gap-2 font-medium text-text">
									<Sparkles size={13} class="text-accent" aria-hidden="true" />
									{preset.label}
								</span>
								<span class="font-mono text-[10px] text-muted">{preset.badge}</span>
							</button>
						{/each}
					</div>
				{/if}

				{#if matchedBlocks.length > 0}
					<div class="space-y-1">
						<span class="block px-2 font-mono text-[10px] font-semibold tracking-wider text-muted uppercase">
							Insert Block
						</span>
						{#each matchedBlocks as block (block.type)}
							<button
								type="button"
								onclick={() => runAndClose(() => onAddBlock(block.type))}
								class="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-surface-alt"
							>
								<span class="flex items-center gap-2 font-medium text-text">
									<Layers size={13} class="text-muted" aria-hidden="true" />
									{block.label}
								</span>
								<span class="font-mono text-[10px] text-muted">{block.category}</span>
							</button>
						{/each}
					</div>
				{/if}

				{#if matchedPages.length > 0}
					<div class="space-y-1">
						<span class="block px-2 font-mono text-[10px] font-semibold tracking-wider text-muted uppercase">
							Pages
						</span>
						{#each matchedPages as pg (pg.id)}
							<button
								type="button"
								onclick={() => runAndClose(() => onSelectPage(pg.id))}
								class="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-surface-alt"
							>
								<span class="flex items-center gap-2 font-medium text-text">
									<FileText size={13} class="text-muted" aria-hidden="true" />
									{pg.title}
								</span>
								<span class="font-mono text-[10px] text-muted">/{pg.slug === 'home' ? '' : pg.slug}</span>
							</button>
						{/each}
					</div>
				{/if}
			</div>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
