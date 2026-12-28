<script lang="ts">
	import { flip } from 'svelte/animate';
	import {
		ArrowDown,
		ArrowUp,
		Copy,
		Eye,
		EyeOff,
		GripVertical,
		Hash,
		LayoutTemplate,
		Monitor,
		Plus,
		Smartphone,
		Trash2
	} from '@lucide/svelte';
	import { BLOCK_CATALOG, type BlockType, type BuilderDragPayload, type PageBlock } from '#ui/blocks.js';

	interface Props {
		hasActivePage: boolean;
		blocks: PageBlock[];
		selectedBlockId: string | null;
		activeDrag?: BuilderDragPayload | null;
		onSelect: (id: string) => void;
		onMove: (index: number, dir: -1 | 1) => void;
		onReorder: (from: number, to: number) => void;
		onDropNewBlock?: (type: BlockType, index: number) => void;
		onDropNewPreset?: (presetId: string, index: number) => void;
		onDragStartPayload?: (payload: BuilderDragPayload) => void;
		onDragEndPayload?: () => void;
		onToggleHidden: (id: string) => void;
		onDuplicate: (id: string) => void;
		onDelete: (id: string) => void;
		onOpenAdd: () => void;
	}

	let {
		hasActivePage,
		blocks,
		selectedBlockId,
		activeDrag = null,
		onSelect,
		onMove,
		onReorder,
		onDropNewBlock,
		onDropNewPreset,
		onDragStartPayload,
		onDragEndPayload,
		onToggleHidden,
		onDuplicate,
		onDelete,
		onOpenAdd
	}: Props = $props();

	let dragIndex = $state<number | null>(null);
	let dropIndex = $state<number | null>(null);

	function handleListDrop(e: DragEvent, idx: number) {
		e.preventDefault();
		e.stopPropagation();
		const dt = e.dataTransfer;
		const drag = activeDrag;
		dropIndex = null;

		if (drag) {
			onDragEndPayload?.();
			if (drag.kind === 'preset' && onDropNewPreset) {
				onDropNewPreset(drag.presetId, idx);
				dragIndex = null;
				return;
			}
			if (drag.kind === 'block' && onDropNewBlock) {
				onDropNewBlock(drag.type, idx);
				dragIndex = null;
				return;
			}
			if (drag.kind === 'move' && drag.fromIndex !== idx) {
				onReorder(drag.fromIndex, idx);
				dragIndex = null;
				return;
			}
		}

		if (!dt) {
			dragIndex = null;
			return;
		}
		const presetId = dt.getData('application/x-noruj-preset');
		if (presetId && onDropNewPreset) {
			onDropNewPreset(presetId, idx);
			dragIndex = null;
			return;
		}
		const blockType = dt.getData('application/x-noruj-block');
		if (blockType && onDropNewBlock) {
			onDropNewBlock(blockType as BlockType, idx);
			dragIndex = null;
			return;
		}
		const plain = dt.getData('text/plain');
		if (plain.startsWith('preset:') && onDropNewPreset) {
			onDropNewPreset(plain.slice('preset:'.length), idx);
			dragIndex = null;
			return;
		}
		if (plain.startsWith('block:') && onDropNewBlock) {
			onDropNewBlock(plain.slice('block:'.length) as BlockType, idx);
			dragIndex = null;
			return;
		}
		const moveRaw = dt.getData('application/x-noruj-move-index');
		const from = moveRaw !== '' ? Number(moveRaw) : dragIndex;
		if (from !== null && Number.isInteger(from) && from !== idx) {
			onReorder(from, idx);
		}
		dragIndex = null;
	}

	function blockLabel(type: BlockType): string {
		return BLOCK_CATALOG.find((b) => b.type === type)?.label ?? type;
	}

	function blockSummary(block: PageBlock): string {
		switch (block.type) {
			case 'hero':
				return block.headline || block.eyebrow || 'Hero section';
			case 'rich_text':
				return block.heading || block.body.slice(0, 40) || 'Markdown text';
			case 'features':
				return block.heading || `${block.items.length} features`;
			case 'cards':
				return block.heading || `${block.items.length} cards`;
			case 'split':
				return block.heading || 'Split feature';
			case 'cta':
				return block.heading || 'Call to action';
			case 'stats':
				return block.heading || `${block.items.length} metrics`;
			case 'quote':
				return block.author || block.text.slice(0, 36) || 'Pull quote';
			case 'faq':
				return block.heading || `${block.items.length} questions`;
			case 'pricing':
				return block.heading || `${block.items.length} plans`;
			case 'testimonials':
				return block.heading || `${block.items.length} quotes`;
			case 'logo_cloud':
				return block.label || `${block.items.length} logos`;
			case 'gallery':
				return block.heading || `${block.items.length} images`;
			case 'timeline':
				return block.heading || `${block.items.length} steps`;
			case 'media':
				return block.caption || block.alt || 'Image block';
			case 'embed':
				return block.title || block.youtubeId || 'YouTube embed';
			case 'spacer':
				return block.showDivider ? `Divider (${block.size})` : `Spacer (${block.size})`;
			case 'form':
				return block.heading || `Form: ${block.formSlug || 'unlinked'}`;
			case 'custom':
				return block.label || `Custom (${block.nodes.length} nodes)`;
		}
	}
</script>

