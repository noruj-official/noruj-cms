<script lang="ts">
	import {
		ArrowDown,
		ArrowUp,
		CheckCircle2,
		Plus,
		Trash2,
		AlertCircle
	} from '@lucide/svelte';
	import Select from '#lib/components/ui/Select.svelte';
	import Switch from '#lib/components/ui/Switch.svelte';
	import ToggleGroup from '#lib/components/ui/ToggleGroup.svelte';
	import {
		FEATURE_ICON_NAMES,
		extractYouTubeId,
		makeBlockId,
		type BlockSpacing,
		type PageBlock
	} from '#ui/blocks.js';
	import { inputClass, labelClass, monoInputClass } from '../content-editor/styles.js';

	interface Props {
		block: PageBlock;
		onUpdate: (next: PageBlock) => void;
	}

	let { block, onUpdate }: Props = $props();

	const spacingOptions = [
		{ value: 'none', label: '0' },
		{ value: 'sm', label: 'S' },
		{ value: 'md', label: 'M' },
		{ value: 'lg', label: 'L' }
	];

	const iconOptions = FEATURE_ICON_NAMES.map((name) => ({
		value: name,
		label: name.charAt(0).toUpperCase() + name.slice(1)
	}));

	function patch<T extends PageBlock>(partial: Partial<T>) {
		onUpdate({ ...block, ...partial } as PageBlock);
	}

	function moveItem<T>(list: T[], index: number, dir: -1 | 1): T[] {
		const target = index + dir;
		if (target < 0 || target >= list.length) return list;
		const copy = list.slice();
		const [item] = copy.splice(index, 1);
		copy.splice(target, 0, item);
		return copy;
	}
</script>

