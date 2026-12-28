<script lang="ts">
	import { Dialog } from 'bits-ui';
	import { Eye, LayoutTemplate, Plus, Search, Trash2, X } from '@lucide/svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { api } from '#lib/api.js';
	import ConfirmDialog from '#lib/components/page/ConfirmDialog.svelte';
	import PageIcon from '#lib/components/page/PageIcon.svelte';
	import { BUILTIN_TEMPLATES } from '#lib/templates/builtin.js';
	import { MAX_TEMPLATE_DESCRIPTION, MAX_TEMPLATE_NAME } from '#lib/templates/payload.js';
	import type { TemplatePayload, TemplateSummary } from '#lib/templates/types.js';
	import { workspace } from '#lib/workspace.svelte.js';
	import { untrack } from 'svelte';
	import type { PageProps } from './$types';
	import TemplatePreview from './TemplatePreview.svelte';

	let { data }: PageProps = $props();

	const builtin = BUILTIN_TEMPLATES.map((t) => ({
		summary: {
			id: t.id,
			name: t.name,
			description: t.description,
			kind: t.kind,
			icon: t.icon,
			builtin: true,
			created_at: null,
			category: t.category
		} satisfies TemplateSummary,
		payload: (t.kind === 'doc'
			? { title: t.title, icon: t.icon, content: t.content }
			: { title: t.title, icon: t.icon, schema: t.schema, rows: t.rows }) as TemplatePayload
	}));
	let mine = $state<TemplateSummary[]>(untrack(() => data.mine));

	const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
	/** `/templates?parent=<page id>`: the new page is created inside that document. */
	const parentId = $derived.by(() => {
		const raw = page.url.searchParams.get('parent');
		return raw && UUID.test(raw) ? raw : null;
	});
	const parentTitle = $derived(parentId ? workspace.byId(parentId)?.title || 'Untitled' : null);

	const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);
	const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
	const primary = `inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white shadow-xs transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 ${focus}`;
	const secondary = `inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text transition-colors hover:border-border-strong hover:bg-surface-alt disabled:cursor-not-allowed disabled:opacity-60 ${focus}`;

	// ---------------------------------------------------------------------------------------------- filter
	let query = $state('');
	let kind = $state<'all' | 'doc' | 'project'>('all');
	const matches = (t: TemplateSummary) =>
		(kind === 'all' || t.kind === kind) &&
		(query.trim() === '' || `${t.name} ${t.description}`.toLowerCase().includes(query.trim().toLowerCase()));
	const shownBuiltin = $derived(builtin.filter((t) => matches(t.summary)));
	const shownMine = $derived(mine.filter(matches));
	const KINDS = [
		['all', 'All'],
		['doc', 'Documents'],
		['project', 'Projects']
	] as const;

	// ---------------------------------------------------------------------------------------------- use
	let usingId = $state<string | null>(null);
	let useError = $state<string | null>(null);
	async function use(t: TemplateSummary) {
		usingId = t.id;
		useError = null;
		try {
			let resolvedParentId = parentId;
			if (t.kind === 'doc' && !resolvedParentId) {
				const fallbackProject = workspace.pages.find(
					(p) => p.kind === 'project' && p.system_key !== 'web' && !p.locked
				);
				if (fallbackProject) {
					resolvedParentId = fallbackProject.id;
				} else {
					const created = await workspace.create('project');
					resolvedParentId = created?.id ?? null;
				}
			}
			const r = await api<{ url: string }>(`/api/templates/${t.id}/use`, {
				method: 'POST',
				json: resolvedParentId ? { parent_id: resolvedParentId } : {}
			});
			await workspace.refresh();
			await goto(r.url);
		} catch (e) {
			useError = `Could not use “${t.name}”: ${message(e, 'something went wrong')}`;
			previewing = null;
		} finally {
			usingId = null;
		}
	}

	// ---------------------------------------------------------------------------------------------- preview
	let previewing = $state<{ summary: TemplateSummary; payload: TemplatePayload | null; error?: string } | null>(null);
	async function preview(t: TemplateSummary, payload: TemplatePayload | null) {
		previewing = { summary: t, payload };
		if (payload) return;
		try {
			const r = await api<TemplateSummary & { payload: TemplatePayload }>(`/api/templates/${t.id}`);
			if (previewing?.summary.id === t.id) previewing = { summary: t, payload: r.payload };
		} catch (e) {
			if (previewing?.summary.id === t.id)
				previewing = { summary: t, payload: null, error: message(e, 'Could not load the preview.') };
		}
	}

	// ---------------------------------------------------------------------------------------------- save a page as a template
	let saving = $state(false);
	let pageQuery = $state('');
	let pickedId = $state<string | null>(null);
	let name = $state('');
	let description = $state('');
	let saveError = $state<string | null>(null);
	let saveBusy = $state(false);
	let note = $state<string | null>(null);

	const candidates = $derived(
		[...workspace.pages]
			.filter(
				(p) => pageQuery.trim() === '' || (p.title || 'Untitled').toLowerCase().includes(pageQuery.trim().toLowerCase())
			)
			.sort((a, b) => b.updated_at - a.updated_at)
	);
	const SHOWN_PAGES = 50;

	function openSave() {
		saving = true;
		pageQuery = '';
		pickedId = null;
		name = '';
		description = '';
		saveError = null;
	}
	async function save() {
		if (!pickedId || saveBusy) return;
		saveBusy = true;
		saveError = null;
		try {
			const t = await api<TemplateSummary>('/api/templates', {
				method: 'POST',
				json: {
					page_id: pickedId,
					name: name.trim() || undefined,
					description: description.trim() || undefined
				}
			});
			mine = [t, ...mine];
			saving = false;
			note = `Saved “${t.name}” as a template.`;
		} catch (e) {
			saveError = message(e, 'Could not save the template.');
		} finally {
			saveBusy = false;
		}
	}

	// ---------------------------------------------------------------------------------------------- delete
	let deleting = $state<TemplateSummary | null>(null);
	let deleteBusy = $state(false);
	async function remove() {
		const t = deleting;
		if (!t) return;
		deleteBusy = true;
		try {
			await api(`/api/templates/${t.id}`, { method: 'DELETE' });
			mine = mine.filter((x) => x.id !== t.id);
			note = `Deleted the template “${t.name}”.`;
		} catch (e) {
			useError = message(e, 'Could not delete the template.');
		} finally {
			deleteBusy = false;
			deleting = null;
		}
	}
