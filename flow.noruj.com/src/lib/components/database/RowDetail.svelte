<script lang="ts">
	import { goto } from '$app/navigation';
	import { ArrowLeft, ArrowUpRight, ChevronDown, ChevronUp, Globe, X } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { dbApi, uploadImage } from '#lib/api.js';
	import Select from '#lib/components/ui/Select.svelte';
	import type { RowFull } from '#lib/db/types.js';
	import { iconFileKey } from '#lib/page-icon.js';
	import { COVER_PRESETS, type CoverPreset } from '#lib/page-settings.js';
	import { workspace } from '#lib/workspace.svelte.js';
	import CoverMenu from '../page/CoverMenu.svelte';
	import { COVER_CLASS } from '../page/covers.js';
	import { loadEditor, loadedEditor, type EditorComponent } from '../page/editor-loader.js';
	import EmojiPicker from '../page/EmojiPicker.svelte';
	import PageIcon from '../page/PageIcon.svelte';
	import PublishLabSheet from '../page/PublishLabSheet.svelte';
	import Cell from './cells/Cell.svelte';
	import type { DatabaseStore } from './store.svelte.js';

	let {
		store,
		rowId,
		fullPage = false,
		initialRow = null,
		onclose
	}: {
		store: DatabaseStore;
		rowId: string;
		fullPage?: boolean;
		initialRow?: RowFull | null;
		onclose?: () => void;
	} = $props();

	const row = $derived(store.rowById(rowId));
	const readonly = $derived(store.readOnly);
	const pageTitle = $derived(workspace.pages.find((p) => p.id === store.pageId)?.title || 'project');
	const titleProp = $derived(store.titleProperty);
	const sprintOptions = $derived([
		{ value: '', label: 'Backlog (no sprint)' },
		...store.sprints.map((s) => ({
			value: s.id,
			label: s.status === 'active' ? `● ${s.name}` : s.name
		}))
	]);
	const extraProps = $derived(store.properties.filter((p) => p.id !== titleProp?.id));
	// Previous / next row in the order the active view shows them.
	const order = $derived(store.visibleRows);
	const position = $derived(order.findIndex((r) => r.id === rowId));
	const prevRow = $derived(position > 0 ? order[position - 1] : undefined);
	const nextRow = $derived(position >= 0 ? order[position + 1] : undefined);

	function openOther(id: string) {
		if (fullPage) void goto(`/p/${store.pageId}/r/${id}`);
		else store.openRow(id);
	}

	let iconMenuOpen = $state(false);
	let coverMenuOpen = $state(false);
	let publishOpen = $state(false);
	let publishNote = $state<string | null>(null);
	let coverInput = $state<HTMLInputElement>();
	let uploadError = $state<string | null>(null);

	let EditorComp = $state.raw<EditorComponent | undefined>(untrack(() => loadedEditor()));
	let editorHost = $state<HTMLElement>();
	let bodyLoadedFor = $state<string | null>(untrack(() => (initialRow?.id === rowId ? rowId : null)));
	let bodyContent = $state.raw<unknown>(untrack(() => (initialRow?.id === rowId ? initialRow.content : null)));
	let bodyError = $state<string | null>(null);
	let bodyTimer: ReturnType<typeof setTimeout> | null = null;
	let pendingBody: { id: string; content: unknown } | null = null;

	const coverPreset = $derived(
		row?.cover && (COVER_PRESETS as readonly string[]).includes(row.cover) ? (row.cover as CoverPreset) : null
	);
	const coverKey = $derived(row?.cover && !coverPreset ? iconFileKey(row.cover) : null);

	function isEmptyDoc(doc: unknown): boolean {
		if (!doc || typeof doc !== 'object') return true;
		const c = (doc as { content?: unknown[] }).content;
		if (!Array.isArray(c) || c.length === 0) return true;
		if (c.length === 1) {
			const first = c[0] as { type?: string; content?: unknown[] } | undefined;
			if (first?.type === 'paragraph' && (!Array.isArray(first.content) || first.content.length === 0)) return true;
		}
		return false;
	}

	function flushBody() {
		if (bodyTimer) {
			clearTimeout(bodyTimer);
			bodyTimer = null;
		}
		if (pendingBody) {
			const { id, content } = pendingBody;
			pendingBody = null;
			store.patchRow(id, { content: isEmptyDoc(content) ? null : content });
		}
	}

	function onBodyChange(json: unknown) {
		if (readonly) return;
		pendingBody = { id: rowId, content: json };
		if (bodyTimer) clearTimeout(bodyTimer);
		bodyTimer = setTimeout(() => flushBody(), 400);
	}

	$effect(() => {
		store.flushHooks.add(flushBody);
		return () => {
			store.flushHooks.delete(flushBody);
			flushBody();
		};
	});

	$effect(() => {
		if (!EditorComp) {
			void loadEditor().then((c) => (EditorComp = c)).catch(() => {});
		}
	});

	$effect(() => {
		const id = rowId;
		if (bodyLoadedFor === id) return;
		bodyError = null;
		let cancelled = false;
		void dbApi
			.getRow(id)
			.then((full) => {
				if (cancelled) return;
				bodyContent = full.content;
				bodyLoadedFor = id;
			})
			.catch((e) => {
				if (cancelled) return;
				bodyError = e instanceof Error ? e.message : 'Could not load row body';
			});
		return () => {
			cancelled = true;
			flushBody();
		};
	});

	// Sync editable state to Tiptap when readOnly changes.
	$effect(() => {
		const host = editorHost;
		const editable = !readonly;
		void EditorComp;
		void bodyLoadedFor;
		if (!host) return;
		queueMicrotask(() => {
			const dom = host.querySelector<HTMLElement & { editor?: { isEditable: boolean; setEditable(e: boolean, emit?: boolean): void } }>('.tiptap');
			if (dom?.editor && dom.editor.isEditable !== editable) dom.editor.setEditable(editable, false);
		});
	});

	async function onCoverUpload(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file || !row) return;
		uploadError = null;
		try {
			const uploaded = await uploadImage(file);
			store.patchRow(row.id, { cover: `file:${uploaded.key}` });
			coverMenuOpen = false;
		} catch (err) {
			uploadError = err instanceof Error ? err.message : 'Upload failed';
		}
	}

	async function duplicateAndOpen() {
		if (!row || readonly) return;
		const copy = await store.duplicateRow(row.id);
		if (!copy) return;
		if (fullPage) await goto(`/p/${store.pageId}/r/${copy.id}`);
		else store.openRow(copy.id);
	}

	function deleteAndClose() {
		if (!row || readonly) return;
		store.deleteRows([row.id]);
		if (fullPage) void goto(`/p/${store.pageId}`);
		else onclose?.();
	}