<div class="flex flex-col gap-5 p-4">
	<!-- Block-specific editors -->
	{#if block.type === 'hero'}
		<div class="space-y-3">
			<div class="space-y-1">
				<span class={labelClass}>Variant</span>
				<ToggleGroup
					value={block.variant}
					options={[
						{ value: 'centered', label: 'Centered' },
						{ value: 'split', label: 'Split' },
						{ value: 'minimal', label: 'Minimal' }
					]}
					ariaLabel="Hero variant"
					onValueChange={(v) => patch({ variant: v as 'centered' | 'split' | 'minimal' })}
					class="w-full"
				/>
			</div>
			<div class="space-y-1">
				<label for="blk-hero-eyebrow" class={labelClass}>Eyebrow</label>
				<input id="blk-hero-eyebrow" type="text" value={block.eyebrow} oninput={(e) => patch({ eyebrow: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-hero-headline" class={labelClass}>Headline</label>
				<textarea id="blk-hero-headline" rows={2} value={block.headline} oninput={(e) => patch({ headline: e.currentTarget.value })} class={[inputClass, 'resize-y']}></textarea>
			</div>
			<div class="space-y-1">
				<label for="blk-hero-subtitle" class={labelClass}>Subtitle</label>
				<textarea id="blk-hero-subtitle" rows={3} value={block.subtitle} oninput={(e) => patch({ subtitle: e.currentTarget.value })} class={[inputClass, 'resize-y']}></textarea>
			</div>
			<div class="grid grid-cols-2 gap-2">
				<div class="space-y-1">
					<label for="blk-hero-p-lbl" class={labelClass}>Primary label</label>
					<input id="blk-hero-p-lbl" type="text" value={block.primaryLabel} oninput={(e) => patch({ primaryLabel: e.currentTarget.value })} class={inputClass} />
				</div>
				<div class="space-y-1">
					<label for="blk-hero-p-href" class={labelClass}>Primary link</label>
					<input id="blk-hero-p-href" type="text" value={block.primaryHref} oninput={(e) => patch({ primaryHref: e.currentTarget.value })} placeholder="/lab" class={monoInputClass} />
				</div>
			</div>
			<div class="grid grid-cols-2 gap-2">
				<div class="space-y-1">
					<label for="blk-hero-s-lbl" class={labelClass}>Secondary label</label>
					<input id="blk-hero-s-lbl" type="text" value={block.secondaryLabel} oninput={(e) => patch({ secondaryLabel: e.currentTarget.value })} class={inputClass} />
				</div>
				<div class="space-y-1">
					<label for="blk-hero-s-href" class={labelClass}>Secondary link</label>
					<input id="blk-hero-s-href" type="text" value={block.secondaryHref} oninput={(e) => patch({ secondaryHref: e.currentTarget.value })} placeholder="/about" class={monoInputClass} />
				</div>
			</div>
			{#if block.variant === 'split'}
				<div class="space-y-1">
					<label for="blk-hero-img" class={labelClass}>Image URL</label>
					<input id="blk-hero-img" type="text" value={block.imageUrl} oninput={(e) => patch({ imageUrl: e.currentTarget.value })} placeholder="https://... or /media/..." class={monoInputClass} />
				</div>
				<div class="space-y-1">
					<label for="blk-hero-alt" class={labelClass}>Image alt text</label>
					<input id="blk-hero-alt" type="text" value={block.imageAlt} oninput={(e) => patch({ imageAlt: e.currentTarget.value })} class={inputClass} />
				</div>
			{/if}
		</div>

	{:else if block.type === 'rich_text'}
		<div class="space-y-3">
			<div class="space-y-1">
				<label for="blk-rt-heading" class={labelClass}>Heading</label>
				<input id="blk-rt-heading" type="text" value={block.heading} oninput={(e) => patch({ heading: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<span class={labelClass}>Max width</span>
				<ToggleGroup
					value={block.maxWidth}
					options={[
						{ value: 'narrow', label: 'Narrow' },
						{ value: 'normal', label: 'Normal' },
						{ value: 'wide', label: 'Wide' }
					]}
					ariaLabel="Rich text max width"
					onValueChange={(v) => patch({ maxWidth: v as 'narrow' | 'normal' | 'wide' })}
					class="w-full"
				/>
			</div>
			<div class="space-y-1">
				<label for="blk-rt-body" class={labelClass}>Markdown body</label>
				<textarea id="blk-rt-body" rows={10} value={block.body} oninput={(e) => patch({ body: e.currentTarget.value })} class={[monoInputClass, 'resize-y leading-relaxed']}></textarea>
			</div>
		</div>

	{:else if block.type === 'features'}
		<div class="space-y-3">
			<div class="space-y-1">
				<label for="blk-feat-eyebrow" class={labelClass}>Eyebrow</label>
				<input id="blk-feat-eyebrow" type="text" value={block.eyebrow} oninput={(e) => patch({ eyebrow: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-feat-heading" class={labelClass}>Heading</label>
				<input id="blk-feat-heading" type="text" value={block.heading} oninput={(e) => patch({ heading: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-feat-sub" class={labelClass}>Subtitle</label>
				<textarea id="blk-feat-sub" rows={2} value={block.subtitle} oninput={(e) => patch({ subtitle: e.currentTarget.value })} class={[inputClass, 'resize-y']}></textarea>
			</div>
			<div class="space-y-1">
				<span class={labelClass}>Columns</span>
				<ToggleGroup
					value={String(block.columns)}
					options={[
						{ value: '2', label: '2' },
						{ value: '3', label: '3' },
						{ value: '4', label: '4' }
					]}
					ariaLabel="Feature grid columns"
					onValueChange={(v) => patch({ columns: Number(v) as 2 | 3 | 4 })}
					class="w-full"
				/>
			</div>

			<div class="space-y-2 pt-2">
				<div class="flex items-center justify-between">
					<span class={labelClass}>Items ({block.items.length})</span>
					<button
						type="button"
						onclick={() =>
							patch({
								items: [
									...block.items,
									{ id: makeBlockId('feat'), icon: 'sparkles', title: 'New feature', description: 'Short explanation.' }
								]
							})}
						class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-accent hover:bg-accent-soft"
					>
						<Plus size={12} aria-hidden="true" />
						Add
					</button>
				</div>
				{#each block.items as item, idx (item.id)}
					<div class="space-y-2 rounded-xl border border-border bg-surface-alt/40 p-2.5">
						<div class="flex items-center justify-between gap-1">
							<span class="font-mono text-[10px] text-muted">#{idx + 1}</span>
							<div class="flex items-center gap-0.5">
								<button type="button" aria-label="Move up" disabled={idx === 0} onclick={() => patch({ items: moveItem(block.items, idx, -1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowUp size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Move down" disabled={idx === block.items.length - 1} onclick={() => patch({ items: moveItem(block.items, idx, 1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowDown size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Remove item" onclick={() => patch({ items: block.items.filter((x) => x.id !== item.id) })} class="cursor-pointer rounded p-1 text-muted hover:bg-red-500/10 hover:text-red-600"><Trash2 size={12} aria-hidden="true" /></button>
							</div>
						</div>
						<Select
							value={item.icon}
							options={iconOptions}
							size="sm"
							ariaLabel="Feature icon"
							onValueChange={(v) =>
								patch({
									items: block.items.map((x) => (x.id === item.id ? { ...x, icon: v } : x))
								})}
							class="w-full"
						/>
						<input
							type="text"
							value={item.title}
							placeholder="Title"
							oninput={(e) => {
								const val = e.currentTarget.value;
								patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, title: val } : x)) });
							}}
							class={inputClass}
						/>
						<textarea
							rows={2}
							value={item.description}
							placeholder="Description"
							oninput={(e) => {
								const val = e.currentTarget.value;
								patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, description: val } : x)) });
							}}
							class={[inputClass, 'resize-y text-xs']}
						></textarea>
					</div>
				{/each}
			</div>
		</div>

	{:else if block.type === 'cards'}
		<div class="space-y-3">
			<div class="space-y-1">
				<label for="blk-cards-eyebrow" class={labelClass}>Eyebrow</label>
				<input id="blk-cards-eyebrow" type="text" value={block.eyebrow} oninput={(e) => patch({ eyebrow: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-cards-heading" class={labelClass}>Heading</label>
				<input id="blk-cards-heading" type="text" value={block.heading} oninput={(e) => patch({ heading: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-cards-sub" class={labelClass}>Subtitle</label>
				<textarea id="blk-cards-sub" rows={2} value={block.subtitle} oninput={(e) => patch({ subtitle: e.currentTarget.value })} class={[inputClass, 'resize-y']}></textarea>
			</div>
			<div class="space-y-1">
				<span class={labelClass}>Columns</span>
				<ToggleGroup
					value={String(block.columns)}
					options={[
						{ value: '2', label: '2 Columns' },
						{ value: '3', label: '3 Columns' }
					]}
					ariaLabel="Card grid columns"
					onValueChange={(v) => patch({ columns: Number(v) === 2 ? 2 : 3 })}
					class="w-full"
				/>
			</div>

			<div class="space-y-2 pt-2">
				<div class="flex items-center justify-between">
					<span class={labelClass}>Cards ({block.items.length})</span>
					<button
						type="button"
						onclick={() =>
							patch({
								items: [
									...block.items,
									{ id: makeBlockId('card'), badge: 'New', title: 'Card title', description: 'Short summary.', href: '/lab', linkLabel: 'Explore' }
								]
							})}
						class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-accent hover:bg-accent-soft"
					>
						<Plus size={12} aria-hidden="true" />
						Add
					</button>
				</div>
				{#each block.items as item, idx (item.id)}
					<div class="space-y-2 rounded-xl border border-border bg-surface-alt/40 p-2.5">
						<div class="flex items-center justify-between gap-1">
							<span class="font-mono text-[10px] text-muted">#{idx + 1}</span>
							<div class="flex items-center gap-0.5">
								<button type="button" aria-label="Move up" disabled={idx === 0} onclick={() => patch({ items: moveItem(block.items, idx, -1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowUp size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Move down" disabled={idx === block.items.length - 1} onclick={() => patch({ items: moveItem(block.items, idx, 1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowDown size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Remove card" onclick={() => patch({ items: block.items.filter((x) => x.id !== item.id) })} class="cursor-pointer rounded p-1 text-muted hover:bg-red-500/10 hover:text-red-600"><Trash2 size={12} aria-hidden="true" /></button>
							</div>
						</div>
						<input
							type="text"
							value={item.badge}
							placeholder="Badge"
							oninput={(e) => {
								const val = e.currentTarget.value;
								patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, badge: val } : x)) });
							}}
							class={inputClass}
						/>
						<input
							type="text"
							value={item.title}
							placeholder="Title"
							oninput={(e) => {
								const val = e.currentTarget.value;
								patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, title: val } : x)) });
							}}
							class={inputClass}
						/>
						<textarea
							rows={2}
							value={item.description}
							placeholder="Description"
							oninput={(e) => {
								const val = e.currentTarget.value;
								patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, description: val } : x)) });
							}}
							class={[inputClass, 'resize-y text-xs']}
						></textarea>
						<div class="grid grid-cols-2 gap-1.5">
							<input
								type="text"
								value={item.linkLabel}
								placeholder="Link label"
								oninput={(e) => {
									const val = e.currentTarget.value;
									patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, linkLabel: val } : x)) });
								}}
								class={inputClass}
							/>
							<input
								type="text"
								value={item.href}
								placeholder="/path"
								oninput={(e) => {
									const val = e.currentTarget.value;
									patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, href: val } : x)) });
								}}
								class={monoInputClass}
							/>
						</div>
					</div>
				{/each}
			</div>
		</div>

	{:else if block.type === 'split'}
		<div class="space-y-3">
			<div class="space-y-1">
				<span class={labelClass}>Media position</span>
				<ToggleGroup
					value={block.mediaPosition}
					options={[
						{ value: 'left', label: 'Left' },
						{ value: 'right', label: 'Right' }
					]}
					ariaLabel="Split media position"
					onValueChange={(v) => patch({ mediaPosition: v as 'left' | 'right' })}
					class="w-full"
				/>
			</div>
			<div class="space-y-1">
				<label for="blk-split-eyebrow" class={labelClass}>Eyebrow</label>
				<input id="blk-split-eyebrow" type="text" value={block.eyebrow} oninput={(e) => patch({ eyebrow: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-split-heading" class={labelClass}>Heading</label>
				<input id="blk-split-heading" type="text" value={block.heading} oninput={(e) => patch({ heading: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-split-body" class={labelClass}>Body (Markdown)</label>
				<textarea id="blk-split-body" rows={5} value={block.body} oninput={(e) => patch({ body: e.currentTarget.value })} class={[monoInputClass, 'resize-y']}></textarea>
			</div>
			<div class="grid grid-cols-2 gap-2">
				<div class="space-y-1">
					<label for="blk-split-cta-lbl" class={labelClass}>CTA label</label>
					<input id="blk-split-cta-lbl" type="text" value={block.ctaLabel} oninput={(e) => patch({ ctaLabel: e.currentTarget.value })} class={inputClass} />
				</div>
				<div class="space-y-1">
					<label for="blk-split-cta-href" class={labelClass}>CTA link</label>
					<input id="blk-split-cta-href" type="text" value={block.ctaHref} oninput={(e) => patch({ ctaHref: e.currentTarget.value })} placeholder="/lab" class={monoInputClass} />
				</div>
			</div>
			<div class="space-y-1">
				<label for="blk-split-img" class={labelClass}>Image URL</label>
				<input id="blk-split-img" type="text" value={block.imageUrl} oninput={(e) => patch({ imageUrl: e.currentTarget.value })} placeholder="https://... or /media/..." class={monoInputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-split-alt" class={labelClass}>Image alt text</label>
				<input id="blk-split-alt" type="text" value={block.imageAlt} oninput={(e) => patch({ imageAlt: e.currentTarget.value })} class={inputClass} />
			</div>
		</div>

	{:else if block.type === 'cta'}
		<div class="space-y-3">
			<div class="space-y-1">
				<span class={labelClass}>Banner style</span>
				<ToggleGroup
					value={block.style}
					options={[
						{ value: 'surface', label: 'Surface' },
						{ value: 'accent', label: 'Accent' },
						{ value: 'outline', label: 'Outline' }
					]}
					ariaLabel="CTA style"
					onValueChange={(v) => patch({ style: v as 'surface' | 'accent' | 'outline' })}
					class="w-full"
				/>
			</div>
			<div class="space-y-1">
				<label for="blk-cta-eyebrow" class={labelClass}>Eyebrow</label>
				<input id="blk-cta-eyebrow" type="text" value={block.eyebrow} oninput={(e) => patch({ eyebrow: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-cta-heading" class={labelClass}>Heading</label>
				<input id="blk-cta-heading" type="text" value={block.heading} oninput={(e) => patch({ heading: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-cta-body" class={labelClass}>Body</label>
				<textarea id="blk-cta-body" rows={3} value={block.body} oninput={(e) => patch({ body: e.currentTarget.value })} class={[inputClass, 'resize-y']}></textarea>
			</div>
			<div class="grid grid-cols-2 gap-2">
				<div class="space-y-1">
					<label for="blk-cta-p-lbl" class={labelClass}>Primary label</label>
					<input id="blk-cta-p-lbl" type="text" value={block.primaryLabel} oninput={(e) => patch({ primaryLabel: e.currentTarget.value })} class={inputClass} />
				</div>
				<div class="space-y-1">
					<label for="blk-cta-p-href" class={labelClass}>Primary link</label>
					<input id="blk-cta-p-href" type="text" value={block.primaryHref} oninput={(e) => patch({ primaryHref: e.currentTarget.value })} class={monoInputClass} />
				</div>
			</div>
			<div class="grid grid-cols-2 gap-2">
				<div class="space-y-1">
					<label for="blk-cta-s-lbl" class={labelClass}>Secondary label</label>
					<input id="blk-cta-s-lbl" type="text" value={block.secondaryLabel} oninput={(e) => patch({ secondaryLabel: e.currentTarget.value })} class={inputClass} />
				</div>
				<div class="space-y-1">
					<label for="blk-cta-s-href" class={labelClass}>Secondary link</label>
					<input id="blk-cta-s-href" type="text" value={block.secondaryHref} oninput={(e) => patch({ secondaryHref: e.currentTarget.value })} class={monoInputClass} />
				</div>
			</div>
		</div>

	{:else if block.type === 'stats'}
		<div class="space-y-3">
			<div class="space-y-1">
				<label for="blk-stats-heading" class={labelClass}>Heading (optional)</label>
				<input id="blk-stats-heading" type="text" value={block.heading} oninput={(e) => patch({ heading: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-2 pt-1">
				<div class="flex items-center justify-between">
					<span class={labelClass}>Stats ({block.items.length})</span>
					<button
						type="button"
						disabled={block.items.length >= 8}
						onclick={() =>
							patch({
								items: [
									...block.items,
									{ id: makeBlockId('stat'), value: '99%', label: 'Metric', detail: 'Context' }
								]
							})}
						class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-accent hover:bg-accent-soft disabled:opacity-40"
					>
						<Plus size={12} aria-hidden="true" />
						Add
					</button>
				</div>
				{#each block.items as item, idx (item.id)}
					<div class="space-y-2 rounded-xl border border-border bg-surface-alt/40 p-2.5">
						<div class="flex items-center justify-between gap-1">
							<span class="font-mono text-[10px] text-muted">#{idx + 1}</span>
							<div class="flex items-center gap-0.5">
								<button type="button" aria-label="Move up" disabled={idx === 0} onclick={() => patch({ items: moveItem(block.items, idx, -1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowUp size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Move down" disabled={idx === block.items.length - 1} onclick={() => patch({ items: moveItem(block.items, idx, 1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowDown size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Remove stat" onclick={() => patch({ items: block.items.filter((x) => x.id !== item.id) })} class="cursor-pointer rounded p-1 text-muted hover:bg-red-500/10 hover:text-red-600"><Trash2 size={12} aria-hidden="true" /></button>
							</div>
						</div>
						<div class="grid grid-cols-2 gap-1.5">
							<input
								type="text"
								value={item.value}
								placeholder="Value"
								oninput={(e) => {
									const val = e.currentTarget.value;
									patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, value: val } : x)) });
								}}
								class={inputClass}
							/>
							<input
								type="text"
								value={item.label}
								placeholder="Label"
								oninput={(e) => {
									const val = e.currentTarget.value;
									patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, label: val } : x)) });
								}}
								class={inputClass}
							/>
						</div>
						<input
							type="text"
							value={item.detail}
							placeholder="Optional detail"
							oninput={(e) => {
								const val = e.currentTarget.value;
								patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, detail: val } : x)) });
							}}
							class={monoInputClass}
						/>
					</div>
				{/each}
			</div>
		</div>

	{:else if block.type === 'quote'}
		<div class="space-y-3">
			<div class="space-y-1">
				<span class={labelClass}>Style</span>
				<ToggleGroup
					value={block.style}
					options={[
						{ value: 'editorial', label: 'Editorial' },
						{ value: 'card', label: 'Card' }
					]}
					ariaLabel="Quote style"
					onValueChange={(v) => patch({ style: v as 'editorial' | 'card' })}
					class="w-full"
				/>
			</div>
			<div class="space-y-1">
				<label for="blk-quote-text" class={labelClass}>Quote text</label>
				<textarea id="blk-quote-text" rows={4} value={block.text} oninput={(e) => patch({ text: e.currentTarget.value })} class={[inputClass, 'resize-y']}></textarea>
			</div>
			<div class="space-y-1">
				<label for="blk-quote-author" class={labelClass}>Author</label>
				<input id="blk-quote-author" type="text" value={block.author} oninput={(e) => patch({ author: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-quote-role" class={labelClass}>Role / Source</label>
				<input id="blk-quote-role" type="text" value={block.role} oninput={(e) => patch({ role: e.currentTarget.value })} class={inputClass} />
			</div>
		</div>

	{:else if block.type === 'faq'}
		<div class="space-y-3">
			<div class="space-y-1">
				<label for="blk-faq-eyebrow" class={labelClass}>Eyebrow</label>
				<input id="blk-faq-eyebrow" type="text" value={block.eyebrow} oninput={(e) => patch({ eyebrow: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-faq-heading" class={labelClass}>Heading</label>
				<input id="blk-faq-heading" type="text" value={block.heading} oninput={(e) => patch({ heading: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-2 pt-1">
				<div class="flex items-center justify-between">
					<span class={labelClass}>Questions ({block.items.length})</span>
					<button
						type="button"
						onclick={() =>
							patch({
								items: [
									...block.items,
									{ id: makeBlockId('faq'), question: 'New question?', answer: 'Clear, helpful answer.' }
								]
							})}
						class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-accent hover:bg-accent-soft"
					>
						<Plus size={12} aria-hidden="true" />
						Add
					</button>
				</div>
				{#each block.items as item, idx (item.id)}
					<div class="space-y-2 rounded-xl border border-border bg-surface-alt/40 p-2.5">
						<div class="flex items-center justify-between gap-1">
							<span class="font-mono text-[10px] text-muted">Q{idx + 1}</span>
							<div class="flex items-center gap-0.5">
								<button type="button" aria-label="Move up" disabled={idx === 0} onclick={() => patch({ items: moveItem(block.items, idx, -1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowUp size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Move down" disabled={idx === block.items.length - 1} onclick={() => patch({ items: moveItem(block.items, idx, 1) })} class="cursor-pointer rounded p-1 text-muted hover:bg-surface hover:text-text disabled:opacity-30"><ArrowDown size={12} aria-hidden="true" /></button>
								<button type="button" aria-label="Remove question" onclick={() => patch({ items: block.items.filter((x) => x.id !== item.id) })} class="cursor-pointer rounded p-1 text-muted hover:bg-red-500/10 hover:text-red-600"><Trash2 size={12} aria-hidden="true" /></button>
							</div>
						</div>
						<input
							type="text"
							value={item.question}
							placeholder="Question"
							oninput={(e) => {
								const val = e.currentTarget.value;
								patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, question: val } : x)) });
							}}
							class={inputClass}
						/>
						<textarea
							rows={3}
							value={item.answer}
							placeholder="Answer"
							oninput={(e) => {
								const val = e.currentTarget.value;
								patch({ items: block.items.map((x) => (x.id === item.id ? { ...x, answer: val } : x)) });
							}}
							class={[inputClass, 'resize-y text-xs']}
						></textarea>
					</div>
				{/each}
			</div>
		</div>

	{:else if block.type === 'media'}
		<div class="space-y-3">
			<div class="space-y-1">
				<label for="blk-media-url" class={labelClass}>Image URL</label>
				<input id="blk-media-url" type="text" value={block.imageUrl} oninput={(e) => patch({ imageUrl: e.currentTarget.value })} placeholder="https://... or /media/..." class={monoInputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-media-alt" class={labelClass}>Alt text</label>
				<input id="blk-media-alt" type="text" value={block.alt} oninput={(e) => patch({ alt: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-media-cap" class={labelClass}>Caption</label>
				<input id="blk-media-cap" type="text" value={block.caption} oninput={(e) => patch({ caption: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<span class={labelClass}>Aspect ratio</span>
				<ToggleGroup
					value={block.aspect}
					options={[
						{ value: '16/9', label: '16:9' },
						{ value: '4/3', label: '4:3' },
						{ value: 'auto', label: 'Auto' }
					]}
					ariaLabel="Image aspect ratio"
					onValueChange={(v) => patch({ aspect: v as '16/9' | '4/3' | 'auto' })}
					class="w-full"
				/>
			</div>
			<div class="space-y-1">
				<span class={labelClass}>Width</span>
				<ToggleGroup
					value={block.width}
					options={[
						{ value: 'normal', label: 'Normal' },
						{ value: 'wide', label: 'Wide' },
						{ value: 'full', label: 'Full' }
					]}
					ariaLabel="Image width"
					onValueChange={(v) => patch({ width: v as 'normal' | 'wide' | 'full' })}
					class="w-full"
				/>
			</div>
		</div>

	{:else if block.type === 'embed'}
		{const extracted = $derived(extractYouTubeId(block.youtubeUrl || block.youtubeId))}
		<div class="space-y-3">
			<div class="space-y-1">
				<label for="blk-embed-url" class={labelClass}>YouTube URL or Video ID</label>
				<input
					id="blk-embed-url"
					type="text"
					value={block.youtubeUrl}
					oninput={(e) => {
						const url = e.currentTarget.value;
						const id = extractYouTubeId(url);
						patch({ youtubeUrl: url, youtubeId: id });
					}}
					placeholder="https://youtube.com/watch?v=..."
					class={monoInputClass}
				/>
				{#if block.youtubeUrl.trim()}
					{#if extracted}
						<p class="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
							<CheckCircle2 size={12} aria-hidden="true" />
							Video ID: <span class="font-mono">{extracted}</span>
						</p>
					{:else}
						<p class="flex items-center gap-1.5 text-[11px] text-amber-700 dark:text-amber-400">
							<AlertCircle size={12} aria-hidden="true" />
							Paste a valid YouTube URL or 11-character ID.
						</p>
					{/if}
				{/if}
			</div>
			<div class="space-y-1">
				<label for="blk-embed-title" class={labelClass}>Accessible title</label>
				<input id="blk-embed-title" type="text" value={block.title} oninput={(e) => patch({ title: e.currentTarget.value })} class={inputClass} />
			</div>
			<div class="space-y-1">
				<label for="blk-embed-cap" class={labelClass}>Caption</label>
				<input id="blk-embed-cap" type="text" value={block.caption} oninput={(e) => patch({ caption: e.currentTarget.value })} class={inputClass} />
			</div>
		</div>

	{:else if block.type === 'spacer'}
		<div class="space-y-3">
			<div class="space-y-1">
				<span class={labelClass}>Height</span>
				<ToggleGroup
					value={block.size}
					options={[
						{ value: 'sm', label: 'Small' },
						{ value: 'md', label: 'Medium' },
						{ value: 'lg', label: 'Large' }
					]}
					ariaLabel="Spacer height"
					onValueChange={(v) => patch({ size: v as 'sm' | 'md' | 'lg' })}
					class="w-full"
				/>
			</div>
			<label class="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-border bg-surface-alt/50 px-3 py-2.5 text-xs text-text">
				<span>Show divider line</span>
				<Switch
					bind:checked={() => block.showDivider, (v) => patch({ showDivider: v })}
					ariaLabel="Show hairline divider line"
					id="blk-spacer-divider"
				/>
			</label>
		</div>
	{/if}

	<hr class="border-border" />

	<!-- Common block controls -->
	<section class="space-y-3">
		<span class="block font-mono text-[10px] font-semibold tracking-wider text-muted uppercase">
			Layout &amp; Visibility
		</span>
		{#if block.type !== 'spacer'}
			<div class="space-y-1">
				<span class={labelClass}>Vertical spacing</span>
				<ToggleGroup
					value={block.spacing}
					options={spacingOptions}
					ariaLabel="Block vertical spacing"
					onValueChange={(v) => patch({ spacing: v as BlockSpacing })}
					class="w-full"
				/>
			</div>
		{/if}
		<label class="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-border bg-surface-alt/50 px-3 py-2.5 text-xs text-text">
			<span>Hide block on live site</span>
			<Switch
				bind:checked={() => block.hidden, (v) => patch({ hidden: v })}
				ariaLabel="Hide block on live site"
				id="blk-hidden"
			/>
		</label>
	</section>
</div>
