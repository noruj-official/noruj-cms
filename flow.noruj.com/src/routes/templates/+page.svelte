<script lang="ts">
	import { Dialog } from 'bits-ui';
	import { X } from '@lucide/svelte';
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
		summary: { id: t.id, name: t.name, description: t.description, kind: t.kind, icon: t.icon, builtin: true, created_at: null, category: t.category } satisfies TemplateSummary,
		payload: (t.kind === 'doc' ? { title: t.title, icon: t.icon, content: t.content } : { title: t.title, icon: t.icon, schema: t.schema, rows: t.rows }) as TemplatePayload
	}));
	let mine = $state<TemplateSummary[]>(untrack(() => data.mine));

	const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
	/** `/templates?parent=<page id>`: the new page is created inside that document. */
	const parentId = $derived.by(() => {
		const raw = page.url.searchParams.get('parent');
		return raw && UUID.test(raw) ? raw : null;
	});
	const parentTitle = $derived(parentId ? (workspace.byId(parentId)?.title || 'Untitled') : null);

	const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);
	const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400';
	const primary = `rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-60 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-300 ${focus}`;
	const secondary = `rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-100 disabled:opacity-60 dark:border-neutral-600 dark:hover:bg-neutral-800 ${focus}`;

	// ---------------------------------------------------------------------------------------------- filter
	let query = $state('');
	let kind = $state<'all' | 'doc' | 'database'>('all');
	const matches = (t: TemplateSummary) => (kind === 'all' || t.kind === kind) && (query.trim() === '' || `${t.name} ${t.description}`.toLowerCase().includes(query.trim().toLowerCase()));
	const shownBuiltin = $derived(builtin.filter((t) => matches(t.summary)));
	const shownMine = $derived(mine.filter(matches));
	const KINDS = [
		['all', 'All'],
		['doc', 'Documents'],
		['database', 'Databases']
	] as const;

	// ---------------------------------------------------------------------------------------------- use
	let usingId = $state<string | null>(null);
	let useError = $state<string | null>(null);
	async function use(t: TemplateSummary) {
		usingId = t.id;
		useError = null;
		try {
			const r = await api<{ url: string }>(`/api/templates/${t.id}/use`, { method: 'POST', json: parentId ? { parent_id: parentId } : {} });
			await workspace.refresh(); // the new page appears in the sidebar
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
			if (previewing?.summary.id === t.id) previewing = { summary: t, payload: null, error: message(e, 'Could not load the preview.') };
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
			.filter((p) => pageQuery.trim() === '' || (p.title || 'Untitled').toLowerCase().includes(pageQuery.trim().toLowerCase()))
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
			const t = await api<TemplateSummary>('/api/templates', { method: 'POST', json: { page_id: pickedId, name: name.trim() || undefined, description: description.trim() || undefined } });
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
		class="inline-block rounded-full px-2 py-0.5 text-xs font-medium {t.kind === 'database' ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200' : 'bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200'}"
		data-testid="template-kind">{t.kind === 'database' ? 'Database' : 'Document'}</span
	>
{/snippet}

{#snippet card(t: TemplateSummary, payload: TemplatePayload | null)}
	<article class="group flex flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white transition-shadow hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900" data-testid="template-card" data-template-id={t.id} data-kind={t.kind}>
		<button
			type="button"
			class="relative block h-44 w-full overflow-hidden border-b border-neutral-200 bg-neutral-50 p-3 text-left dark:border-neutral-800 dark:bg-neutral-950 {focus}"
			aria-label="Preview {t.name}"
			onclick={() => void preview(t, payload)}
			data-testid="preview-template"
		>
			{#if payload}
				<div class="pointer-events-none text-[11px] leading-snug select-none [mask-image:linear-gradient(to_bottom,black_65%,transparent)]" aria-hidden="true">
					<TemplatePreview {payload} compact />
				</div>
			{:else}
				<div class="flex h-full flex-col items-center justify-center gap-1 text-neutral-600 dark:text-neutral-400">
					<PageIcon icon={t.icon} kind={t.kind} class="text-4xl" />
					<span class="text-xs">Click to preview</span>
				</div>
			{/if}
		</button>
		<div class="flex flex-1 flex-col gap-3 p-4">
			<div class="flex items-start gap-3">
				<PageIcon icon={t.icon} kind={t.kind} class="text-2xl leading-none" />
				<div class="min-w-0 flex-1">
					<h3 class="font-semibold [overflow-wrap:anywhere]" data-testid="template-name-text">{t.name}</h3>
					<p class="mt-0.5 text-sm text-neutral-600 [overflow-wrap:anywhere] dark:text-neutral-400" data-testid="template-description-text">{t.description || 'No description'}</p>
				</div>
			</div>
			<div class="mt-auto flex flex-wrap items-center justify-between gap-2">
				{@render badge(t)}
				<div class="flex gap-2">
					{#if !t.builtin}
						<button type="button" class="{secondary} text-red-700 dark:text-red-400" onclick={() => (deleting = t)} aria-label="Delete template {t.name}" data-testid="delete-template">Delete</button>
					{/if}
					<button type="button" class={primary} disabled={usingId !== null} onclick={() => void use(t)} aria-label="Use template {t.name}" data-testid="use-template">{usingId === t.id ? 'Creating…' : 'Use template'}</button>
				</div>
			</div>
		</div>
	</article>
{/snippet}

<div class="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10" data-testid="templates-page">
	<div class="flex flex-wrap items-start justify-between gap-3">
		<div>
			<h1 class="text-2xl font-semibold">Templates</h1>
			<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">Start from a ready-made page, or save one of yours to use again. A template is only copied: it is never changed.</p>
		</div>
		<button type="button" class={primary} onclick={openSave} data-testid="save-as-template">Save a page as template</button>
	</div>

	{#if parentTitle}
		<p class="mt-4 rounded-md bg-neutral-100 px-3 py-2 text-sm text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200" data-testid="template-parent-note">The new page will be created inside “{parentTitle}”.</p>
	{/if}
	{#if note}<p role="status" class="mt-4 text-sm text-green-800 dark:text-green-300" data-testid="template-note">{note}</p>{/if}
	{#if useError}<p role="alert" class="mt-4 text-sm text-red-700 dark:text-red-400" data-testid="template-error">{useError}</p>{/if}

	<div class="mt-6 flex flex-wrap items-center gap-3">
		<div class="min-w-0 flex-1 basis-56">
			<label for="template-search" class="sr-only">Search templates</label>
			<input id="template-search" type="search" bind:value={query} placeholder="Search templates" autocomplete="off" class="block w-full rounded-md border-neutral-300 text-sm" data-testid="template-search" />
		</div>
		<div class="flex gap-1" role="group" aria-label="Show">
			{#each KINDS as [value, label] (value)}
				<button
					type="button"
					aria-pressed={kind === value}
					class="rounded-full border px-3 py-1 text-sm {focus} {kind === value ? 'border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900' : 'border-neutral-300 hover:bg-neutral-100 dark:border-neutral-600 dark:hover:bg-neutral-800'}"
					onclick={() => (kind = value)}
					data-testid="template-filter-{value}">{label}</button
				>
			{/each}
		</div>
	</div>

	<section class="mt-8" aria-labelledby="builtin-title" data-testid="builtin-templates">
		<h2 id="builtin-title" class="text-sm font-semibold tracking-wide text-neutral-600 uppercase dark:text-neutral-400">Built-in templates</h2>
		<div class="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
			{#each shownBuiltin as t (t.summary.id)}
				{@render card(t.summary, t.payload)}
			{/each}
		</div>
		{#if shownBuiltin.length === 0}<p class="mt-3 text-sm text-neutral-600 dark:text-neutral-400" data-testid="no-builtin-match">No built-in template matches.</p>{/if}
	</section>

	<section class="mt-10" aria-labelledby="mine-title" data-testid="my-templates">
		<h2 id="mine-title" class="text-sm font-semibold tracking-wide text-neutral-600 uppercase dark:text-neutral-400">My templates</h2>
		{#if mine.length === 0}
			<div class="mt-3 rounded-xl border border-dashed border-neutral-300 px-4 py-8 text-center dark:border-neutral-700" data-testid="no-my-templates">
				<p class="font-medium">No templates of your own yet</p>
				<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">Open a page you like, then use “Save a page as template” to keep its structure for later.</p>
			</div>
		{:else}
			<div class="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
				{#each shownMine as t (t.id)}
					{@render card(t, null)}
				{/each}
			</div>
			{#if shownMine.length === 0}<p class="mt-3 text-sm text-neutral-600 dark:text-neutral-400">None of your templates match.</p>{/if}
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
					<div
						{...props}
						transition:fade={{ duration: 150 }}
						class="fixed inset-0 z-80 bg-black/45 backdrop-blur-[4px]"
					></div>
				{/if}
			{/snippet}
		</Dialog.Overlay>
		<Dialog.Content forceMount>
			{#snippet child({ props, open })}
				{#if open && previewing}
					<div
						{...props}
						transition:fly={{ y: 12, duration: 200, easing: cubicOut }}
						class="fixed top-1/2 left-1/2 z-85 flex max-h-[88vh] w-[min(42rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-border bg-surface text-text shadow-2xl outline-none"
						data-testid="template-preview-dialog"
					>
						<div class="flex items-start gap-3 border-b border-border p-4">
							<PageIcon icon={previewing.summary.icon} kind={previewing.summary.kind} class="text-2xl leading-none" />
							<div class="min-w-0 flex-1">
								<Dialog.Title class="text-base font-semibold [overflow-wrap:anywhere]">{previewing.summary.name}</Dialog.Title>
								<p class="mt-0.5 text-sm text-muted [overflow-wrap:anywhere]">{previewing.summary.description || 'No description'}</p>
								<div class="mt-2">{@render badge(previewing.summary)}</div>
							</div>
							<Dialog.Close type="button" class="cursor-pointer rounded-md p-1.5 text-muted hover:bg-surface-alt hover:text-text {focus}" aria-label="Close preview" onclick={() => (previewing = null)} data-testid="preview-close">
								<X size={18} />
							</Dialog.Close>
						</div>
						<div class="min-h-0 flex-1 overflow-y-auto p-5 text-sm" data-testid="template-preview-body">
							{#if previewing.payload}
								<TemplatePreview payload={previewing.payload} />
							{:else if previewing.error}
								<p role="alert" class="text-red-700 dark:text-red-400">{previewing.error}</p>
							{:else}
								<p class="text-muted" role="status">Loading…</p>
							{/if}
						</div>
						<div class="flex justify-end gap-2 border-t border-border p-3">
							<Dialog.Close type="button" class={secondary} onclick={() => (previewing = null)} data-testid="preview-cancel">Close</Dialog.Close>
							<button type="button" class={primary} disabled={usingId !== null || (!previewing.payload)} onclick={() => previewing && void use(previewing.summary)} data-testid="preview-use">{usingId === previewing.summary.id ? 'Creating…' : 'Use template'}</button>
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
					<div
						{...props}
						transition:fade={{ duration: 150 }}
						class="fixed inset-0 z-80 bg-black/45 backdrop-blur-[4px]"
					></div>
				{/if}
			{/snippet}
		</Dialog.Overlay>
		<Dialog.Content forceMount>
			{#snippet child({ props, open })}
				{#if open}
					<div
						{...props}
						transition:fly={{ y: 12, duration: 200, easing: cubicOut }}
						class="fixed top-1/2 left-1/2 z-85 flex max-h-[88vh] w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-border bg-surface text-text shadow-2xl outline-none"
						data-testid="save-template-dialog"
					>
						<div class="border-b border-border p-4">
							<Dialog.Title class="text-base font-semibold">Save a page as template</Dialog.Title>
							<p class="mt-1 text-sm text-muted">Pick one of your pages. A copy of its content (a database also keeps its properties and up to 500 rows) is stored; the page itself is not changed.</p>
						</div>
						<div class="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
							<div>
								<label for="template-page-search" class="sr-only">Search your pages</label>
								<input id="template-page-search" type="search" bind:value={pageQuery} placeholder="Search your pages" autocomplete="off" class="block w-full rounded-lg border-border text-sm" data-testid="template-page-search" />
							</div>
							<fieldset>
								<legend class="sr-only">Page to save</legend>
								<ul class="max-h-56 divide-y divide-border overflow-y-auto rounded-lg border border-border" data-testid="template-page-list">
									{#each candidates.slice(0, SHOWN_PAGES) as p (p.id)}
										<li>
											<label class="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm hover:bg-surface-alt has-[:checked]:bg-surface-alt">
												<input type="radio" name="template-page" value={p.id} bind:group={pickedId} onchange={() => (name = (p.title || '').slice(0, MAX_TEMPLATE_NAME))} data-testid="template-page-option" data-page-id={p.id} />
												<PageIcon icon={p.icon} kind={p.kind} />
												<span class="min-w-0 flex-1 truncate">{p.title || 'Untitled'}</span>
												<span class="shrink-0 text-xs text-muted">{p.kind === 'database' ? 'Database' : 'Document'}</span>
											</label>
										</li>
									{:else}
										<li class="px-3 py-4 text-center text-sm text-muted" data-testid="template-page-none">{workspace.pages.length === 0 ? 'You have no pages yet.' : 'No page matches.'}</li>
									{/each}
								</ul>
								{#if candidates.length > SHOWN_PAGES}<p class="mt-1 text-xs text-muted">Showing the {SHOWN_PAGES} most recent of {candidates.length}. Search to narrow the list.</p>{/if}
							</fieldset>
							{#if pickedId}
								<div class="space-y-3">
									<div>
										<label for="template-name" class="text-sm font-medium">Template name</label>
										<input id="template-name" type="text" bind:value={name} maxlength={MAX_TEMPLATE_NAME} placeholder="Name" class="mt-1 block w-full rounded-lg border-border text-sm" data-testid="template-name" />
									</div>
									<div>
										<label for="template-description" class="text-sm font-medium">Description <span class="font-normal text-muted">(optional)</span></label>
										<textarea id="template-description" bind:value={description} maxlength={MAX_TEMPLATE_DESCRIPTION} rows="2" placeholder="What is it for?" class="mt-1 block w-full rounded-lg border-border text-sm" data-testid="template-description"></textarea>
									</div>
								</div>
							{/if}
							{#if saveError}<p role="alert" class="text-sm text-red-700 dark:text-red-400" data-testid="save-template-error">{saveError}</p>{/if}
						</div>
						<div class="flex justify-end gap-2 border-t border-border p-3">
							<Dialog.Close type="button" class={secondary} onclick={() => (saving = false)} data-testid="save-template-cancel">Cancel</Dialog.Close>
							<button type="button" class={primary} disabled={!pickedId || saveBusy} onclick={() => void save()} data-testid="save-template-confirm">{saveBusy ? 'Saving…' : 'Save template'}</button>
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
