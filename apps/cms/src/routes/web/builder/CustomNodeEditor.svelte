<script lang="ts">
	import {
		ArrowDown,
		ArrowUp,
		Copy,
		Plus,
		Trash2
	} from '@lucide/svelte';
	import type {
		CustomButtonVariant,
		CustomColor,
		CustomFontFamily,
		CustomFontSize,
		CustomHoverEffect,
		CustomNode,
		CustomNodeProps,
		CustomNodeStyle,
		CustomNodeType,
		CustomRadius,
		CustomShadow,
		CustomSpace,
		CustomSurface,
		CustomTextAlign
	} from '#ui/custom-blocks.js';
	import Switch from '#lib/components/ui/Switch.svelte';
	import { inputClass, labelClass, monoInputClass } from '../content-editor/styles.js';
	import {
		appendCustomNode,
		createDefaultCustomNode,
		deleteCustomNodeById,
		duplicateCustomNodeById,
		findCustomNode,
		isContainerNode,
		moveCustomNodeById,
		updateCustomNodeProps,
		updateCustomNodeStyle
	} from './custom-node-ops.js';

	interface Props {
		nodes: CustomNode[];
		selectedNodeId?: string | null;
		onSelectNode?: (nodeId: string | null) => void;
		onChange: (nodes: CustomNode[]) => void;
	}

	let {
		nodes,
		selectedNodeId = null,
		onSelectNode,
		onChange
	}: Props = $props();

	let localSelectedId = $state<string | null>(null);
	let addType = $state<CustomNodeType>('text');

	const activeNodeId = $derived.by(() => {
		const candidate = selectedNodeId ?? localSelectedId;
		if (candidate && findCustomNode(nodes, candidate)) return candidate;
		return nodes[0]?.id ?? null;
	});

	const activeNode = $derived(activeNodeId ? findCustomNode(nodes, activeNodeId) : null);

	function selectNode(id: string | null) {
		localSelectedId = id;
		onSelectNode?.(id);
	}

	function patchProps(partial: Partial<CustomNodeProps>) {
		if (!activeNodeId) return;
		onChange(updateCustomNodeProps(nodes, activeNodeId, partial));
	}

	function patchStyle(partial: Partial<CustomNodeStyle>) {
		if (!activeNodeId) return;
		onChange(updateCustomNodeStyle(nodes, activeNodeId, partial));
	}

	function handleAdd(parentId: string | null) {
		const created = createDefaultCustomNode(addType);
		onChange(appendCustomNode(nodes, parentId, created));
		selectNode(created.id);
	}

	function handleDelete(id: string) {
		const next = deleteCustomNodeById(nodes, id);
		onChange(next);
		if (activeNodeId === id) {
			selectNode(next[0]?.id ?? null);
		}
	}

	function handleDuplicate(id: string) {
		const res = duplicateCustomNodeById(nodes, id);
		onChange(res.nodes);
		if (res.createdId) selectNode(res.createdId);
	}

	function handleMove(id: string, dir: -1 | 1) {
		onChange(moveCustomNodeById(nodes, id, dir));
	}

	function nodePreview(node: CustomNode): string {
		const p = node.props ?? {};
		const raw =
			(typeof p.text === 'string' && p.text) ||
			(typeof p.label === 'string' && p.label) ||
			(typeof p.title === 'string' && p.title) ||
			(typeof p.value === 'string' && p.value) ||
			(typeof p.href === 'string' && p.href) ||
			'';
		const cleaned = raw.replace(/\s+/g, ' ').trim();
		return cleaned.length > 28 ? `${cleaned.slice(0, 27)}…` : cleaned;
	}

	const addableTypes: Array<{ value: CustomNodeType; label: string }> = [
		{ value: 'section', label: 'Section' },
		{ value: 'stack', label: 'Stack' },
		{ value: 'grid', label: 'Grid' },
		{ value: 'card', label: 'Card' },
		{ value: 'heading', label: 'Heading' },
		{ value: 'text', label: 'Text' },
		{ value: 'eyebrow', label: 'Eyebrow' },
		{ value: 'badge', label: 'Badge' },
		{ value: 'button', label: 'Button' },
		{ value: 'link', label: 'Link' },
		{ value: 'image', label: 'Image' },
		{ value: 'stat', label: 'Stat' },
		{ value: 'quote', label: 'Quote' },
		{ value: 'videos_feed', label: 'Videos Feed' },
		{ value: 'entries_feed', label: 'Entries Feed' },
		{ value: 'nav', label: 'Nav' },
		{ value: 'brand', label: 'Brand' },
		{ value: 'social_links', label: 'Social Links' },
		{ value: 'divider', label: 'Divider' },
		{ value: 'spacer', label: 'Spacer' }
	];

	const spaceOptions: CustomSpace[] = ['none', 'xs', 'sm', 'md', 'lg', 'xl'];
	const surfaceOptions: CustomSurface[] = ['none', 'default', 'muted', 'elevated', 'accent', 'outline'];
	const radiusOptions: CustomRadius[] = ['none', 'sm', 'md', 'lg', 'full'];
	const fontSizeOptions: CustomFontSize[] = ['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', 'display'];
	const shadowOptions: CustomShadow[] = ['none', 'sm', 'md', 'lg'];
	const hoverOptions: CustomHoverEffect[] = ['none', 'lift', 'border', 'glow'];
	const colorOptions: CustomColor[] = ['default', 'muted', 'accent', 'inverse'];
	const fontFamilyOptions: CustomFontFamily[] = ['sans', 'serif', 'mono'];
	const textAlignOptions: CustomTextAlign[] = ['left', 'center', 'right'];
	const buttonVariants: CustomButtonVariant[] = ['primary', 'secondary', 'outline', 'ghost'];

	const selectClass =
		'w-full rounded-lg border border-border bg-surface px-2 py-1.5 text-[11px] text-text outline-none focus:border-accent';