</script>

<svelte:head><title>Templates</title></svelte:head>

{#snippet badge(t: TemplateSummary)}
	<span
		class="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium {t.kind === 'project'
			? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/80 dark:text-emerald-200'
			: 'bg-accent-soft text-accent'}"
		data-testid="template-kind"
	>
		{t.kind === 'project' ? 'Project' : 'Document'}
	</span>
{/snippet}

{#snippet card(t: TemplateSummary, payload: TemplatePayload | null)}
	<article
		class="group flex flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md"
		data-testid="template-card"
		data-template-id={t.id}
		data-kind={t.kind}
	>
		<button
			type="button"
			class="relative block h-48 w-full cursor-pointer overflow-hidden border-b border-border bg-bg/80 p-4 text-left transition-colors group-hover:bg-bg {focus}"
			aria-label="Preview {t.name}"
			onclick={() => void preview(t, payload)}
			data-testid="preview-template"
		>
			{#if payload}
				<div
					class="pointer-events-none text-[11px] leading-snug select-none [mask-image:linear-gradient(to_bottom,black_65%,transparent)]"
					aria-hidden="true"
				>
					<TemplatePreview {payload} compact />
				</div>
			{:else}
				<div class="flex h-full flex-col items-center justify-center gap-1.5 text-muted">
					<PageIcon icon={t.icon} kind={t.kind} class="text-4xl" />
					<span class="text-xs font-medium">Click to preview</span>
				</div>
			{/if}
			<span class="pointer-events-none absolute top-3 left-3 grid h-9 w-9 place-items-center rounded-xl border border-border/80 bg-surface/90 shadow-xs backdrop-blur-xs">
				<PageIcon icon={t.icon} kind={t.kind} class="text-lg leading-none" />
			</span>
			<span
				class="pointer-events-none absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-full border border-border bg-surface/95 px-2.5 py-1 text-[11px] font-medium text-text opacity-0 shadow-xs backdrop-blur-xs transition-opacity duration-150 group-hover:opacity-100"
				aria-hidden="true"
			>
				<Eye size={12} />
				Preview
			</span>
		</button>

		<div class="flex flex-1 flex-col gap-2.5 p-4">
			<div class="flex items-start justify-between gap-3">
				<div class="min-w-0 flex-1">
					<h3 class="text-[13px] font-medium tracking-tight text-text [overflow-wrap:anywhere]" data-testid="template-name-text">{t.name}</h3>
					<p class="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted [overflow-wrap:anywhere]" data-testid="template-description-text">
						{t.description || 'No description'}
					</p>
				</div>
				{@render badge(t)}
			</div>

			<div class="mt-auto flex items-center gap-2 pt-2">
				{#if !t.builtin}
					<button
						type="button"
						class="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-border bg-surface px-3 py-2 text-xs font-medium text-red-700 transition-colors hover:border-red-500/40 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/60 {focus}"
						onclick={() => (deleting = t)}
						aria-label="Delete template {t.name}"
						data-testid="delete-template"
					>
						<Trash2 size={12} aria-hidden="true" />
						Delete
					</button>
				{/if}
				<button
					type="button"
					class="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-text px-3.5 py-2 text-xs font-medium text-bg shadow-xs transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 {focus}"
					disabled={usingId !== null}
					onclick={() => void use(t)}
					aria-label="Use template {t.name}"
					data-testid="use-template"
				>
					{usingId === t.id ? 'Creating…' : 'Use template'}
				</button>
			</div>
		</div>
	</article>
{/snippet}

<div class="mx-auto max-w-5xl px-4 pb-12 pt-6 text-text sm:px-6" data-testid="templates-page">
	<header class="border-b border-border pb-4">
		<div class="flex flex-wrap items-end justify-between gap-3">
			<div>
				<p class="font-mono text-[10.5px] font-medium tracking-[0.1em] text-muted uppercase">Gallery</p>
				<h1 class="mt-0.5 text-xl font-semibold tracking-tight text-text">Templates</h1>
				<p class="mt-1 max-w-xl text-xs text-muted">
					Start from a ready-made structure, or save any page to reuse. Templates are always copied, never modified.
				</p>
			</div>
			<button type="button" class={primary} onclick={openSave} data-testid="save-as-template">
				<Plus size={14} aria-hidden="true" />
				Save a page as template
			</button>
		</div>
	</header>

	{#if parentTitle}
		<p class="mt-5 rounded-xl border border-accent/25 bg-accent-soft/50 px-3.5 py-2.5 text-sm text-text" data-testid="template-parent-note">
			The new page will be created inside <strong class="font-semibold">“{parentTitle}”</strong>.
		</p>
	{/if}
	{#if note}
		<p role="status" class="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200" data-testid="template-note">
			{note}
		</p>
	{/if}
	{#if useError}
		<p role="alert" class="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300" data-testid="template-error">
			{useError}
		</p>
	{/if}

	<!-- Filter & Search toolbar -->
	<div class="mt-6 flex flex-wrap items-center justify-between gap-3">
		<div class="relative min-w-0 flex-1 basis-60 max-w-md">
			<label for="template-search" class="sr-only">Search templates</label>
			<Search size={15} class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" aria-hidden="true" />
			<input
				id="template-search"
				type="search"
				bind:value={query}
				placeholder="Search templates…"
				autocomplete="off"
				class="block w-full rounded-xl border border-border bg-surface py-2 pr-3 pl-9 text-sm text-text shadow-xs placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/20"
				data-testid="template-search"
			/>
		</div>
		<div class="inline-flex rounded-xl border border-border bg-surface-alt/60 p-1" role="group" aria-label="Show">
			{#each KINDS as [value, label] (value)}
				<button
					type="button"
					aria-pressed={kind === value}
					class="cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all duration-150 {focus} {kind === value
						? 'bg-surface text-text shadow-xs'
						: 'text-muted hover:text-text'}"
					onclick={() => (kind = value)}
					data-testid="template-filter-{value}"
				>
					{label}
				</button>
			{/each}
		</div>
	</div>

	<!-- Built-in templates -->
	<section class="mt-8" aria-labelledby="builtin-title" data-testid="builtin-templates">
		<div class="flex items-center justify-between">
			<h2 id="builtin-title" class="text-xs font-semibold tracking-wider text-muted uppercase">Built-in templates</h2>
			<span class="rounded-full bg-surface-alt px-2.5 py-0.5 font-mono text-[11px] font-medium text-muted">{shownBuiltin.length}</span>
		</div>
		<div class="mt-4 grid gap-5 md:grid-cols-2">
			{#each shownBuiltin as t (t.summary.id)}
				{@render card(t.summary, t.payload)}
			{/each}
		</div>
		{#if shownBuiltin.length === 0}
			<p class="mt-4 rounded-xl border border-dashed border-border bg-surface-alt/30 px-4 py-8 text-center text-sm text-muted" data-testid="no-builtin-match">
				No built-in template matches your filter.
			</p>
		{/if}
	</section>

	<!-- My templates -->
	<section class="mt-12" aria-labelledby="mine-title" data-testid="my-templates">
		<div class="flex items-center justify-between">
			<h2 id="mine-title" class="text-xs font-semibold tracking-wider text-muted uppercase">My templates</h2>
			<span class="rounded-full bg-surface-alt px-2.5 py-0.5 font-mono text-[11px] font-medium text-muted">{shownMine.length}</span>
		</div>
		{#if mine.length === 0}
			<div class="mt-3.5 rounded-2xl border border-dashed border-border bg-surface-alt/30 px-6 py-12 text-center" data-testid="no-my-templates">
				<div class="mx-auto grid h-11 w-11 place-items-center rounded-2xl bg-surface text-muted shadow-xs ring-1 ring-border">
					<LayoutTemplate size={20} aria-hidden="true" />
				</div>
				<p class="mt-3.5 text-sm font-semibold text-text">No custom templates yet</p>
				<p class="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted">
					Save any document or project you reuse often to keep its exact layout, properties, and rows ready to copy.
				</p>
				<button type="button" class="mt-4 {secondary}" onclick={openSave}>
					<Plus size={14} aria-hidden="true" />
					Save your first template
				</button>
			</div>
		{:else}
			<div class="mt-4 grid gap-5 md:grid-cols-2">
				{#each shownMine as t (t.id)}
					{@render card(t, null)}
				{/each}
			</div>
			{#if shownMine.length === 0}
				<p class="mt-4 rounded-xl border border-dashed border-border bg-surface-alt/30 px-4 py-8 text-center text-sm text-muted">
					None of your templates match your filter.
				</p>
			{/if}
		{/if}
	</section>
</div>

<Dialog.Root
	open={Boolean(previewing)}
	onOpenChange={(v) => {
		if (!v) previewing = null;
	}}
>
	<Dialog.Portal>
		<Dialog.Overlay forceMount>
			{#snippet child({ props, open })}
				{#if open}
					<div {...props} transition:fade={{ duration: 160 }} class="fixed inset-0 z-80 bg-black/55 backdrop-blur-[6px]"></div>
				{/if}
			{/snippet}
		</Dialog.Overlay>
		<Dialog.Content forceMount>
			{#snippet child({ props, open })}
				{#if open && previewing}
					<div
						{...props}
						transition:fly={{ y: 12, duration: 220, easing: cubicOut }}
						class="studio-popover fixed top-1/2 left-1/2 z-85 flex max-h-[88vh] w-[min(44rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-border text-text outline-none"
						data-testid="template-preview-dialog"
					>
						<div class="studio-dot-grid flex items-start gap-3 border-b border-border p-5">
							<span class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface shadow-xs ring-1 ring-border">
								<PageIcon icon={previewing.summary.icon} kind={previewing.summary.kind} class="text-xl leading-none" />
							</span>
							<div class="min-w-0 flex-1">
								<Dialog.Title class="text-base font-semibold [overflow-wrap:anywhere]">{previewing.summary.name}</Dialog.Title>
								<p class="mt-0.5 text-sm text-muted [overflow-wrap:anywhere]">{previewing.summary.description || 'No description'}</p>
								<div class="mt-2">{@render badge(previewing.summary)}</div>
							</div>
							<Dialog.Close
								type="button"
								class="cursor-pointer rounded-lg p-1.5 text-muted hover:bg-surface-alt hover:text-text {focus}"
								aria-label="Close preview"
								onclick={() => (previewing = null)}
								data-testid="preview-close"
							>
								<X size={18} />
							</Dialog.Close>
						</div>
						<div class="min-h-0 flex-1 overflow-y-auto p-6 text-sm" data-testid="template-preview-body">
							{#if previewing.payload}
								<TemplatePreview payload={previewing.payload} />
							{:else if previewing.error}
								<p role="alert" class="text-red-700 dark:text-red-400">{previewing.error}</p>
							{:else}
								<p class="text-muted" role="status">Loading…</p>
							{/if}
						</div>
						<div class="flex justify-end gap-2 border-t border-border bg-surface-alt/25 px-5 py-3.5">
							<Dialog.Close type="button" class={secondary} onclick={() => (previewing = null)} data-testid="preview-cancel">
								Close
							</Dialog.Close>
							<button
								type="button"
								class={primary}
								disabled={usingId !== null || !previewing.payload}
								onclick={() => previewing && void use(previewing.summary)}
								data-testid="preview-use"
							>
								{usingId === previewing.summary.id ? 'Creating…' : 'Use template'}
							</button>
						</div>
					</div>
				{/if}
			{/snippet}
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>

<Dialog.Root
	open={saving}
	onOpenChange={(v) => {
		if (!v) saving = false;
	}}
>
	<Dialog.Portal>
		<Dialog.Overlay forceMount>
			{#snippet child({ props, open })}
				{#if open}
					<div {...props} transition:fade={{ duration: 160 }} class="fixed inset-0 z-80 bg-black/55 backdrop-blur-[6px]"></div>
				{/if}
			{/snippet}
		</Dialog.Overlay>
		<Dialog.Content forceMount>
			{#snippet child({ props, open })}
				{#if open}
					<div
						{...props}
						transition:fly={{ y: 12, duration: 220, easing: cubicOut }}
						class="studio-popover fixed top-1/2 left-1/2 z-85 flex max-h-[88vh] w-[min(34rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-border text-text outline-none"
						data-testid="save-template-dialog"
					>
						<div class="studio-dot-grid border-b border-border p-5">
							<Dialog.Title class="text-base font-semibold">Save a page as template</Dialog.Title>
							<p class="mt-1 text-xs leading-relaxed text-muted">
								Pick one of your pages. A snapshot of its content (projects keep properties and up to 500 rows) is saved; the original page stays untouched.
							</p>
						</div>
						<div class="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
							<div class="relative">
								<label for="template-page-search" class="sr-only">Search your pages</label>
								<Search size={14} class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" aria-hidden="true" />
								<input
									id="template-page-search"
									type="search"
									bind:value={pageQuery}
									placeholder="Search your pages…"
									autocomplete="off"
									class="block w-full rounded-xl border border-border py-2 pr-3 pl-9 text-sm"
									data-testid="template-page-search"
								/>
							</div>
							<fieldset>
								<legend class="sr-only">Page to save</legend>
								<ul class="max-h-56 divide-y divide-border overflow-y-auto rounded-xl border border-border" data-testid="template-page-list">
									{#each candidates.slice(0, SHOWN_PAGES) as p (p.id)}
										<li>
											<label class="flex cursor-pointer items-center gap-2.5 px-3 py-2.5 text-sm transition-colors hover:bg-surface-alt has-[:checked]:bg-accent-soft/50">
												<input
													type="radio"
													name="template-page"
													value={p.id}
													bind:group={pickedId}
													onchange={() => (name = (p.title || '').slice(0, MAX_TEMPLATE_NAME))}
													class="accent-accent"
													data-testid="template-page-option"
													data-page-id={p.id}
												/>
												<PageIcon icon={p.icon} kind={p.kind} />
												<span class="min-w-0 flex-1 truncate font-medium">{p.title || 'Untitled'}</span>
												<span class="shrink-0 rounded-full bg-surface-alt px-2 py-0.5 text-[11px] text-muted">
													{p.kind === 'project' ? 'Project' : 'Document'}
												</span>
											</label>
										</li>
									{:else}
										<li class="px-3 py-6 text-center text-sm text-muted" data-testid="template-page-none">
											{workspace.pages.length === 0 ? 'You have no pages yet.' : 'No page matches.'}
										</li>
									{/each}
								</ul>
								{#if candidates.length > SHOWN_PAGES}
									<p class="mt-1.5 text-xs text-muted">Showing the {SHOWN_PAGES} most recent of {candidates.length}. Search to narrow the list.</p>
								{/if}
							</fieldset>
							{#if pickedId}
								<div class="space-y-3 border-t border-border pt-3">
									<div>
										<label for="template-name" class="text-sm font-medium">Template name</label>
										<input
											id="template-name"
											type="text"
											bind:value={name}
											maxlength={MAX_TEMPLATE_NAME}
											placeholder="Name"
											class="mt-1 block w-full rounded-xl border border-border text-sm"
											data-testid="template-name"
										/>
									</div>
									<div>
										<label for="template-description" class="text-sm font-medium">Description <span class="font-normal text-muted">(optional)</span></label>
										<textarea
											id="template-description"
											bind:value={description}
											maxlength={MAX_TEMPLATE_DESCRIPTION}
											rows="2"
											placeholder="What is it for?"
											class="mt-1 block w-full rounded-xl border border-border text-sm"
											data-testid="template-description"
										></textarea>
									</div>
								</div>
							{/if}
							{#if saveError}<p role="alert" class="text-sm text-red-700 dark:text-red-400" data-testid="save-template-error">{saveError}</p>{/if}
						</div>
						<div class="flex justify-end gap-2 border-t border-border bg-surface-alt/25 px-5 py-3.5">
							<Dialog.Close type="button" class={secondary} onclick={() => (saving = false)} data-testid="save-template-cancel">
								Cancel
							</Dialog.Close>
							<button type="button" class={primary} disabled={!pickedId || saveBusy} onclick={() => void save()} data-testid="save-template-confirm">
								{saveBusy ? 'Saving…' : 'Save template'}
							</button>
						</div>
					</div>
				{/if}
			{/snippet}
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>

{#if deleting}
	<ConfirmDialog
		title="Delete this template?"
		message="“{deleting.name}” is removed from your templates. Pages that were already created from it are not affected."
		confirmLabel="Delete template"
		danger
		busy={deleteBusy}
		onconfirm={() => void remove()}
		oncancel={() => (deleting = null)}
	/>
{/if}