<div class="flex min-h-0 flex-1 flex-col">
	<div class="flex-1 overflow-y-auto p-3">
		{#if !hasActivePage}
			<p class="py-8 text-center text-xs text-muted">Create a page to start adding blocks.</p>
		{:else if blocks.length === 0}
			<div class="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border py-10 text-center">
				<LayoutTemplate size={20} class="text-muted/60" aria-hidden="true" />
				<p class="text-xs text-muted">This page has no blocks yet.</p>
			</div>
		{:else}
			<div class="mb-2 flex items-center justify-between px-1">
				<span class="font-mono text-[10px] font-semibold tracking-wider text-muted uppercase">
					Hierarchy ({blocks.length})
				</span>
				<span class="text-[10px] text-muted/70">Drag to reorder</span>
			</div>
			<ul class="space-y-1.5" aria-label="Page hierarchy">
				{#each blocks as block, idx (block.id)}
					{const isSelected = $derived(selectedBlockId === block.id)}
					<li
						animate:flip={{ duration: 240 }}
						draggable={true}
						ondragstart={(e) => {
							dragIndex = idx;
							onDragStartPayload?.({ kind: 'move', fromIndex: idx });
							if (e.dataTransfer) {
								e.dataTransfer.effectAllowed = 'move';
								e.dataTransfer.setData('application/x-noruj-move-index', String(idx));
								e.dataTransfer.setData('text/plain', `move:${idx}`);
							}
						}}
						ondragover={(e) => {
							e.preventDefault();
							dropIndex = idx;
						}}
						ondragleave={() => {
							if (dropIndex === idx) dropIndex = null;
						}}
						ondrop={(e) => handleListDrop(e, idx)}
						ondragend={() => {
							dragIndex = null;
							dropIndex = null;
							onDragEndPayload?.();
						}}
						class={[
							'group flex items-center gap-1.5 rounded-xl border p-2 transition-all',
							isSelected
								? 'border-accent bg-accent-soft/45 ring-1 ring-accent/25'
								: 'border-border bg-surface hover:border-border-strong',
							dropIndex === idx && dragIndex !== idx && 'border-dashed border-accent ring-1 ring-accent/40',
							block.hidden && 'opacity-55'
						]}
					>
						<span class="cursor-grab text-muted/50 hover:text-muted" aria-hidden="true">
							<GripVertical size={13} />
						</span>
						<button
							type="button"
							onclick={() => onSelect(block.id)}
							class="min-w-0 flex-1 cursor-pointer text-left"
						>
							<span class="flex items-center gap-1 truncate text-xs font-semibold text-text">
								<span class="truncate">{blockLabel(block.type)}</span>
								{#if block.anchorId}
									<span title={`#${block.anchorId}`} class="inline-flex shrink-0 items-center text-accent">
										<Hash size={10} aria-hidden="true" />
									</span>
								{/if}
								{#if block.hideOnMobile}
									<span title="Hidden on mobile" class="inline-flex shrink-0 text-muted">
										<Monitor size={10} aria-hidden="true" />
									</span>
								{:else if block.hideOnDesktop}
									<span title="Hidden on desktop" class="inline-flex shrink-0 text-muted">
										<Smartphone size={10} aria-hidden="true" />
									</span>
								{/if}
							</span>
							<span class="block truncate text-[10px] text-muted">
								{blockSummary(block)}
							</span>
						</button>
						<div class="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
							<button
								type="button"
								aria-label="Move block up"
								disabled={idx === 0}
								onclick={() => onMove(idx, -1)}
								class="cursor-pointer rounded p-1 text-muted hover:bg-surface-alt hover:text-text disabled:opacity-30"
							>
								<ArrowUp size={11} aria-hidden="true" />
							</button>
							<button
								type="button"
								aria-label="Move block down"
								disabled={idx === blocks.length - 1}
								onclick={() => onMove(idx, 1)}
								class="cursor-pointer rounded p-1 text-muted hover:bg-surface-alt hover:text-text disabled:opacity-30"
							>
								<ArrowDown size={11} aria-hidden="true" />
							</button>
							<button
								type="button"
								aria-label={block.hidden ? 'Show block' : 'Hide block'}
								onclick={() => onToggleHidden(block.id)}
								class="cursor-pointer rounded p-1 text-muted hover:bg-surface-alt hover:text-text"
							>
								{#if block.hidden}
									<EyeOff size={11} aria-hidden="true" />
								{:else}
									<Eye size={11} aria-hidden="true" />
								{/if}
							</button>
							<button
								type="button"
								aria-label="Duplicate block"
								onclick={() => onDuplicate(block.id)}
								class="cursor-pointer rounded p-1 text-muted hover:bg-surface-alt hover:text-text"
							>
								<Copy size={11} aria-hidden="true" />
							</button>
							<button
								type="button"
								aria-label="Delete block"
								onclick={() => onDelete(block.id)}
								class="cursor-pointer rounded p-1 text-muted hover:bg-red-500/10 hover:text-red-600"
							>
								<Trash2 size={11} aria-hidden="true" />
							</button>
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
	<div class="shrink-0 border-t border-border p-3">
		<button
			type="button"
			disabled={!hasActivePage}
			onclick={onOpenAdd}
			class="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-border-strong bg-surface-alt/50 py-2 text-xs font-medium text-text transition-colors hover:border-accent hover:bg-accent-soft/40 hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
		>
			<Plus size={14} aria-hidden="true" />
			Add block or preset
		</button>
	</div>
</div>