</script>

<div class="space-y-3">
	<!-- Node Tree -->
	<div class="rounded-xl border border-border bg-surface-alt/35 p-2">
		<div class="mb-1.5 flex items-center justify-between gap-2 px-1">
			<span class="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
				Elements
			</span>
			<div class="flex items-center gap-1">
				<select bind:value={addType} aria-label="Element type to add" class="rounded-md border border-border bg-surface px-1.5 py-0.5 text-[10px] text-text">
					{#each addableTypes as opt (opt.value)}
						<option value={opt.value}>{opt.label}</option>
					{/each}
				</select>
				<button
					type="button"
					onclick={() => handleAdd(activeNode && isContainerNode(activeNode.type) ? activeNode.id : null)}
					title={activeNode && isContainerNode(activeNode.type) ? `Add inside ${activeNode.type}` : 'Add root element'}
					class="inline-flex cursor-pointer items-center gap-0.5 rounded-md border border-border bg-surface px-1.5 py-0.5 text-[10px] font-medium text-text hover:border-accent hover:text-accent"
				>
					<Plus size={10} /> Add
				</button>
			</div>
		</div>

		{#if nodes.length === 0}
			<p class="py-4 text-center text-[11px] text-muted">No elements yet. Choose a type and click Add.</p>
		{:else}
			{#snippet renderTree(items: CustomNode[], depth: number)}
				<ul class={['space-y-0.5', depth > 0 && 'ml-3 border-l border-border/70 pl-1.5']}>
					{#each items as node, idx (node.id)}
						{const isSelected = $derived(activeNodeId === node.id)}
						<li>
							<div
								class={[
									'group flex items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] transition-colors',
									isSelected ? 'bg-accent/12 text-accent' : 'text-text hover:bg-surface'
								]}
							>
								<button
									type="button"
									onclick={() => selectNode(node.id)}
									class="min-w-0 flex-1 cursor-pointer truncate text-left"
								>
									<span class="font-semibold capitalize">{node.type.replaceAll('_', ' ')}</span>
									{#if nodePreview(node)}
										<span class="ml-1 text-[10px] text-muted">{nodePreview(node)}</span>
									{/if}
								</button>
								<div class="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
									<button type="button" aria-label="Move up" disabled={idx === 0} onclick={() => handleMove(node.id, -1)} class="cursor-pointer rounded p-0.5 text-muted hover:text-text disabled:opacity-30">
										<ArrowUp size={10} />
									</button>
									<button type="button" aria-label="Move down" disabled={idx === items.length - 1} onclick={() => handleMove(node.id, 1)} class="cursor-pointer rounded p-0.5 text-muted hover:text-text disabled:opacity-30">
										<ArrowDown size={10} />
									</button>
									<button type="button" aria-label="Duplicate element" onclick={() => handleDuplicate(node.id)} class="cursor-pointer rounded p-0.5 text-muted hover:text-text">
										<Copy size={10} />
									</button>
									<button type="button" aria-label="Delete element" onclick={() => handleDelete(node.id)} class="cursor-pointer rounded p-0.5 text-muted hover:bg-red-500/10 hover:text-red-600">
										<Trash2 size={10} />
									</button>
								</div>
							</div>
							{#if node.children?.length}
								{@render renderTree(node.children, depth + 1)}
							{/if}
						</li>
					{/each}
				</ul>
			{/snippet}
			{@render renderTree(nodes, 0)}
		{/if}
	</div>

	<!-- Visual Inspector for Selected Node -->
	{#if activeNode}
		{const props = $derived(activeNode.props ?? {})}
		{const style = $derived(activeNode.style ?? {})}
		<div class="space-y-3 rounded-xl border border-border bg-surface p-3">
			<div class="flex items-center justify-between gap-2 border-b border-border pb-2">
				<div>
					<span class="text-xs font-semibold capitalize text-text">{activeNode.type.replaceAll('_', ' ')}</span>
					<span class="ml-1.5 font-mono text-[10px] text-muted">{activeNode.id}</span>
				</div>
				<button
					type="button"
					onclick={() => handleDelete(activeNode.id)}
					class="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-red-600 hover:bg-red-500/10"
				>
					<Trash2 size={10} /> Delete
				</button>
			</div>

			<!-- Content Props -->
			{#if ['heading', 'text', 'eyebrow', 'badge', 'button', 'link', 'quote'].includes(activeNode.type)}
				<div class="space-y-1">
					<label for="cn-text" class={labelClass}>Text</label>
					<textarea id="cn-text" rows={activeNode.type === 'text' || activeNode.type === 'quote' ? 3 : 2} value={props.text ?? ''} oninput={(e) => patchProps({ text: e.currentTarget.value })} class={[inputClass, 'resize-y']}></textarea>
				</div>
			{/if}

			{#if activeNode.type === 'heading'}
				<div class="space-y-1">
					<label for="cn-level" class={labelClass}>Heading level</label>
					<select id="cn-level" value={String(props.level ?? 2)} onchange={(e) => patchProps({ level: Number(e.currentTarget.value) as 1 | 2 | 3 | 4 })} class={selectClass}>
						<option value="1">H1</option>
						<option value="2">H2</option>
						<option value="3">H3</option>
						<option value="4">H4</option>
					</select>
				</div>
			{/if}

			{#if activeNode.type === 'quote'}
				<div class="space-y-1">
					<label for="cn-attr" class={labelClass}>Attribution</label>
					<input id="cn-attr" type="text" value={props.attribution ?? ''} oninput={(e) => patchProps({ attribution: e.currentTarget.value })} class={inputClass} />
				</div>
			{/if}

			{#if activeNode.type === 'button' || activeNode.type === 'link'}
				<div class="grid gap-2 sm:grid-cols-2">
					<div class="space-y-1">
						<label for="cn-href" class={labelClass}>Link URL</label>
						<input id="cn-href" type="text" value={props.href ?? ''} oninput={(e) => patchProps({ href: e.currentTarget.value })} placeholder="/studio" class={monoInputClass} />
					</div>
					<div class="space-y-1">
						<label for="cn-target" class={labelClass}>Target</label>
						<select id="cn-target" value={props.target ?? '_self'} onchange={(e) => patchProps({ target: e.currentTarget.value as '_self' | '_blank' })} class={selectClass}>
							<option value="_self">Same tab</option>
							<option value="_blank">New tab</option>
						</select>
					</div>
				</div>
				{#if activeNode.type === 'button'}
					<div class="space-y-1">
						<label for="cn-variant" class={labelClass}>Variant</label>
						<select id="cn-variant" value={props.variant ?? 'primary'} onchange={(e) => patchProps({ variant: e.currentTarget.value as CustomButtonVariant })} class={selectClass}>
							{#each buttonVariants as v (v)}
								<option value={v}>{v}</option>
							{/each}
						</select>
					</div>
				{/if}
			{/if}

			{#if activeNode.type === 'image'}
				<div class="space-y-2">
					<div class="space-y-1">
						<label for="cn-src" class={labelClass}>Image URL</label>
						<input id="cn-src" type="text" value={props.src ?? ''} oninput={(e) => patchProps({ src: e.currentTarget.value })} class={monoInputClass} />
					</div>
					<div class="space-y-1">
						<label for="cn-alt" class={labelClass}>Alt text</label>
						<input id="cn-alt" type="text" value={props.alt ?? ''} oninput={(e) => patchProps({ alt: e.currentTarget.value })} class={inputClass} />
					</div>
					<div class="space-y-1">
						<label for="cn-caption" class={labelClass}>Caption</label>
						<input id="cn-caption" type="text" value={props.caption ?? ''} oninput={(e) => patchProps({ caption: e.currentTarget.value })} class={inputClass} />
					</div>
				</div>
			{/if}

			{#if activeNode.type === 'stat'}
				<div class="grid gap-2 sm:grid-cols-2">
					<div class="space-y-1">
						<label for="cn-value" class={labelClass}>Value</label>
						<input id="cn-value" type="text" value={props.value ?? ''} oninput={(e) => patchProps({ value: e.currentTarget.value })} class={inputClass} />
					</div>
					<div class="space-y-1">
						<label for="cn-label" class={labelClass}>Label</label>
						<input id="cn-label" type="text" value={props.label ?? ''} oninput={(e) => patchProps({ label: e.currentTarget.value })} class={inputClass} />
					</div>
				</div>
				<div class="space-y-1">
					<label for="cn-detail" class={labelClass}>Detail</label>
					<input id="cn-detail" type="text" value={props.detail ?? ''} oninput={(e) => patchProps({ detail: e.currentTarget.value })} class={inputClass} />
				</div>
			{/if}

			{#if activeNode.type === 'embed'}
				<div class="space-y-2">
					<div class="space-y-1">
						<label for="cn-yt-url" class={labelClass}>YouTube URL</label>
						<input id="cn-yt-url" type="text" value={props.youtubeUrl ?? ''} oninput={(e) => patchProps({ youtubeUrl: e.currentTarget.value })} class={monoInputClass} />
					</div>
					<div class="space-y-1">
						<label for="cn-yt-title" class={labelClass}>Title</label>
						<input id="cn-yt-title" type="text" value={props.title ?? ''} oninput={(e) => patchProps({ title: e.currentTarget.value })} class={inputClass} />
					</div>
				</div>
			{/if}

			{#if activeNode.type === 'videos_feed'}
				<div class="grid gap-2 sm:grid-cols-2">
					<div class="space-y-1">
						<label for="cn-vsrc" class={labelClass}>Source</label>
						<select id="cn-vsrc" value={props.source ?? 'videos'} onchange={(e) => patchProps({ source: e.currentTarget.value as 'videos' | 'shorts' | 'playlists' | 'all' })} class={selectClass}>
							<option value="videos">Videos</option>
							<option value="shorts">Shorts</option>
							<option value="playlists">Playlists</option>
							<option value="all">All</option>
						</select>
					</div>
					<div class="space-y-1">
						<label for="cn-vsort" class={labelClass}>Sort</label>
						<select id="cn-vsort" value={props.sort ?? 'latest'} onchange={(e) => patchProps({ sort: e.currentTarget.value as 'latest' | 'popular' })} class={selectClass}>
							<option value="latest">Latest</option>
							<option value="popular">Popular</option>
						</select>
					</div>
					<div class="space-y-1">
						<label for="cn-vlimit" class={labelClass}>Limit</label>
						<input id="cn-vlimit" type="number" min="1" max="50" value={props.limit ?? 6} oninput={(e) => patchProps({ limit: Number(e.currentTarget.value) || 6 })} class={inputClass} />
					</div>
					<div class="space-y-1">
						<label for="cn-vcols" class={labelClass}>Columns</label>
						<select id="cn-vcols" value={String(props.columns ?? 3)} onchange={(e) => patchProps({ columns: Number(e.currentTarget.value) as 1 | 2 | 3 | 4 })} class={selectClass}>
							<option value="1">1</option>
							<option value="2">2</option>
							<option value="3">3</option>
							<option value="4">4</option>
						</select>
					</div>
				</div>
				<div class="flex items-center justify-between text-[11px]">
					<label for="cn-vstats" class="text-muted">Show stats</label>
					<Switch id="cn-vstats" bind:checked={() => Boolean(props.showStats), (v) => patchProps({ showStats: v })} ariaLabel="Show video stats" />
				</div>
				<div class="flex items-center justify-between text-[11px]">
					<label for="cn-vsearch" class="text-muted">Show search</label>
					<Switch id="cn-vsearch" bind:checked={() => Boolean(props.showSearch), (v) => patchProps({ showSearch: v })} ariaLabel="Show video search" />
				</div>
			{/if}

			{#if activeNode.type === 'entries_feed'}
				<div class="grid gap-2 sm:grid-cols-2">
					<div class="space-y-1">
						<label for="cn-eroute" class={labelClass}>Route slug</label>
						<input id="cn-eroute" type="text" value={props.route ?? ''} oninput={(e) => patchProps({ route: e.currentTarget.value })} placeholder="studio" class={monoInputClass} />
					</div>
					<div class="space-y-1">
						<label for="cn-ecat" class={labelClass}>Category</label>
						<input id="cn-ecat" type="text" value={props.category ?? ''} oninput={(e) => patchProps({ category: e.currentTarget.value })} class={inputClass} />
					</div>
					<div class="space-y-1">
						<label for="cn-elimit" class={labelClass}>Limit</label>
						<input id="cn-elimit" type="number" min="1" max="50" value={props.limit ?? 6} oninput={(e) => patchProps({ limit: Number(e.currentTarget.value) || 6 })} class={inputClass} />
					</div>
					<div class="space-y-1">
						<label for="cn-ecols" class={labelClass}>Columns</label>
						<select id="cn-ecols" value={String(props.columns ?? 3)} onchange={(e) => patchProps({ columns: Number(e.currentTarget.value) as 1 | 2 | 3 | 4 })} class={selectClass}>
							<option value="1">1</option>
							<option value="2">2</option>
							<option value="3">3</option>
							<option value="4">4</option>
						</select>
					</div>
				</div>
			{/if}

			{#if activeNode.type === 'brand'}
				<div class="flex items-center justify-between text-[11px]">
					<label for="cn-blogo" class="text-muted">Show logo</label>
					<Switch id="cn-blogo" bind:checked={() => props.showLogo !== false, (v) => patchProps({ showLogo: v })} ariaLabel="Show logo" />
				</div>
				<div class="flex items-center justify-between text-[11px]">
					<label for="cn-bname" class="text-muted">Show brand name</label>
					<Switch id="cn-bname" bind:checked={() => props.showName !== false, (v) => patchProps({ showName: v })} ariaLabel="Show brand name" />
				</div>
			{/if}

			{#if activeNode.type === 'nav'}
				<div class="flex items-center justify-between text-[11px]">
					<label for="cn-usite" class="text-muted">Use site navigation</label>
					<Switch id="cn-usite" bind:checked={() => Boolean(props.useSiteNav), (v) => patchProps({ useSiteNav: v })} ariaLabel="Use site navigation" />
				</div>
			{/if}

			<!-- Style Controls -->
			<details class="rounded-lg border border-border/80 bg-surface-alt/25 px-2.5 py-2">
				<summary class="cursor-pointer text-[11px] font-semibold text-text">Style &amp; Layout</summary>
				<div class="mt-2.5 grid gap-2 sm:grid-cols-2">
					<div class="space-y-1">
						<label for="cn-surface" class={labelClass}>Surface</label>
						<select id="cn-surface" value={style.surface ?? ''} onchange={(e) => patchStyle({ surface: (e.currentTarget.value || undefined) as CustomSurface | undefined })} class={selectClass}>
							<option value="">Default</option>
							{#each surfaceOptions as s (s)}
								<option value={s}>{s}</option>
							{/each}
						</select>
					</div>
					<div class="space-y-1">
						<label for="cn-padding" class={labelClass}>Padding</label>
						<select id="cn-padding" value={style.padding ?? ''} onchange={(e) => patchStyle({ padding: (e.currentTarget.value || undefined) as CustomSpace | undefined })} class={selectClass}>
							<option value="">Default</option>
							{#each spaceOptions as s (s)}
								<option value={s}>{s}</option>
							{/each}
						</select>
					</div>
					<div class="space-y-1">
						<label for="cn-gap" class={labelClass}>Gap</label>
						<select id="cn-gap" value={style.gap ?? ''} onchange={(e) => patchStyle({ gap: (e.currentTarget.value || undefined) as CustomSpace | undefined })} class={selectClass}>
							<option value="">Default</option>
							{#each spaceOptions as s (s)}
								<option value={s}>{s}</option>
							{/each}
						</select>
					</div>
					<div class="space-y-1">
						<label for="cn-radius" class={labelClass}>Radius</label>
						<select id="cn-radius" value={style.radius ?? ''} onchange={(e) => patchStyle({ radius: (e.currentTarget.value || undefined) as CustomRadius | undefined })} class={selectClass}>
							<option value="">Default</option>
							{#each radiusOptions as r (r)}
								<option value={r}>{r}</option>
							{/each}
						</select>
					</div>
					<div class="space-y-1">
						<label for="cn-fsize" class={labelClass}>Font size</label>
						<select id="cn-fsize" value={style.fontSize ?? ''} onchange={(e) => patchStyle({ fontSize: (e.currentTarget.value || undefined) as CustomFontSize | undefined })} class={selectClass}>
							<option value="">Default</option>
							{#each fontSizeOptions as fs (fs)}
								<option value={fs}>{fs}</option>
							{/each}
						</select>
					</div>
					<div class="space-y-1">
						<label for="cn-color" class={labelClass}>Color</label>
						<select id="cn-color" value={style.color ?? ''} onchange={(e) => patchStyle({ color: (e.currentTarget.value || undefined) as CustomColor | undefined })} class={selectClass}>
							<option value="">Default</option>
							{#each colorOptions as c (c)}
								<option value={c}>{c}</option>
							{/each}
						</select>
					</div>
					<div class="space-y-1">
						<label for="cn-ffam" class={labelClass}>Font family</label>
						<select id="cn-ffam" value={style.fontFamily ?? ''} onchange={(e) => patchStyle({ fontFamily: (e.currentTarget.value || undefined) as CustomFontFamily | undefined })} class={selectClass}>
							<option value="">Default</option>
							{#each fontFamilyOptions as f (f)}
								<option value={f}>{f}</option>
							{/each}
						</select>
					</div>
					<div class="space-y-1">
						<label for="cn-talign" class={labelClass}>Text align</label>
						<select id="cn-talign" value={style.textAlign ?? ''} onchange={(e) => patchStyle({ textAlign: (e.currentTarget.value || undefined) as CustomTextAlign | undefined })} class={selectClass}>
							<option value="">Default</option>
							{#each textAlignOptions as a (a)}
								<option value={a}>{a}</option>
							{/each}
						</select>
					</div>
					<div class="space-y-1">
						<label for="cn-shadow" class={labelClass}>Shadow</label>
						<select id="cn-shadow" value={style.shadow ?? ''} onchange={(e) => patchStyle({ shadow: (e.currentTarget.value || undefined) as CustomShadow | undefined })} class={selectClass}>
							<option value="">Default</option>
							{#each shadowOptions as s (s)}
								<option value={s}>{s}</option>
							{/each}
						</select>
					</div>
					<div class="space-y-1">
						<label for="cn-hover" class={labelClass}>Hover effect</label>
						<select id="cn-hover" value={style.hoverEffect ?? ''} onchange={(e) => patchStyle({ hoverEffect: (e.currentTarget.value || undefined) as CustomHoverEffect | undefined })} class={selectClass}>
							<option value="">Default</option>
							{#each hoverOptions as h (h)}
								<option value={h}>{h}</option>
							{/each}
						</select>
					</div>
					<div class="space-y-1">
						<label for="cn-bg" class={labelClass}>Background hex</label>
						<input id="cn-bg" type="text" value={style.bgColor ?? ''} oninput={(e) => patchStyle({ bgColor: e.currentTarget.value || undefined })} placeholder="#ffffff" class={monoInputClass} />
					</div>
					<div class="space-y-1">
						<label for="cn-tc" class={labelClass}>Text hex</label>
						<input id="cn-tc" type="text" value={style.textColor ?? ''} oninput={(e) => patchStyle({ textColor: e.currentTarget.value || undefined })} placeholder="#111111" class={monoInputClass} />
					</div>
				</div>
				<div class="mt-2.5 flex flex-col gap-1.5 text-[11px]">
					<div class="flex items-center justify-between">
						<label for="cn-border" class="text-muted">Border</label>
						<Switch id="cn-border" bind:checked={() => Boolean(style.border), (v) => patchStyle({ border: v })} ariaLabel="Toggle border" />
					</div>
					<div class="flex items-center justify-between">
						<label for="cn-hide-m" class="text-muted">Hide on mobile</label>
						<Switch id="cn-hide-m" bind:checked={() => Boolean(style.hideOnMobile), (v) => patchStyle({ hideOnMobile: v })} ariaLabel="Hide on mobile" />
					</div>
					<div class="flex items-center justify-between">
						<label for="cn-hide-d" class="text-muted">Hide on desktop</label>
						<Switch id="cn-hide-d" bind:checked={() => Boolean(style.hideOnDesktop), (v) => patchStyle({ hideOnDesktop: v })} ariaLabel="Hide on desktop" />
					</div>
				</div>
			</details>
		</div>
	{/if}
</div>
