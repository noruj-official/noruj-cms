<script lang="ts">
	import { Accordion } from 'bits-ui';
	import {
		ArrowRight,
		ArrowUpRight,
		BookOpen,
		CheckCircle2,
		ChevronDown,
		Code2,
		Compass,
		Cpu,
		Globe,
		Image as ImageIcon,
		Layers,
		Play,
		Rocket,
		Shield,
		Sparkles,
		Star,
		Zap
	} from '@lucide/svelte';
	import { sanitizeBlockUrl, type PageBlock } from '../blocks.js';

	interface Props {
		blocks: PageBlock[];
		previewMode?: boolean;
		selectedBlockId?: string | null;
		onSelectBlock?: (id: string) => void;
	}

	let {
		blocks,
		previewMode = false,
		selectedBlockId = null,
		onSelectBlock
	}: Props = $props();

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
			if (trimmed.startsWith('### ')) {
				nodes.push({ kind: 'h3', text: trimmed.slice(4) });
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

<div class="flex flex-col">
	{#each visibleBlocks as block (block.id)}
		{const selected = $derived(previewMode && selectedBlockId === block.id)}
		<section
			id={block.id}
			data-block-id={block.id}
			data-block-type={block.type}
			onclick={previewMode ? () => onSelectBlock?.(block.id) : undefined}
			onkeydown={previewMode
				? (e) => {
						if (e.key === 'Enter' || e.key === ' ') {
							e.preventDefault();
							onSelectBlock?.(block.id);
						}
					}
				: undefined}
			aria-label={previewMode ? `Select ${block.type} block` : undefined}
			role={previewMode ? 'button' : undefined}
			class={[
				'relative w-full transition-shadow duration-150',
				block.type === 'spacer' ? 'py-0' : spacingClass(block.spacing),
				previewMode && 'cursor-pointer rounded-xl outline-none',
				previewMode && block.hidden && 'opacity-45',
				selected && 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--bg)]',
				previewMode && !selected && 'hover:ring-1 hover:ring-[var(--border-strong)]'
			]}
		>
			{#if block.type === 'hero'}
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
						{#if block.eyebrow}
							<p class="mb-4 inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
								<span class="size-1.5 rounded-full bg-[var(--accent)]" aria-hidden="true"></span>
								{block.eyebrow}
							</p>
						{/if}
						<h1
							class={[
								'font-serif text-4xl leading-[1.06] tracking-[-0.02em] text-[var(--text)] sm:text-5xl lg:text-6xl',
								block.variant === 'minimal' && 'sm:text-5xl'
							]}
						>
							{block.headline}
						</h1>
						{#if block.subtitle}
							<p
								class={[
									'mt-5 max-w-2xl text-[17px] leading-relaxed text-[var(--text-muted)]',
									block.variant === 'centered' && 'mx-auto'
								]}
							>
								{block.subtitle}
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
										<span>{block.primaryLabel}</span>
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
										<span>{block.secondaryLabel}</span>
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
					{#if block.heading}
						<h2 class="mb-5 font-serif text-3xl leading-tight tracking-tight text-[var(--text)] sm:text-4xl">
							{block.heading}
						</h2>
					{/if}
					{@render markdownBody(block.body)}
				</div>

			{:else if block.type === 'features'}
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
								<h3 class="text-[16px] font-semibold tracking-tight text-[var(--text)]">{item.title}</h3>
								{#if item.description}
									<p class="mt-2 text-[14px] leading-relaxed text-[var(--text-muted)]">{item.description}</p>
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
						{#if block.eyebrow}
							<p class="mb-2 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--accent)]">
								{block.eyebrow}
							</p>
						{/if}
						<h2 class="font-serif text-3xl leading-tight tracking-tight text-[var(--text)] sm:text-4xl">
							{block.heading}
						</h2>
						{#if block.body}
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
						{#if block.eyebrow}
							<p
								class={[
									'mb-2 font-mono text-[11px] font-medium uppercase tracking-[0.12em]',
									block.style === 'accent' ? 'text-white/80' : 'text-[var(--accent)]'
								]}
							>
								{block.eyebrow}
							</p>
						{/if}
						<h2 class="mx-auto max-w-2xl font-serif text-3xl leading-tight tracking-tight sm:text-4xl">
							{block.heading}
						</h2>
						{#if block.body}
							<p
								class={[
									'mx-auto mt-3 max-w-xl text-[16px] leading-relaxed',
									block.style === 'accent' ? 'text-white/85' : 'text-[var(--text-muted)]'
								]}
							>
								{block.body}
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
								<span class="font-serif text-4xl tracking-tight tabular-nums text-[var(--text)]">{item.value}</span>
								<span class="text-[13px] font-semibold text-[var(--text)]">{item.label}</span>
								{#if item.detail}
									<span class="font-mono text-[11px] text-[var(--text-muted)]">{item.detail}</span>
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
							“{block.text}”
						</blockquote>
						{#if block.author || block.role}
							<figcaption class="mt-4 flex flex-wrap items-center gap-2 text-[13px]">
								{#if block.author}
									<span class="font-semibold text-[var(--text)]">{block.author}</span>
								{/if}
								{#if block.author && block.role}
									<span class="text-[var(--text-muted)]" aria-hidden="true">·</span>
								{/if}
								{#if block.role}
									<span class="font-mono text-[12px] text-[var(--text-muted)]">{block.role}</span>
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
			{/if}
		</section>
	{/each}
</div>
