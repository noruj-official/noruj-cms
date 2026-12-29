<script lang="ts">
	import { Accordion } from 'bits-ui';
	import { flip } from 'svelte/animate';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import {
		ArrowDown,
		ArrowRight,
		ArrowUp,
		ArrowUpRight,
		BookOpen,
		Check,
		CheckCircle2,
		ChevronDown,
		Code2,
		Compass,
		Copy,
		Cpu,
		Eye,
		EyeOff,
		Globe,
		GripVertical,
		Image as ImageIcon,
		Layers,
		Play,
		Plus,
		Rocket,
		Shield,
		SlidersHorizontal,
		Sparkles,
		Star,
		Trash2,
		Zap
	} from '@lucide/svelte';
	import {
		BLOCK_CATALOG,
		sanitizeBlockUrl,
		type BlockType,
		type BuilderDragPayload,
		type PageBlock
	} from '../blocks.js';
	import InlineText from './InlineText.svelte';
	import CustomBlockRenderer from './CustomBlockRenderer.svelte';
	import FormRenderer from './FormRenderer.svelte';
	import SiteHeaderBar from './SiteHeaderBar.svelte';
	import SiteFooterBar from './SiteFooterBar.svelte';
	import type { CustomSiteDataContext } from '../custom-blocks.js';

	interface Props {
		blocks: PageBlock[];
		siteData?: CustomSiteDataContext;
		previewMode?: boolean;
		selectedBlockId?: string | null;
		activeDrag?: BuilderDragPayload | null;
		onSelectBlock?: (id: string) => void;
		onInsertAt?: (index: number) => void;
		onMoveBlock?: (index: number, dir: -1 | 1) => void;
		onDuplicateBlock?: (id: string) => void;
		onToggleHidden?: (id: string) => void;
		onDeleteBlock?: (id: string) => void;
		onUpdateBlock?: (next: PageBlock) => void;
		onOpenInspector?: (id: string) => void;
		onDropNewBlock?: (type: BlockType, index: number) => void;
		onDropNewPreset?: (presetId: string, index: number) => void;
		onReorderBlock?: (from: number, to: number) => void;
		onDragStartPayload?: (payload: BuilderDragPayload) => void;
		onDragEndPayload?: () => void;
	}

	let {
		blocks,
		siteData = {},
		previewMode = false,
		selectedBlockId = null,
		activeDrag = null,
		onSelectBlock,
		onInsertAt,
		onMoveBlock,
		onDuplicateBlock,
		onToggleHidden,
		onDeleteBlock,
		onUpdateBlock,
		onOpenInspector,
		onDropNewBlock,
		onDropNewPreset,
		onReorderBlock,
		onDragStartPayload,
		onDragEndPayload
	}: Props = $props();

	let activeDropIndex = $state<number | null>(null);
	let draggingBlockIndex = $state<number | null>(null);
	let isExternalDrag = $state(false);

	const canInlineEdit = $derived(previewMode && Boolean(onUpdateBlock));
	const isDraggingSomething = $derived(Boolean(activeDrag) || isExternalDrag);

	function patchBlock<T extends PageBlock>(block: T, partial: Partial<T>) {
		if (!onUpdateBlock) return;
		onUpdateBlock({ ...block, ...partial } as PageBlock);
	}

	function acceptsDrop(dt: DataTransfer | null): boolean {
		if (activeDrag) return true;
		if (!dt) return false;
		const types = Array.from(dt.types);
		return (
			types.includes('application/x-noruj-block') ||
			types.includes('application/x-noruj-preset') ||
			types.includes('application/x-noruj-move-index') ||
			types.includes('text/plain')
		);
	}

	function handleZoneDragOver(e: DragEvent, idx: number) {
		if (!previewMode) return;
		if (!acceptsDrop(e.dataTransfer)) return;
		e.preventDefault();
		if (e.dataTransfer) {
			const isMove =
				activeDrag?.kind === 'move' ||
				Array.from(e.dataTransfer.types).includes('application/x-noruj-move-index');
			e.dataTransfer.dropEffect = isMove ? 'move' : 'copy';
		}
		activeDropIndex = idx;
	}

	function handleZoneDrop(e: DragEvent, idx: number) {
		if (!previewMode) return;
		e.preventDefault();
		e.stopPropagation();
		const dt = e.dataTransfer;
		const drag = activeDrag;
		activeDropIndex = null;
		isExternalDrag = false;
		draggingBlockIndex = null;

		if (drag) {
			onDragEndPayload?.();
			if (drag.kind === 'preset' && onDropNewPreset) {
				onDropNewPreset(drag.presetId, idx);
				return;
			}
			if (drag.kind === 'block' && onDropNewBlock) {
				onDropNewBlock(drag.type, idx);
				return;
			}
			if (drag.kind === 'move' && onReorderBlock) {
				const adjustedTo = drag.fromIndex < idx ? idx - 1 : idx;
				if (drag.fromIndex !== adjustedTo) {
					onReorderBlock(drag.fromIndex, adjustedTo);
				}
				return;
			}
		}

		if (!dt) return;
		const presetId = dt.getData('application/x-noruj-preset');
		if (presetId && onDropNewPreset) {
			onDropNewPreset(presetId, idx);
			return;
		}
		const blockType = dt.getData('application/x-noruj-block');
		if (blockType && onDropNewBlock) {
			onDropNewBlock(blockType as BlockType, idx);
			return;
		}
		const plain = dt.getData('text/plain');
		if (plain.startsWith('preset:') && onDropNewPreset) {
			onDropNewPreset(plain.slice('preset:'.length), idx);
			return;
		}
		if (plain.startsWith('block:') && onDropNewBlock) {
			onDropNewBlock(plain.slice('block:'.length) as BlockType, idx);
			return;
		}
		const moveRaw = dt.getData('application/x-noruj-move-index');
		if (moveRaw !== '' && onReorderBlock) {
			const from = Number(moveRaw);
			if (Number.isInteger(from) && from >= 0) {
				const adjustedTo = from < idx ? idx - 1 : idx;
				if (from !== adjustedTo) {
					onReorderBlock(from, adjustedTo);
				}
			}
		}
	}

	const ICON_MAP = {
		sparkles: Sparkles,
		zap: Zap,
		shield: Shield,
		layers: Layers,
		compass: Compass,
		cpu: Cpu,
		globe: Globe,
		book: BookOpen,
		rocket: Rocket,
		star: Star,
		check: CheckCircle2,
		code: Code2
	} as const;

	type InlineToken =
		| { kind: 'text'; value: string }
		| { kind: 'strong'; value: string }
		| { kind: 'em'; value: string }
		| { kind: 'code'; value: string }
		| { kind: 'link'; label: string; href: string };

	type MdNode =
		| { kind: 'h2'; text: string }
		| { kind: 'h3'; text: string }
		| { kind: 'p'; text: string }
		| { kind: 'quote'; text: string }
		| { kind: 'ul'; items: string[] }
		| { kind: 'ol'; items: string[] }
		| { kind: 'code'; lang: string; text: string };

	function parseInline(input: string): InlineToken[] {
		const tokens: InlineToken[] = [];
		const re = /(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
		let last = 0;
		for (const match of input.matchAll(re)) {
			const idx = match.index ?? 0;
			if (idx > last) tokens.push({ kind: 'text', value: input.slice(last, idx) });
			const raw = match[0];
			if (raw.startsWith('**') && raw.endsWith('**')) {
				tokens.push({ kind: 'strong', value: raw.slice(2, -2) });
			} else if (raw.startsWith('*') && raw.endsWith('*')) {
				tokens.push({ kind: 'em', value: raw.slice(1, -1) });
			} else if (raw.startsWith('`') && raw.endsWith('`')) {
				tokens.push({ kind: 'code', value: raw.slice(1, -1) });
			} else if (raw.startsWith('[')) {
				const closeBracket = raw.indexOf('](');
				if (closeBracket > 0) {
					const label = raw.slice(1, closeBracket);
					const href = sanitizeBlockUrl(raw.slice(closeBracket + 2, -1), { allowMailto: true });
					if (href) {
						tokens.push({ kind: 'link', label, href });
					} else {
						tokens.push({ kind: 'text', value: label });
					}
				} else {
					tokens.push({ kind: 'text', value: raw });
				}
			}
			last = idx + raw.length;
		}
		if (last < input.length) tokens.push({ kind: 'text', value: input.slice(last) });
		return tokens;
	}

	function parseMarkdown(source: string): MdNode[] {
		const lines = source.replace(/\r\n/g, '\n').split('\n');
		const nodes: MdNode[] = [];
		let i = 0;

		while (i < lines.length) {
			const line = lines[i] ?? '';
			const trimmed = line.trim();
			if (!trimmed) {
				i += 1;
				continue;
			}
			if (trimmed.startsWith('```')) {
				const lang = trimmed.slice(3).trim();
				const codeLines: string[] = [];
				i += 1;
				while (i < lines.length && !(lines[i] ?? '').trim().startsWith('```')) {
					codeLines.push(lines[i] ?? '');
					i += 1;
				}
				i += 1;
				nodes.push({ kind: 'code', lang, text: codeLines.join('\n') });
				continue;
			}
			if (/^#{3,6}\s+/.test(trimmed)) {
				nodes.push({ kind: 'h3', text: trimmed.replace(/^#{3,6}\s+/, '') });
				i += 1;
				continue;
			}
			if (trimmed.startsWith('## ') || trimmed.startsWith('# ')) {
				nodes.push({ kind: 'h2', text: trimmed.replace(/^#{1,2}\s+/, '') });
				i += 1;
				continue;
			}
			if (trimmed.startsWith('> ')) {
				const quoteLines: string[] = [];
				while (i < lines.length && (lines[i] ?? '').trim().startsWith('> ')) {
					quoteLines.push((lines[i] ?? '').trim().slice(2));
					i += 1;
				}
				nodes.push({ kind: 'quote', text: quoteLines.join(' ') });
				continue;
			}
			if (/^[-*]\s+/.test(trimmed)) {
				const items: string[] = [];
				while (i < lines.length && /^[-*]\s+/.test((lines[i] ?? '').trim())) {
					items.push((lines[i] ?? '').trim().replace(/^[-*]\s+/, ''));
					i += 1;
				}
				nodes.push({ kind: 'ul', items });
				continue;
			}
			if (/^\d+\.\s+/.test(trimmed)) {
				const items: string[] = [];
				while (i < lines.length && /^\d+\.\s+/.test((lines[i] ?? '').trim())) {
					items.push((lines[i] ?? '').trim().replace(/^\d+\.\s+/, ''));
					i += 1;
				}
				nodes.push({ kind: 'ol', items });
				continue;
			}
			const paraLines: string[] = [trimmed];
			i += 1;
			while (
				i < lines.length &&
				(lines[i] ?? '').trim() &&
				!(lines[i] ?? '').trim().startsWith('#') &&
				!(lines[i] ?? '').trim().startsWith('```') &&
				!(lines[i] ?? '').trim().startsWith('> ') &&
				!/^[-*]\s+/.test((lines[i] ?? '').trim()) &&
				!/^\d+\.\s+/.test((lines[i] ?? '').trim())
			) {
				paraLines.push((lines[i] ?? '').trim());
				i += 1;
			}
			nodes.push({ kind: 'p', text: paraLines.join(' ') });
		}
		return nodes;
	}

	function spacingClass(spacing: PageBlock['spacing']): string {
		switch (spacing) {
			case 'compact':
				return previewMode ? 'py-3 @min-[40rem]/studio:py-5' : 'py-3 sm:py-5';
			case 'none':
				return 'py-0';
			case 'sm':
				return 'py-8';
			case 'lg':
				return 'py-20';
			default:
				return 'py-14';
		}
	}

	function surfaceClass(surface: PageBlock['surface']): string {
		switch (surface) {
			case 'muted':
				return 'bg-[var(--surface-alt)]/75';
			case 'elevated':
				return 'bg-[var(--surface)] border-y border-[var(--border)]';
			case 'accent':
				return 'bg-[var(--accent-soft)]/55';
			case 'transparent':
				return 'bg-transparent';
			default:
				return '';
		}
	}

	function visibilityClass(block: PageBlock): string {
		if (previewMode) return '';
		if (block.hideOnMobile && block.hideOnDesktop) return 'hidden';
		if (block.hideOnMobile) return 'hidden sm:block';
		if (block.hideOnDesktop) return 'sm:hidden';
		return '';
	}

	function getBlockLabel(type: PageBlock['type']): string {
		return BLOCK_CATALOG.find((b) => b.type === type)?.label ?? type;
	}

	function isExternalHref(href: string): boolean {
		return href.startsWith('http://') || href.startsWith('https://');
	}

	const visibleBlocks = $derived(previewMode ? blocks : blocks.filter((b) => !b.hidden));
</script>

{#snippet inlineText(text: string)}
	{#each parseInline(text) as tok, idx (`${idx}-${tok.kind}`)}
		{#if tok.kind === 'strong'}
			<strong class="font-semibold text-[var(--text)]">{tok.value}</strong>
		{:else if tok.kind === 'em'}
			<em class="italic">{tok.value}</em>
		{:else if tok.kind === 'code'}
			<code class="rounded bg-[var(--surface-alt)] px-1.5 py-0.5 font-mono text-[0.875em] text-[var(--text)]">{tok.value}</code>
		{:else if tok.kind === 'link'}
			<a
				href={tok.href}
				target={isExternalHref(tok.href) ? '_blank' : undefined}
				rel={isExternalHref(tok.href) ? 'noopener noreferrer' : undefined}
				class="font-medium text-[var(--accent)] underline decoration-[var(--accent)]/40 underline-offset-4 transition-colors hover:decoration-[var(--accent)]"
			>
				{tok.label}
			</a>
		{:else}
			{tok.value}
		{/if}
	{/each}
{/snippet}

{#snippet markdownBody(source: string)}
	<div class="space-y-4 text-[16px] leading-[1.7] text-[var(--text-muted)]">
		{#each parseMarkdown(source) as node, idx (`${idx}-${node.kind}`)}
			{#if node.kind === 'h2'}
				<h2 class="pt-3 font-serif text-3xl leading-tight tracking-tight text-[var(--text)]">
					{@render inlineText(node.text)}
				</h2>
			{:else if node.kind === 'h3'}
				<h3 class="pt-2 text-xl font-semibold tracking-tight text-[var(--text)]">
					{@render inlineText(node.text)}
				</h3>
			{:else if node.kind === 'quote'}
				<blockquote class="border-l-2 border-[var(--accent)] pl-4 font-serif text-xl italic text-[var(--text)]">
					{@render inlineText(node.text)}
				</blockquote>
			{:else if node.kind === 'ul'}
				<ul class="list-disc space-y-1.5 pl-5">
					{#each node.items as item, itemIdx (itemIdx)}
						<li>{@render inlineText(item)}</li>
					{/each}
				</ul>
			{:else if node.kind === 'ol'}
				<ol class="list-decimal space-y-1.5 pl-5">
					{#each node.items as item, itemIdx (itemIdx)}
						<li>{@render inlineText(item)}</li>
					{/each}
				</ol>
			{:else if node.kind === 'code'}
				<pre class="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface-alt)] p-4 font-mono text-[13px] leading-relaxed text-[var(--text)]"><code>{node.text}</code></pre>
			{:else}
				<p>{@render inlineText(node.text)}</p>
			{/if}
		{/each}
	</div>
{/snippet}

<div
	class="flex flex-col"
	role={previewMode ? 'list' : undefined}
	ondragenter={previewMode
		? (e) => {
				if (acceptsDrop(e.dataTransfer)) isExternalDrag = true;
			}
		: undefined}
	ondragleave={previewMode
		? (e) => {
				const rel = e.relatedTarget as Node | null;
				if (!rel || !(e.currentTarget as HTMLElement).contains(rel)) {
					activeDropIndex = null;
					isExternalDrag = false;
				}
			}
		: undefined}
>
	{#each visibleBlocks as block, idx (block.id)}
		{const selected = $derived(previewMode && selectedBlockId === block.id)}
		<div
			animate:flip={{ duration: previewMode ? 280 : 0, easing: cubicOut }}
			in:fly={{ y: previewMode ? 12 : 0, duration: previewMode ? 220 : 0, easing: cubicOut }}
			out:fade={{ duration: previewMode ? 140 : 0 }}
			class="w-full"
		>
		{#if previewMode && (onInsertAt || onDropNewBlock || onDropNewPreset || onReorderBlock)}
			<div
				role="region"
				aria-label={`Drop or insert block at position ${idx + 1}`}
				ondragover={(e) => handleZoneDragOver(e, idx)}
				ondragleave={() => {
					if (activeDropIndex === idx) activeDropIndex = null;
				}}
				ondrop={(e) => handleZoneDrop(e, idx)}
				class={[
					'group/insert relative flex items-center justify-center transition-all',
					activeDropIndex === idx ? 'h-9' : isDraggingSomething ? 'h-6' : 'h-4'
				]}
			>
				<div
					class={[
						'w-full rounded-full transition-all',
						activeDropIndex === idx
							? 'h-1 bg-[var(--accent)] shadow-[0_0_0_3px_var(--accent-soft)]'
							: isDraggingSomething
								? 'h-0.5 bg-[var(--accent)]/30'
								: 'h-px bg-transparent group-hover/insert:bg-[var(--accent)]/40'
					]}
				></div>
				{#if activeDropIndex === idx}
					<span class="pointer-events-none absolute rounded-full bg-[var(--accent)] px-2.5 py-0.5 text-[10px] font-semibold text-white shadow-sm">
						Drop here
					</span>
				{:else if onInsertAt}
					<button
						type="button"
						onclick={(e) => {
							e.stopPropagation();
							onInsertAt(idx);
						}}
						aria-label={`Insert block before ${getBlockLabel(block.type)}`}
						class="absolute inline-flex h-5 cursor-pointer items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-[10px] font-medium text-[var(--text-muted)] opacity-0 shadow-xs transition-all hover:border-[var(--accent)] hover:bg-[var(--accent)] hover:text-white group-hover/insert:opacity-100 focus-visible:opacity-100"
					>
						<Plus size={10} aria-hidden="true" />
						<span>Insert</span>
					</button>
				{/if}
			</div>
		{/if}
		<section
			id={block.anchorId || block.id}
			data-block-id={block.id}
			data-block-type={block.type}
			ondragover={previewMode
				? (e) => {
						if (!acceptsDrop(e.dataTransfer)) return;
						const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
						const targetIdx = e.clientY < rect.top + rect.height / 2 ? idx : idx + 1;
						handleZoneDragOver(e, targetIdx);
					}
				: undefined}
			ondrop={previewMode
				? (e) => {
						const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
						const targetIdx = e.clientY < rect.top + rect.height / 2 ? idx : idx + 1;
						handleZoneDrop(e, targetIdx);
					}
				: undefined}
			onclick={previewMode ? () => onSelectBlock?.(block.id) : undefined}
			onkeydown={previewMode
				? (e) => {
						if (e.target !== e.currentTarget) return;
						if (e.key === 'Enter' || e.key === ' ') {
							e.preventDefault();
							onSelectBlock?.(block.id);
						}
					}
				: undefined}
			aria-label={previewMode ? `Select ${block.type} block` : undefined}
			role={previewMode ? 'listitem' : undefined}
			class={[
				'group/blk relative w-full transition-shadow duration-150',
				block.type === 'spacer' ? 'py-0' : spacingClass(block.spacing),
				surfaceClass(block.surface),
				visibilityClass(block),
				previewMode && 'cursor-pointer rounded-xl outline-none',
				previewMode && draggingBlockIndex === idx && 'opacity-40',
				previewMode && (block.hidden || block.hideOnMobile || block.hideOnDesktop) && 'opacity-70',
				previewMode && block.hidden && 'opacity-45',
				selected && 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--bg)]',
				previewMode && !selected && 'hover:ring-1 hover:ring-[var(--border-strong)]'
			]}
		>
			{#if previewMode}
				<div
					role="group"
					aria-label={`Drag to reorder ${getBlockLabel(block.type)}`}
					draggable={Boolean(onReorderBlock)}
					ondragstart={(e) => {
						if (!onReorderBlock) return;
						draggingBlockIndex = idx;
						isExternalDrag = true;
						onDragStartPayload?.({ kind: 'move', fromIndex: idx });
						if (e.dataTransfer) {
							e.dataTransfer.effectAllowed = 'move';
							e.dataTransfer.setData('application/x-noruj-move-index', String(idx));
							e.dataTransfer.setData('text/plain', `move:${idx}`);
						}
					}}
					ondragend={() => {
						draggingBlockIndex = null;
						activeDropIndex = null;
						isExternalDrag = false;
						onDragEndPayload?.();
					}}
					class={[
						'absolute top-2 left-3 z-20 flex items-center gap-1 rounded-full border bg-[var(--surface)] px-2 py-0.5 text-[10px] font-medium shadow-sm transition-opacity',
						onReorderBlock && 'cursor-grab active:cursor-grabbing',
						selected
							? 'border-[var(--accent)] text-[var(--accent)] opacity-100'
							: 'border-[var(--border)] text-[var(--text-muted)] opacity-0 group-hover/blk:opacity-100'
					]}
				>
					{#if onReorderBlock}
						<GripVertical size={10} class="opacity-65" aria-hidden="true" />
					{/if}
					<span>{getBlockLabel(block.type)}</span>
					{#if block.anchorId}
						<span class="font-mono text-[9px] opacity-75">#{block.anchorId}</span>
					{/if}
					{#if block.hidden}
						<span class="rounded bg-[var(--surface-alt)] px-1 text-[9px]">Hidden</span>
					{:else if block.hideOnMobile}
						<span class="rounded bg-[var(--surface-alt)] px-1 text-[9px]">Desktop</span>
					{:else if block.hideOnDesktop}
						<span class="rounded bg-[var(--surface-alt)] px-1 text-[9px]">Mobile</span>
					{/if}
				</div>

				{#if onOpenInspector || onMoveBlock || onDuplicateBlock || onToggleHidden || onDeleteBlock}
					<div
						class={[
							'absolute top-2 right-3 z-20 flex items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)] p-0.5 shadow-sm transition-opacity',
							selected ? 'opacity-100' : 'opacity-0 group-hover/blk:opacity-100 focus-within:opacity-100'
						]}
					>
						{#if onOpenInspector}
							<button
								type="button"
								aria-label="Open style & settings inspector"
								onclick={(e) => {
									e.stopPropagation();
									onSelectBlock?.(block.id);
									onOpenInspector(block.id);
								}}
								class="inline-flex h-6 cursor-pointer items-center gap-1 rounded-full px-2 text-[10px] font-medium text-[var(--text-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
							>
								<SlidersHorizontal size={10} aria-hidden="true" />
								<span>Style</span>
							</button>
						{/if}
						{#if onMoveBlock}
							<button
								type="button"
								aria-label="Move block up"
								disabled={idx === 0}
								onclick={(e) => {
									e.stopPropagation();
									onMoveBlock(idx, -1);
								}}
								class="grid size-6 cursor-pointer place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--text)] disabled:opacity-30"
							>
								<ArrowUp size={11} aria-hidden="true" />
							</button>
							<button
								type="button"
								aria-label="Move block down"
								disabled={idx === visibleBlocks.length - 1}
								onclick={(e) => {
									e.stopPropagation();
									onMoveBlock(idx, 1);
								}}
								class="grid size-6 cursor-pointer place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--text)] disabled:opacity-30"
							>
								<ArrowDown size={11} aria-hidden="true" />
							</button>
						{/if}
						{#if onToggleHidden}
							<button
								type="button"
								aria-label={block.hidden ? 'Show block' : 'Hide block'}
								onclick={(e) => {
									e.stopPropagation();
									onToggleHidden(block.id);
								}}
								class="grid size-6 cursor-pointer place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--text)]"
							>
								{#if block.hidden}
									<EyeOff size={11} aria-hidden="true" />
								{:else}
									<Eye size={11} aria-hidden="true" />
								{/if}
							</button>
						{/if}
						{#if onDuplicateBlock}
							<button
								type="button"
								aria-label="Duplicate block"
								onclick={(e) => {
									e.stopPropagation();
									onDuplicateBlock(block.id);
								}}
								class="grid size-6 cursor-pointer place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--text)]"
							>
								<Copy size={11} aria-hidden="true" />
							</button>
						{/if}
						{#if onDeleteBlock}
							<button
								type="button"
								aria-label="Delete block"
								onclick={(e) => {
									e.stopPropagation();
									onDeleteBlock(block.id);
								}}
								class="grid size-6 cursor-pointer place-items-center rounded-full text-[var(--text-muted)] hover:bg-red-500/10 hover:text-red-600"
							>
								<Trash2 size={11} aria-hidden="true" />
							</button>
						{/if}
					</div>
				{/if}
			{/if}
			{#if block.type === 'header'}
				<SiteHeaderBar
					variant={block.variant}
					brandName={block.brandName || siteData.brand?.name || 'Noruj CMS'}
					logoUrl={block.logoUrl || siteData.brand?.logoUrl || ''}
					logoDarkUrl={block.logoUrl ? '' : (siteData.brand?.logoDarkUrl ?? '')}
					logoAlt={siteData.brand?.logoAlt || block.brandName || siteData.brand?.name || ''}
					logoMode={block.logoUrl ? 'both' : (siteData.brand?.logoMode ?? 'monogram')}
					logoVariant={siteData.brand?.logoVariant === 'f' ? 'f' : 'n'}
					logoTone={siteData.brand?.logoTone === 'dark' ? 'dark' : 'accent'}
					navItems={block.useSiteNav && siteData.navLinks && siteData.navLinks.length > 0 ? siteData.navLinks : block.navItems}
					currentPath={siteData.currentPath ?? '/'}
					secondaryLabel={block.secondaryLabel}
					secondaryHref={block.secondaryHref}
					primaryLabel={block.primaryLabel}
					primaryHref={block.primaryHref}
					showThemeToggle={block.showThemeToggle}
					showSearch={block.showSearch}
					sticky={block.sticky}
					showBackdrop={block.showBackdrop}
					showBorder={block.showBorder}
					{previewMode}
					onToggleTheme={siteData.onToggleTheme}
				/>
			{:else if block.type === 'footer'}
				<SiteFooterBar
					variant={block.variant}
					brandName={block.brandName || siteData.brand?.name || 'Your Brand'}
					logoUrl={siteData.brand?.logoUrl ?? ''}
					logoDarkUrl={siteData.brand?.logoDarkUrl ?? ''}
					logoAlt={siteData.brand?.logoAlt || block.brandName || siteData.brand?.name || ''}
					logoMode={siteData.brand?.logoMode ?? 'monogram'}
					logoVariant={siteData.brand?.logoVariant === 'f' ? 'f' : 'n'}
					logoTone={siteData.brand?.logoTone === 'dark' ? 'dark' : 'accent'}
					tagline={block.tagline || siteData.brand?.tagline || ''}
					copyright={block.copyright}
					rightNote={block.rightNote}
					showSocial={block.showSocial}
					showTopBorder={block.showTopBorder}
					showWatermark={block.showWatermark}
					socialItems={siteData.socialItems ?? []}
					columns={block.columns}
					flatLinks={siteData.navLinks ?? []}
					{previewMode}
				/>
			{:else if block.type === 'hero'}
				<div
					class={[
						'mx-auto w-full max-w-[var(--max-w,1200px)] px-5 sm:px-8',
						block.variant === 'split' && block.imageUrl
							? 'grid items-center gap-10 lg:grid-cols-12'
							: block.variant === 'minimal'
								? 'max-w-3xl text-left'
								: 'max-w-4xl text-center'
					]}
				>
					<div class={block.variant === 'split' && block.imageUrl ? 'lg:col-span-7' : ''}>
						{#if block.eyebrow || canInlineEdit}
							<p class="mb-4 inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
								<span class="size-1.5 rounded-full bg-[var(--accent)]" aria-hidden="true"></span>
								<InlineText
									value={block.eyebrow}
									editable={canInlineEdit}
									placeholder="Eyebrow"
									onCommit={(v) => patchBlock(block, { eyebrow: v })}
								/>
							</p>
						{/if}
						<h1
							class={[
								'font-serif text-4xl leading-[1.06] tracking-[-0.02em] text-[var(--text)] sm:text-5xl lg:text-6xl',
								block.variant === 'minimal' && 'sm:text-5xl'
							]}
						>
							<InlineText
								value={block.headline}
								editable={canInlineEdit}
								multiline
								placeholder="Add a headline…"
								onCommit={(v) => patchBlock(block, { headline: v })}
							/>
						</h1>
						{#if block.subtitle || canInlineEdit}
							<p
								class={[
									'mt-5 max-w-2xl text-[17px] leading-relaxed text-[var(--text-muted)]',
									block.variant === 'centered' && 'mx-auto'
								]}
							>
								<InlineText
									value={block.subtitle}
									editable={canInlineEdit}
									multiline
									placeholder="Add a supporting subtitle…"
									onCommit={(v) => patchBlock(block, { subtitle: v })}
								/>
							</p>
						{/if}
						{#if (block.primaryLabel && block.primaryHref) || (block.secondaryLabel && block.secondaryHref)}
							<div
								class={[
									'mt-8 flex flex-wrap items-center gap-3',
									block.variant === 'centered' && 'justify-center'
								]}
							>
								{#if block.primaryLabel && block.primaryHref}
									<a
										href={previewMode ? undefined : block.primaryHref}
										target={!previewMode && isExternalHref(block.primaryHref) ? '_blank' : undefined}
										rel={!previewMode && isExternalHref(block.primaryHref) ? 'noopener noreferrer' : undefined}
										class="inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-5 py-2.5 text-[14px] font-medium text-white transition-opacity hover:opacity-90"
									>
										<InlineText
											value={block.primaryLabel}
											editable={canInlineEdit}
											placeholder="Button"
											onCommit={(v) => patchBlock(block, { primaryLabel: v })}
										/>
										<ArrowRight size={15} aria-hidden="true" />
									</a>
								{/if}
								{#if block.secondaryLabel && block.secondaryHref}
									<a
										href={previewMode ? undefined : block.secondaryHref}
										target={!previewMode && isExternalHref(block.secondaryHref) ? '_blank' : undefined}
										rel={!previewMode && isExternalHref(block.secondaryHref) ? 'noopener noreferrer' : undefined}
										class="inline-flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-5 py-2.5 text-[14px] font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-alt)]"
									>
										<InlineText
											value={block.secondaryLabel}
											editable={canInlineEdit}
											placeholder="Secondary"
											onCommit={(v) => patchBlock(block, { secondaryLabel: v })}
										/>
									</a>
								{/if}
							</div>
						{/if}
					</div>
					{#if block.variant === 'split' && block.imageUrl}
						<div class="lg:col-span-5">
							<div class="overflow-hidden rounded-[var(--radius,16px)] border border-[var(--border)] bg-[var(--surface-alt)]">
								<img src={block.imageUrl} alt={block.imageAlt || block.headline} class="h-full w-full object-cover" loading="eager" />
							</div>
						</div>
					{/if}
				</div>

			{:else if block.type === 'rich_text'}
				<div
					class={[
						'mx-auto w-full px-5 sm:px-8',
						block.maxWidth === 'narrow'
							? 'max-w-2xl'
							: block.maxWidth === 'wide'
								? 'max-w-5xl'
								: 'max-w-3xl'
					]}
				>
					{#if block.heading || canInlineEdit}
						<h2 class="mb-5 font-serif text-3xl leading-tight tracking-tight text-[var(--text)] sm:text-4xl">
							<InlineText
								value={block.heading}
								editable={canInlineEdit}
								placeholder="Section heading"
								onCommit={(v) => patchBlock(block, { heading: v })}
							/>
						</h2>
					{/if}
					{#if canInlineEdit}
						<textarea
							value={block.body}
							rows={Math.max(4, block.body.split('\n').length + 1)}
							onclick={(e) => e.stopPropagation()}
							oninput={(e) => patchBlock(block, { body: e.currentTarget.value })}
							placeholder="Write Markdown body directly here…"
							class="w-full resize-y rounded-xl border border-transparent bg-transparent p-2 font-mono text-[14px] leading-relaxed text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] focus:border-[var(--accent)] focus:bg-[var(--surface)] focus:text-[var(--text)] focus:outline-none"
						></textarea>
					{:else}
						{@render markdownBody(block.body)}
					{/if}
				</div>

			{:else if block.type === 'features'}
				<div class="mx-auto w-full max-w-[var(--max-w,1200px)] px-5 sm:px-8">
					{#if block.eyebrow || block.heading || block.subtitle || canInlineEdit}
						<div class="mb-10 max-w-2xl">
							{#if block.eyebrow || canInlineEdit}
								<p class="mb-2 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--accent)]">
									<InlineText value={block.eyebrow} editable={canInlineEdit} placeholder="Eyebrow" onCommit={(v) => patchBlock(block, { eyebrow: v })} />
								</p>
							{/if}
							{#if block.heading || canInlineEdit}
								<h2 class="font-serif text-3xl leading-tight tracking-tight text-[var(--text)] sm:text-4xl">
									<InlineText value={block.heading} editable={canInlineEdit} placeholder="Heading" onCommit={(v) => patchBlock(block, { heading: v })} />
								</h2>
							{/if}
							{#if block.subtitle || canInlineEdit}
								<p class="mt-3 text-[16px] leading-relaxed text-[var(--text-muted)]">
									<InlineText value={block.subtitle} editable={canInlineEdit} multiline placeholder="Subtitle" onCommit={(v) => patchBlock(block, { subtitle: v })} />
								</p>
							{/if}
						</div>
					{/if}
					<div
						class={[
							'grid gap-5',
							block.columns === 2
								? 'sm:grid-cols-2'
								: block.columns === 4
									? 'sm:grid-cols-2 lg:grid-cols-4'
									: 'sm:grid-cols-2 lg:grid-cols-3'
						]}
					>
						{#each block.items as item (item.id)}
							{const Icon = $derived(ICON_MAP[item.icon as keyof typeof ICON_MAP] ?? Sparkles)}
							<article class="rounded-[var(--radius,16px)] border border-[var(--border)] bg-[var(--surface)] p-6">
								<div class="mb-4 inline-flex size-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
									<Icon size={18} aria-hidden="true" />
								</div>
								<h3 class="text-[16px] font-semibold tracking-tight text-[var(--text)]">
									<InlineText
										value={item.title}
										editable={canInlineEdit}
										placeholder="Feature title"
										onCommit={(v) => patchBlock(block, { items: block.items.map((x) => (x.id === item.id ? { ...x, title: v } : x)) })}
									/>
								</h3>
								{#if item.description || canInlineEdit}
									<p class="mt-2 text-[14px] leading-relaxed text-[var(--text-muted)]">
										<InlineText
											value={item.description}
											editable={canInlineEdit}
											multiline
											placeholder="Feature description"
											onCommit={(v) => patchBlock(block, { items: block.items.map((x) => (x.id === item.id ? { ...x, description: v } : x)) })}
										/>
									</p>
								{/if}
							</article>
						{/each}
					</div>
				</div>

			{:else if block.type === 'cards'}
				<div class="mx-auto w-full max-w-[var(--max-w,1200px)] px-5 sm:px-8">
					{#if block.eyebrow || block.heading || block.subtitle}
						<div class="mb-10 max-w-2xl">
							{#if block.eyebrow}
								<p class="mb-2 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--accent)]">
									{block.eyebrow}
								</p>
							{/if}
							{#if block.heading}
								<h2 class="font-serif text-3xl leading-tight tracking-tight text-[var(--text)] sm:text-4xl">
									{block.heading}
								</h2>
							{/if}
							{#if block.subtitle}
								<p class="mt-3 text-[16px] leading-relaxed text-[var(--text-muted)]">{block.subtitle}</p>
							{/if}
						</div>
					{/if}
					<div class={['grid gap-5', block.columns === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3']}>
						{#each block.items as item (item.id)}
							<article class="group flex flex-col justify-between rounded-[var(--radius,16px)] border border-[var(--border)] bg-[var(--surface)] p-6 transition-colors hover:border-[var(--border-strong)]">
								<div>
									{#if item.badge}
										<span class="mb-3 inline-flex rounded-full bg-[var(--surface-alt)] px-2.5 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--text-muted)]">
											{item.badge}
										</span>
									{/if}
									<h3 class="text-[17px] font-semibold tracking-tight text-[var(--text)]">{item.title}</h3>
									{#if item.description}
										<p class="mt-2 text-[14px] leading-relaxed text-[var(--text-muted)]">{item.description}</p>
									{/if}
								</div>
								{#if item.href}
									<a
										href={previewMode ? undefined : item.href}
										target={!previewMode && isExternalHref(item.href) ? '_blank' : undefined}
										rel={!previewMode && isExternalHref(item.href) ? 'noopener noreferrer' : undefined}
										class="mt-5 inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--accent)]"
									>
										<span>{item.linkLabel || 'Open'}</span>
										<ArrowUpRight size={14} class="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
									</a>
								{/if}
							</article>
						{/each}
					</div>
				</div>

			{:else if block.type === 'split'}
				<div class="mx-auto grid w-full max-w-[var(--max-w,1200px)] items-center gap-10 px-5 sm:px-8 lg:grid-cols-12">
					<div class={['lg:col-span-6', block.mediaPosition === 'left' && 'lg:order-2']}>
						{#if block.eyebrow || canInlineEdit}
							<p class="mb-2 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--accent)]">
								<InlineText value={block.eyebrow} editable={canInlineEdit} placeholder="Eyebrow" onCommit={(v) => patchBlock(block, { eyebrow: v })} />
							</p>
						{/if}
						<h2 class="font-serif text-3xl leading-tight tracking-tight text-[var(--text)] sm:text-4xl">
							<InlineText value={block.heading} editable={canInlineEdit} placeholder="Heading" onCommit={(v) => patchBlock(block, { heading: v })} />
						</h2>
						{#if canInlineEdit}
							<textarea
								value={block.body}
								rows={Math.max(3, block.body.split('\n').length + 1)}
								onclick={(e) => e.stopPropagation()}
								oninput={(e) => patchBlock(block, { body: e.currentTarget.value })}
								placeholder="Write split feature copy…"
								class="mt-4 w-full resize-y rounded-xl border border-transparent bg-transparent p-2 font-mono text-[13.5px] leading-relaxed text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] focus:border-[var(--accent)] focus:bg-[var(--surface)] focus:text-[var(--text)] focus:outline-none"
							></textarea>
						{:else if block.body}
							<div class="mt-4">{@render markdownBody(block.body)}</div>
						{/if}
						{#if block.ctaLabel && block.ctaHref}
							<a
								href={previewMode ? undefined : block.ctaHref}
								target={!previewMode && isExternalHref(block.ctaHref) ? '_blank' : undefined}
								rel={!previewMode && isExternalHref(block.ctaHref) ? 'noopener noreferrer' : undefined}
								class="mt-6 inline-flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-5 py-2.5 text-[14px] font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-alt)]"
							>
								<span>{block.ctaLabel}</span>
								<ArrowRight size={15} aria-hidden="true" />
							</a>
						{/if}
					</div>
					<div class={['lg:col-span-6', block.mediaPosition === 'left' && 'lg:order-1']}>
						{#if block.imageUrl}
							<div class="overflow-hidden rounded-[var(--radius,16px)] border border-[var(--border)] bg-[var(--surface-alt)]">
								<img src={block.imageUrl} alt={block.imageAlt || block.heading} class="aspect-[4/3] w-full object-cover" loading="lazy" />
							</div>
						{:else}
							<div class="flex aspect-[4/3] flex-col items-center justify-center gap-2 rounded-[var(--radius,16px)] border border-dashed border-[var(--border-strong)] bg-[var(--surface-alt)] text-[var(--text-muted)]">
								<ImageIcon size={24} aria-hidden="true" />
								<span class="text-[12px]">Add an image URL in the inspector</span>
							</div>
						{/if}
					</div>
				</div>

			{:else if block.type === 'cta'}
				<div class="mx-auto w-full max-w-[var(--max-w,1200px)] px-5 sm:px-8">
					<div
						class={[
							'rounded-[var(--radius,16px)] px-6 py-12 text-center sm:px-12 sm:py-16',
							block.style === 'accent'
								? 'bg-[var(--accent)] text-white'
								: block.style === 'outline'
									? 'border border-[var(--border-strong)] bg-transparent text-[var(--text)]'
									: 'border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]'
						]}
					>
						{#if block.eyebrow || canInlineEdit}
							<p
								class={[
									'mb-2 font-mono text-[11px] font-medium uppercase tracking-[0.12em]',
									block.style === 'accent' ? 'text-white/80' : 'text-[var(--accent)]'
								]}
							>
								<InlineText value={block.eyebrow} editable={canInlineEdit} placeholder="Eyebrow" onCommit={(v) => patchBlock(block, { eyebrow: v })} />
							</p>
						{/if}
						<h2 class="mx-auto max-w-2xl font-serif text-3xl leading-tight tracking-tight sm:text-4xl">
							<InlineText value={block.heading} editable={canInlineEdit} multiline placeholder="Call to action heading" onCommit={(v) => patchBlock(block, { heading: v })} />
						</h2>
						{#if block.body || canInlineEdit}
							<p
								class={[
									'mx-auto mt-3 max-w-xl text-[16px] leading-relaxed',
									block.style === 'accent' ? 'text-white/85' : 'text-[var(--text-muted)]'
								]}
							>
								<InlineText value={block.body} editable={canInlineEdit} multiline placeholder="Supporting copy" onCommit={(v) => patchBlock(block, { body: v })} />
							</p>
						{/if}
						<div class="mt-7 flex flex-wrap items-center justify-center gap-3">
							{#if block.primaryLabel && block.primaryHref}
								<a
									href={previewMode ? undefined : block.primaryHref}
									target={!previewMode && isExternalHref(block.primaryHref) ? '_blank' : undefined}
									rel={!previewMode && isExternalHref(block.primaryHref) ? 'noopener noreferrer' : undefined}
									class={[
										'inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-[14px] font-medium transition-opacity hover:opacity-90',
										block.style === 'accent'
											? 'bg-white text-[#161615]'
											: 'bg-[var(--accent)] text-white'
									]}
								>
									<span>{block.primaryLabel}</span>
									<ArrowRight size={15} aria-hidden="true" />
								</a>
							{/if}
							{#if block.secondaryLabel && block.secondaryHref}
								<a
									href={previewMode ? undefined : block.secondaryHref}
									target={!previewMode && isExternalHref(block.secondaryHref) ? '_blank' : undefined}
									rel={!previewMode && isExternalHref(block.secondaryHref) ? 'noopener noreferrer' : undefined}
									class={[
										'inline-flex items-center gap-2 rounded-full border px-5 py-2.5 text-[14px] font-medium transition-colors',
										block.style === 'accent'
											? 'border-white/35 text-white hover:bg-white/10'
											: 'border-[var(--border-strong)] text-[var(--text)] hover:bg-[var(--surface-alt)]'
									]}
								>
									<span>{block.secondaryLabel}</span>
								</a>
							{/if}
						</div>
					</div>
				</div>

			{:else if block.type === 'stats'}
				<div class="mx-auto w-full max-w-[var(--max-w,1200px)] px-5 sm:px-8">
					{#if block.heading}
						<p class="mb-6 text-center font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--text-muted)]">
							{block.heading}
						</p>
					{/if}
					<div class="grid gap-4 rounded-[var(--radius,16px)] border border-[var(--border)] bg-[var(--surface)] p-6 sm:grid-cols-2 lg:grid-cols-3">
						{#each block.items as item (item.id)}
							<div class="flex flex-col gap-1 px-2 py-1 text-center">
								<span class="font-serif text-4xl tracking-tight tabular-nums text-[var(--text)]">
									<InlineText value={item.value} editable={canInlineEdit} placeholder="100%" onCommit={(v) => patchBlock(block, { items: block.items.map((x) => (x.id === item.id ? { ...x, value: v } : x)) })} />
								</span>
								<span class="text-[13px] font-semibold text-[var(--text)]">
									<InlineText value={item.label} editable={canInlineEdit} placeholder="Label" onCommit={(v) => patchBlock(block, { items: block.items.map((x) => (x.id === item.id ? { ...x, label: v } : x)) })} />
								</span>
								{#if item.detail || canInlineEdit}
									<span class="font-mono text-[11px] text-[var(--text-muted)]">
										<InlineText value={item.detail} editable={canInlineEdit} placeholder="Detail" onCommit={(v) => patchBlock(block, { items: block.items.map((x) => (x.id === item.id ? { ...x, detail: v } : x)) })} />
									</span>
								{/if}
							</div>
						{/each}
					</div>
				</div>

			{:else if block.type === 'quote'}
				<div class="mx-auto w-full max-w-3xl px-5 sm:px-8">
					<figure
						class={[
							block.style === 'card'
								? 'rounded-[var(--radius,16px)] border border-[var(--border)] bg-[var(--surface)] p-8 sm:p-10'
								: 'border-l-2 border-[var(--accent)] pl-6 sm:pl-8'
						]}
					>
						<blockquote class="font-serif text-2xl leading-[1.35] italic tracking-tight text-[var(--text)] sm:text-3xl">
							“<InlineText value={block.text} editable={canInlineEdit} multiline placeholder="Write a pull quote…" onCommit={(v) => patchBlock(block, { text: v })} />”
						</blockquote>
						{#if block.author || block.role || canInlineEdit}
							<figcaption class="mt-4 flex flex-wrap items-center gap-2 text-[13px]">
								{#if block.author || canInlineEdit}
									<span class="font-semibold text-[var(--text)]">
										<InlineText value={block.author} editable={canInlineEdit} placeholder="Author" onCommit={(v) => patchBlock(block, { author: v })} />
									</span>
								{/if}
								{#if (block.author && block.role) || canInlineEdit}
									<span class="text-[var(--text-muted)]" aria-hidden="true">·</span>
								{/if}
								{#if block.role || canInlineEdit}
									<span class="font-mono text-[12px] text-[var(--text-muted)]">
										<InlineText value={block.role} editable={canInlineEdit} placeholder="Role" onCommit={(v) => patchBlock(block, { role: v })} />
									</span>
								{/if}
							</figcaption>
						{/if}
					</figure>
				</div>

			{:else if block.type === 'faq'}
				<div class="mx-auto w-full max-w-3xl px-5 sm:px-8">
					{#if block.eyebrow || block.heading}
						<div class="mb-8 text-center">
							{#if block.eyebrow}
								<p class="mb-2 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--accent)]">
									{block.eyebrow}
								</p>
							{/if}
							{#if block.heading}
								<h2 class="font-serif text-3xl leading-tight tracking-tight text-[var(--text)] sm:text-4xl">
									{block.heading}
								</h2>
							{/if}
						</div>
					{/if}
					<Accordion.Root type="multiple" class="divide-y divide-[var(--border)] rounded-[var(--radius,16px)] border border-[var(--border)] bg-[var(--surface)]">
						{#each block.items as item (item.id)}
							<Accordion.Item value={item.id} class="px-5">
								<Accordion.Header>
									<Accordion.Trigger class="group flex w-full items-center justify-between gap-4 py-4 text-left text-[15px] font-medium text-[var(--text)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]">
										<span>{item.question}</span>
										<ChevronDown
											size={16}
											class="shrink-0 text-[var(--text-muted)] transition-transform duration-200 group-data-[state=open]:rotate-180"
											aria-hidden="true"
										/>
									</Accordion.Trigger>
								</Accordion.Header>
								<Accordion.Content class="pb-4 text-[14px] leading-relaxed text-[var(--text-muted)]">
									{item.answer}
								</Accordion.Content>
							</Accordion.Item>
						{/each}
					</Accordion.Root>
				</div>

			{:else if block.type === 'pricing'}
				<div class="mx-auto w-full max-w-[var(--max-w,1200px)] px-5 sm:px-8">
					{#if block.eyebrow || block.heading || block.subtitle}
						<div class="mx-auto mb-10 max-w-2xl text-center">
							{#if block.eyebrow}
								<p class="mb-2 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--accent)]">
									{block.eyebrow}
								</p>
							{/if}
							{#if block.heading}
								<h2 class="font-serif text-3xl leading-tight tracking-tight text-[var(--text)] sm:text-4xl">
									{block.heading}
								</h2>
							{/if}
							{#if block.subtitle}
								<p class="mt-3 text-[16px] leading-relaxed text-[var(--text-muted)]">{block.subtitle}</p>
							{/if}
						</div>
					{/if}
					<div class={['grid gap-5', block.columns === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3']}>
						{#each block.items as tier (tier.id)}
							<article
								class={[
									'flex flex-col rounded-[var(--radius,16px)] border p-6 transition-colors',
									tier.highlighted
										? 'border-[var(--accent)] bg-[var(--surface)] shadow-md ring-1 ring-[var(--accent)]/25'
										: 'border-[var(--border)] bg-[var(--surface)]'
								]}
							>
								<div class="flex items-start justify-between gap-2">
									<h3 class="text-[18px] font-semibold tracking-tight text-[var(--text)]">
										<InlineText value={tier.name} editable={canInlineEdit} placeholder="Plan" onCommit={(v) => patchBlock(block, { items: block.items.map((x) => (x.id === tier.id ? { ...x, name: v } : x)) })} />
									</h3>
									{#if tier.badge || canInlineEdit}
										<span class="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-[var(--accent)]">
											<InlineText value={tier.badge} editable={canInlineEdit} placeholder="Badge" onCommit={(v) => patchBlock(block, { items: block.items.map((x) => (x.id === tier.id ? { ...x, badge: v } : x)) })} />
										</span>
									{/if}
								</div>
								<div class="mt-4 flex items-baseline gap-1">
									<span class="font-serif text-4xl tracking-tight tabular-nums text-[var(--text)]">
										<InlineText value={tier.price} editable={canInlineEdit} placeholder="$0" onCommit={(v) => patchBlock(block, { items: block.items.map((x) => (x.id === tier.id ? { ...x, price: v } : x)) })} />
									</span>
									{#if tier.period || canInlineEdit}
										<span class="text-sm text-[var(--text-muted)]">
											<InlineText value={tier.period} editable={canInlineEdit} placeholder="/mo" onCommit={(v) => patchBlock(block, { items: block.items.map((x) => (x.id === tier.id ? { ...x, period: v } : x)) })} />
										</span>
									{/if}
								</div>
								{#if tier.description || canInlineEdit}
									<p class="mt-2 text-[14px] leading-relaxed text-[var(--text-muted)]">
										<InlineText value={tier.description} editable={canInlineEdit} multiline placeholder="Plan summary" onCommit={(v) => patchBlock(block, { items: block.items.map((x) => (x.id === tier.id ? { ...x, description: v } : x)) })} />
									</p>
								{/if}
								{#if tier.features.length > 0}
									<ul class="mt-5 flex-1 space-y-2.5 border-t border-[var(--border)] pt-5">
										{#each tier.features as feat, fi (fi)}
											<li class="flex items-start gap-2 text-[13.5px] text-[var(--text)]">
												<Check size={15} class="mt-0.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
												<span>{feat}</span>
											</li>
										{/each}
									</ul>
								{/if}
								{#if tier.ctaLabel && tier.ctaHref}
									<a
										href={previewMode ? undefined : tier.ctaHref}
										target={!previewMode && isExternalHref(tier.ctaHref) ? '_blank' : undefined}
										rel={!previewMode && isExternalHref(tier.ctaHref) ? 'noopener noreferrer' : undefined}
										class={[
											'mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full px-4 py-2.5 text-[14px] font-medium transition-opacity hover:opacity-90',
											tier.highlighted
												? 'bg-[var(--accent)] text-white'
												: 'border border-[var(--border-strong)] bg-[var(--surface-alt)] text-[var(--text)]'
										]}
									>
										<span>{tier.ctaLabel}</span>
									</a>
								{/if}
							</article>
						{/each}
					</div>
				</div>

			{:else if block.type === 'testimonials'}
				<div class="mx-auto w-full max-w-[var(--max-w,1200px)] px-5 sm:px-8">
					{#if block.eyebrow || block.heading}
						<div class="mb-10 max-w-2xl">
							{#if block.eyebrow}
								<p class="mb-2 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--accent)]">
									{block.eyebrow}
								</p>
							{/if}
							{#if block.heading}
								<h2 class="font-serif text-3xl leading-tight tracking-tight text-[var(--text)] sm:text-4xl">
									{block.heading}
								</h2>
							{/if}
						</div>
					{/if}
					<div class={['grid gap-5', block.columns === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3']}>
						{#each block.items as item (item.id)}
							<figure class="flex flex-col justify-between rounded-[var(--radius,16px)] border border-[var(--border)] bg-[var(--surface)] p-6">
								<blockquote class="text-[15px] leading-relaxed text-[var(--text)]">
									“<InlineText value={item.quote} editable={canInlineEdit} multiline placeholder="Customer quote…" onCommit={(v) => patchBlock(block, { items: block.items.map((x) => (x.id === item.id ? { ...x, quote: v } : x)) })} />”
								</blockquote>
								<figcaption class="mt-5 flex items-center gap-3 border-t border-[var(--border)] pt-4">
									{#if item.avatarUrl}
										<img src={item.avatarUrl} alt={item.author} class="size-9 rounded-full object-cover" loading="lazy" />
									{:else}
										<div class="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] font-mono text-xs font-semibold text-[var(--accent)]">
											{(item.author || '?').slice(0, 1).toUpperCase()}
										</div>
									{/if}
									<div class="min-w-0">
										<span class="block truncate text-[13.5px] font-semibold text-[var(--text)]">
											<InlineText value={item.author} editable={canInlineEdit} placeholder="Author" onCommit={(v) => patchBlock(block, { items: block.items.map((x) => (x.id === item.id ? { ...x, author: v } : x)) })} />
										</span>
										{#if item.role || canInlineEdit}
											<span class="block truncate font-mono text-[11px] text-[var(--text-muted)]">
												<InlineText value={item.role} editable={canInlineEdit} placeholder="Role" onCommit={(v) => patchBlock(block, { items: block.items.map((x) => (x.id === item.id ? { ...x, role: v } : x)) })} />
											</span>
										{/if}
									</div>
								</figcaption>
							</figure>
						{/each}
					</div>
				</div>

			{:else if block.type === 'logo_cloud'}
				<div class="mx-auto w-full max-w-[var(--max-w,1200px)] px-5 sm:px-8 text-center">
					{#if block.label || canInlineEdit}
						<p class="mb-6 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--text-muted)]">
							<InlineText value={block.label} editable={canInlineEdit} placeholder="Trusted by…" onCommit={(v) => patchBlock(block, { label: v })} />
						</p>
					{/if}
					<div class="flex flex-wrap items-center justify-center gap-x-10 gap-y-5">
						{#each block.items as logo (logo.id)}
							{#if logo.href && !previewMode}
								<a
									href={logo.href}
									target={isExternalHref(logo.href) ? '_blank' : undefined}
									rel={isExternalHref(logo.href) ? 'noopener noreferrer' : undefined}
									class="opacity-70 transition-opacity hover:opacity-100"
								>
									{#if logo.imageUrl}
										<img src={logo.imageUrl} alt={logo.name} class="h-7 w-auto object-contain" loading="lazy" />
									{:else}
										<span class="font-serif text-xl tracking-tight text-[var(--text)]">{logo.name}</span>
									{/if}
								</a>
							{:else}
								<span class="opacity-75">
									{#if logo.imageUrl}
										<img src={logo.imageUrl} alt={logo.name} class="h-7 w-auto object-contain" loading="lazy" />
									{:else}
										<span class="font-serif text-xl tracking-tight text-[var(--text)]">{logo.name}</span>
									{/if}
								</span>
							{/if}
						{/each}
					</div>
				</div>

			{:else if block.type === 'gallery'}
				<div class="mx-auto w-full max-w-[var(--max-w,1200px)] px-5 sm:px-8">
					{#if block.eyebrow || block.heading}
						<div class="mb-8 max-w-2xl">
							{#if block.eyebrow}
								<p class="mb-2 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--accent)]">
									{block.eyebrow}
								</p>
							{/if}
							{#if block.heading}
								<h2 class="font-serif text-3xl leading-tight tracking-tight text-[var(--text)] sm:text-4xl">
									{block.heading}
								</h2>
							{/if}
						</div>
					{/if}
					<div
						class={[
							'grid gap-4',
							block.columns === 2
								? 'sm:grid-cols-2'
								: block.columns === 4
									? 'sm:grid-cols-2 lg:grid-cols-4'
									: 'sm:grid-cols-2 lg:grid-cols-3'
						]}
					>
						{#each block.items as item (item.id)}
							<figure class="overflow-hidden">
								<div
									class={[
										'overflow-hidden rounded-[var(--radius,16px)] border border-[var(--border)] bg-[var(--surface-alt)]',
										block.aspect === '16/9'
											? 'aspect-video'
											: block.aspect === '1/1'
												? 'aspect-square'
												: 'aspect-[4/3]'
									]}
								>
									{#if item.imageUrl}
										<img src={item.imageUrl} alt={item.alt} class="h-full w-full object-cover" loading="lazy" />
									{:else}
										<div class="flex h-full w-full flex-col items-center justify-center gap-1.5 text-[var(--text-muted)]">
											<ImageIcon size={20} aria-hidden="true" />
											<span class="text-[11px]">Add image URL</span>
										</div>
									{/if}
								</div>
								{#if item.caption}
									<figcaption class="mt-2 font-mono text-[11px] text-[var(--text-muted)]">{item.caption}</figcaption>
								{/if}
							</figure>
						{/each}
					</div>
				</div>

			{:else if block.type === 'timeline'}
				<div class="mx-auto w-full max-w-4xl px-5 sm:px-8">
					{#if block.eyebrow || block.heading || block.subtitle}
						<div class="mb-10 max-w-2xl">
							{#if block.eyebrow}
								<p class="mb-2 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--accent)]">
									{block.eyebrow}
								</p>
							{/if}
							{#if block.heading}
								<h2 class="font-serif text-3xl leading-tight tracking-tight text-[var(--text)] sm:text-4xl">
									{block.heading}
								</h2>
							{/if}
							{#if block.subtitle}
								<p class="mt-3 text-[16px] leading-relaxed text-[var(--text-muted)]">{block.subtitle}</p>
							{/if}
						</div>
					{/if}
					<ol class="relative space-y-6 border-l border-[var(--border-strong)] pl-7">
						{#each block.items as step (step.id)}
							<li class="relative">
								<span class="absolute -left-[33px] top-1.5 size-2.5 rounded-full bg-[var(--accent)] ring-4 ring-[var(--bg)]" aria-hidden="true"></span>
								{#if step.label || canInlineEdit}
									<span class="font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--accent)]">
										<InlineText value={step.label} editable={canInlineEdit} placeholder="Step" onCommit={(v) => patchBlock(block, { items: block.items.map((x) => (x.id === step.id ? { ...x, label: v } : x)) })} />
									</span>
								{/if}
								<h3 class="mt-0.5 text-[18px] font-semibold tracking-tight text-[var(--text)]">
									<InlineText value={step.title} editable={canInlineEdit} placeholder="Milestone" onCommit={(v) => patchBlock(block, { items: block.items.map((x) => (x.id === step.id ? { ...x, title: v } : x)) })} />
								</h3>
								{#if step.description || canInlineEdit}
									<p class="mt-1.5 text-[14.5px] leading-relaxed text-[var(--text-muted)]">
										<InlineText value={step.description} editable={canInlineEdit} multiline placeholder="Description" onCommit={(v) => patchBlock(block, { items: block.items.map((x) => (x.id === step.id ? { ...x, description: v } : x)) })} />
									</p>
								{/if}
							</li>
						{/each}
					</ol>
				</div>

			{:else if block.type === 'media'}
				<div
					class={[
						'mx-auto w-full px-5 sm:px-8',
						block.width === 'normal'
							? 'max-w-3xl'
							: block.width === 'full'
								? 'max-w-none'
								: 'max-w-[var(--max-w,1200px)]'
					]}
				>
					<figure>
						{#if block.imageUrl}
							<div class="overflow-hidden rounded-[var(--radius,16px)] border border-[var(--border)] bg-[var(--surface-alt)]">
								<img
									src={block.imageUrl}
									alt={block.alt}
									class={[
										'w-full object-cover',
										block.aspect === '16/9'
											? 'aspect-video'
											: block.aspect === '4/3'
												? 'aspect-[4/3]'
												: 'h-auto'
									]}
									loading="lazy"
								/>
							</div>
						{:else}
							<div class="flex aspect-video flex-col items-center justify-center gap-2 rounded-[var(--radius,16px)] border border-dashed border-[var(--border-strong)] bg-[var(--surface-alt)] text-[var(--text-muted)]">
								<ImageIcon size={24} aria-hidden="true" />
								<span class="text-[12px]">Add an image URL in the inspector</span>
							</div>
						{/if}
						{#if block.caption}
							<figcaption class="mt-2.5 text-center font-mono text-[12px] text-[var(--text-muted)]">
								{block.caption}
							</figcaption>
						{/if}
					</figure>
				</div>

			{:else if block.type === 'embed'}
				<div class="mx-auto w-full max-w-4xl px-5 sm:px-8">
					<figure>
						{#if block.youtubeId}
							<div class="aspect-video overflow-hidden rounded-[var(--radius,16px)] border border-[var(--border)] bg-black">
								<iframe
									src={`https://www.youtube-nocookie.com/embed/${block.youtubeId}`}
									title={block.title || 'Embedded video'}
									class="h-full w-full"
									loading="lazy"
									allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
									allowfullscreen
								></iframe>
							</div>
						{:else}
							<div class="flex aspect-video flex-col items-center justify-center gap-2 rounded-[var(--radius,16px)] border border-dashed border-[var(--border-strong)] bg-[var(--surface-alt)] text-[var(--text-muted)]">
								<Play size={24} aria-hidden="true" />
								<span class="text-[12px]">Paste a YouTube URL or 11-character ID in the inspector</span>
							</div>
						{/if}
						{#if block.caption}
							<figcaption class="mt-2.5 text-center font-mono text-[12px] text-[var(--text-muted)]">
								{block.caption}
							</figcaption>
						{/if}
					</figure>
				</div>

			{:else if block.type === 'spacer'}
				<div
					class={[
						'mx-auto flex w-full max-w-[var(--max-w,1200px)] items-center px-5 sm:px-8',
						block.size === 'sm' ? 'h-6' : block.size === 'lg' ? 'h-20' : 'h-12'
					]}
				>
					{#if block.showDivider}
						<hr class="w-full border-t border-[var(--border)]" />
					{/if}
				</div>

			{:else if block.type === 'form'}
				<div class="mx-auto w-full max-w-[var(--max-w,1200px)] px-5 sm:px-8">
					<FormRenderer
						form={siteData.forms?.[block.formSlug] ?? null}
						formSlug={block.formSlug}
						heading={block.heading}
						subheading={block.subheading}
						layout={block.layout}
						submitLabelOverride={block.submitLabel}
						{previewMode}
					/>
				</div>

			{:else if block.type === 'custom'}
				<div class="mx-auto w-full max-w-[var(--max-w,1200px)]">
					<CustomBlockRenderer nodes={block.nodes} {siteData} {previewMode} />
				</div>
			{/if}
		</section>
		</div>
	{/each}
	{#if previewMode && (onInsertAt || onDropNewBlock || onDropNewPreset || onReorderBlock)}
		<div
			role="region"
			aria-label="Drop or append block at bottom"
			ondragover={(e) => handleZoneDragOver(e, visibleBlocks.length)}
			ondragleave={() => {
				if (activeDropIndex === visibleBlocks.length) activeDropIndex = null;
			}}
			ondrop={(e) => handleZoneDrop(e, visibleBlocks.length)}
			class={[
				'group/insert relative flex items-center justify-center transition-all',
				activeDropIndex === visibleBlocks.length ? 'h-12' : isDraggingSomething ? 'h-10' : 'h-8'
			]}
		>
			<div
				class={[
					'w-full rounded-full transition-all',
					activeDropIndex === visibleBlocks.length
						? 'h-1 bg-[var(--accent)] shadow-[0_0_0_3px_var(--accent-soft)]'
						: isDraggingSomething
							? 'h-0.5 bg-[var(--accent)]/35'
							: 'h-px bg-[var(--border)]/60 group-hover/insert:bg-[var(--accent)]/40'
				]}
			></div>
			{#if activeDropIndex === visibleBlocks.length}
				<span class="pointer-events-none absolute rounded-full bg-[var(--accent)] px-3 py-0.5 text-[10.5px] font-semibold text-white shadow-sm">
					Drop section here
				</span>
			{:else if onInsertAt}
				<button
					type="button"
					onclick={(e) => {
						e.stopPropagation();
						onInsertAt(visibleBlocks.length);
					}}
					aria-label="Append block at bottom"
					class="absolute inline-flex h-6 cursor-pointer items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--text-muted)] shadow-xs transition-all hover:border-[var(--accent)] hover:bg-[var(--accent)] hover:text-white"
				>
					<Plus size={11} aria-hidden="true" />
					<span>Add section</span>
				</button>
			{/if}
		</div>
	{/if}
</div>