</script>

<div class="flex flex-col" data-testid="db-row-detail" data-row-id={rowId}>
	<!-- Top bar -->
	<div class="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
		<div class="flex items-center gap-2">
			{#if fullPage}
				<a
					href="/p/{store.pageId}"
					class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm text-muted hover:bg-surface-alt hover:text-text"
					data-testid="db-row-back"
				>
					<ArrowLeft size={14} aria-hidden="true" />
					Back to {pageTitle}
				</a>
			{:else}
				<a
					href="/p/{store.pageId}/r/{rowId}"
					class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm text-muted hover:bg-surface-alt hover:text-text"
					data-testid="db-row-open-full"
				>
					Open full page
					<ArrowUpRight size={14} aria-hidden="true" />
				</a>
			{/if}
			{#if position >= 0}
				<span class="flex items-center" role="group" aria-label="Move between rows">
					<button
						type="button"
						class="inline-flex items-center justify-center rounded-md px-2 py-1 text-sm text-muted hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-40 max-sm:min-h-10 max-sm:px-3"
						aria-label="Previous row"
						disabled={!prevRow}
						onclick={() => prevRow && openOther(prevRow.id)}
						data-testid="db-row-prev"
					>
						<ChevronUp size={15} aria-hidden="true" />
					</button>
					<button
						type="button"
						class="inline-flex items-center justify-center rounded-md px-2 py-1 text-sm text-muted hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-40 max-sm:min-h-10 max-sm:px-3"
						aria-label="Next row"
						disabled={!nextRow}
						onclick={() => nextRow && openOther(nextRow.id)}
						data-testid="db-row-next"
					>
						<ChevronDown size={15} aria-hidden="true" />
					</button>
				</span>
			{/if}
		</div>

		<div class="flex items-center gap-1">
			{#if !readonly && row}
				<button
					type="button"
					class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted hover:bg-surface-alt hover:text-text max-sm:min-h-10"
					onclick={() => (publishOpen = true)}
					data-testid="db-row-publish"
				>
					<Globe size={13} aria-hidden="true" />
					Publish
				</button>
				<button
					type="button"
					class="rounded-md px-2 py-1 text-xs text-muted hover:bg-surface-alt hover:text-text max-sm:min-h-10"
					onclick={() => void duplicateAndOpen()}
					data-testid="db-row-duplicate"
				>
					Duplicate
				</button>
				<button
					type="button"
					class="rounded-md px-2 py-1 text-xs text-red-700 hover:bg-red-50 max-sm:min-h-10 dark:text-red-300 dark:hover:bg-red-950"
					onclick={deleteAndClose}
					data-testid="db-row-delete"
				>
					Delete
				</button>
			{/if}
			{#if onclose}
				<button
					type="button"
					class="inline-flex items-center justify-center rounded-md px-2 py-1 text-sm text-muted hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none max-sm:min-h-10 max-sm:px-3"
					aria-label="Close row details"
					onclick={onclose}
					data-testid="db-row-peek-close"
				>
					<X size={16} aria-hidden="true" />
				</button>
			{/if}
		</div>
	</div>

	{#if !row}
		<p class="p-6 text-sm text-muted" role="status" data-testid="db-row-missing">Row not found.</p>
	{:else}
		<!-- Cover -->
		{#if coverPreset}
			<div class="h-28 w-full {COVER_CLASS[coverPreset]}" data-testid="db-row-cover"></div>
		{:else if coverKey}
			<img src="/api/files/{coverKey}" alt="" class="h-32 w-full object-cover" data-testid="db-row-cover" />
		{/if}

		<div class="mx-auto w-full max-w-3xl px-5 py-5 max-sm:px-4">
			<!-- Icon & cover controls -->
			{#if !readonly}
				<div class="relative mb-2 flex flex-wrap items-center gap-2 text-xs">
					<div class="relative">
						<button
							type="button"
							class="rounded px-2 py-1 text-muted hover:bg-surface-alt hover:text-text"
							onclick={() => (iconMenuOpen = !iconMenuOpen)}
							data-testid="db-row-icon-btn"
						>
							{row.icon ? 'Change icon' : '+ Add icon'}
						</button>
						{#if iconMenuOpen}
							<div class="absolute top-full left-0 z-30 mt-1">
								<EmojiPicker
									current={row.icon}
									onpick={(icon) => {
										store.patchRow(row.id, { icon });
										iconMenuOpen = false;
									}}
									onclose={() => (iconMenuOpen = false)}
								/>
							</div>
						{/if}
					</div>

					<!-- not "relative": the cover menu is right-aligned to the whole row, so it never hangs out of the peek on the left -->
					<div>
						<button
							type="button"
							class="rounded px-2 py-1 text-muted hover:bg-surface-alt hover:text-text"
							onclick={() => (coverMenuOpen = !coverMenuOpen)}
							data-testid="db-row-cover-btn"
						>
							{row.cover ? 'Change cover' : '+ Add cover'}
						</button>
						{#if coverMenuOpen}
							<CoverMenu
								preset={coverPreset}
								hasCover={!!row.cover}
								onpreset={(p) => {
									store.patchRow(row.id, { cover: p });
									coverMenuOpen = false;
								}}
								onupload={() => coverInput?.click()}
								onremove={() => {
									store.patchRow(row.id, { cover: null });
									coverMenuOpen = false;
								}}
								onclose={() => (coverMenuOpen = false)}
							/>
						{/if}
						<input bind:this={coverInput} type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/avif" class="hidden" onchange={onCoverUpload} />
					</div>
				</div>
			{/if}

			{#if publishNote}
				<p class="mb-3 rounded-lg bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300" role="status">
					{publishNote}
				</p>
			{/if}

			{#if uploadError}
				<p class="mb-2 text-xs text-red-600 dark:text-red-400" role="alert">{uploadError}</p>
			{/if}

			<!-- Icon + Issue key + Title -->
			{#if row.issue_key}
				<div class="mb-1">
					<span class="inline-flex items-center rounded-md border border-border bg-surface-alt px-2 py-0.5 font-mono text-xs font-medium text-muted" data-testid="db-row-issue-key">
						{row.issue_key}
					</span>
				</div>
			{/if}
			<div class="mb-4 flex items-center gap-2.5">
				{#if row.icon}
					<span data-testid="db-row-icon"><PageIcon icon={row.icon} class="text-2xl" /></span>
				{/if}
				{#if titleProp}
					<input
						type="text"
						class="w-full min-w-0 border-0 bg-transparent px-0 py-1 text-2xl font-bold text-text placeholder:text-muted focus:ring-0 focus:outline-none"
						placeholder="Untitled"
						value={(row.props[titleProp.id] as string) ?? ''}
						{readonly}
						aria-label={titleProp.name}
						onchange={(e) => store.setCell(row.id, titleProp.id, e.currentTarget.value.trim() || null)}
						data-testid="db-row-title"
					/>
				{/if}
			</div>

			<!-- Properties form -->
			{#if extraProps.length > 0 || store.sprints.length > 0}
				<div class="mb-6 grid grid-cols-[8rem_1fr] items-center gap-x-3 gap-y-2 border-y border-border py-3 max-sm:grid-cols-1" data-testid="db-row-properties">
					{#if store.sprints.length > 0}
						<div class="truncate text-xs font-medium text-muted">Sprint</div>
						<div class="min-w-0 max-w-xs">
							<Select
								value={row.sprint_id ?? ''}
								options={sprintOptions}
								ariaLabel="Sprint"
								disabled={readonly}
								size="sm"
								testId="db-row-sprint"
								onValueChange={(next) => store.setRowSprint(row.id, next || null)}
							/>
						</div>
					{/if}
					{#each extraProps as p (p.id)}
						<div class="truncate text-xs font-medium text-muted">{p.name}</div>
						<div class="min-w-0"><Cell {store} property={p} {row} variant="form" /></div>
					{/each}
				</div>
			{/if}

			<!-- Body editor -->
			<div class="min-h-[12rem]" data-testid="db-row-body">
				{#if bodyError}
					<p class="text-sm text-red-600 dark:text-red-400" role="alert">{bodyError}</p>
				{:else if bodyLoadedFor === rowId && EditorComp}
					<div bind:this={editorHost} class={readonly ? '[&_[data-testid=toolbar]]:hidden' : ''}>
						{#key rowId}
							<EditorComp content={bodyContent} pageId={store.pageId} onchange={onBodyChange} />
						{/key}
					</div>
				{:else}
					<div class="animate-pulse space-y-2 py-2 motion-reduce:animate-none" aria-busy="true" aria-label="Loading row body">
						<div class="h-4 w-2/3 rounded bg-surface-alt"></div>
						<div class="h-4 w-1/2 rounded bg-surface-alt"></div>
					</div>
				{/if}
			</div>
		</div>
	{/if}
</div>

{#if row && !readonly}
	<PublishLabSheet
		bind:open={publishOpen}
		pageId={store.pageId}
		rowId={row.id}
		pageTitle={titleProp ? ((row.props[titleProp.id] as string) ?? '') : 'Untitled'}
		onnotify={(msg) => (publishNote = msg)}
	/>
{/if}
