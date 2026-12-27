<script lang="ts">
	// The view tabs of a database: a scrollable tablist (arrow keys, roving tabindex), a menu for the active view (rename,
	// duplicate, change layout, delete) and a "+" menu that adds a view in any layout. Switching tabs only changes the
	// active view (remembered per database in this browser); the view menus change the schema, so they are hidden while the
	// database is read-only.
	import { Check, MoreHorizontal, Plus } from '@lucide/svelte';
	import { DropdownMenu } from 'bits-ui';
	import { tick } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import { LIMITS, VIEW_TYPES, type View } from '#lib/db/types.js';
	import ConfirmDialog from '../page/ConfirmDialog.svelte';
	import LayoutIcon from './LayoutIcon.svelte';
	import { VIEW_LABEL } from './schema-ops.js';
	import type { DatabaseStore } from './store.svelte.js';

	/** `idPrefix` makes the tab ids unique on the page; the tab panel the shell renders is `${idPrefix}-panel` / `${idPrefix}-tab-<viewId>`. */
	let { store, idPrefix }: { store: DatabaseStore; idPrefix: string } = $props();

	let menu = $state<'view' | 'add' | null>(null);
	let renaming = $state<string | null>(null);
	let draft = $state('');
	let confirming = $state<View | null>(null);
	let scroller = $state<HTMLElement>();
	const tabEls: Record<string, HTMLElement | undefined> = {};

	const views = $derived(store.schema.views);
	const active = $derived(store.view);
	const readOnly = $derived(store.readOnly);
	const full = $derived(views.length >= LIMITS.views);
	const missingLayouts = $derived(VIEW_TYPES.filter((t) => !views.some((v) => v.type === t)));

	const tabButton =
		'group relative flex shrink-0 items-center gap-1.5 rounded-t-lg px-2.5 py-1.5 text-[13px] font-medium whitespace-nowrap transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset max-sm:text-xs';
	const iconButton =
		'flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none aria-expanded:bg-surface-alt aria-expanded:text-text';
	const panelClass =
		'studio-popover z-50 max-h-[calc(100dvh-8rem)] w-60 max-w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain rounded-2xl border border-border p-1.5 text-text outline-none';
	const rowClass =
		'flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-text outline-none transition-colors data-[highlighted]:bg-surface-alt data-[disabled]:cursor-not-allowed data-[disabled]:text-muted data-[disabled]:data-[highlighted]:bg-transparent max-sm:min-h-10';
	const headingClass = 'px-2.5 py-1 text-[10.5px] font-medium tracking-[0.06em] text-muted/75 uppercase';
	const sepClass = 'my-1 border-t border-border';

	/** Closes the menu first (so focus goes back to its button), then runs the action. */
	const act = (fn: () => void) => () => {
		menu = null;
		fn();
	};

	// Keep the active tab in view when the strip scrolls (only the strip moves, never the page).
	$effect(() => {
		const el = tabEls[active.id];
		const strip = scroller;
		if (!el || !strip) return;
		if (el.offsetLeft < strip.scrollLeft) strip.scrollLeft = Math.max(0, el.offsetLeft - 8);
		else if (el.offsetLeft + el.offsetWidth > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = el.offsetLeft + el.offsetWidth - strip.clientWidth + 8;
	});

	async function select(id: string, focus = false) {
		store.setActiveView(id);
		if (focus) {
			await tick();
			tabEls[id]?.focus();
		}
	}

	function onTabKeydown(e: KeyboardEvent, i: number) {
		const n = views.length;
		let to = -1;
		if (e.key === 'ArrowRight') to = (i + 1) % n;
		else if (e.key === 'ArrowLeft') to = (i - 1 + n) % n;
		else if (e.key === 'Home') to = 0;
		else if (e.key === 'End') to = n - 1;
		else if (e.key === 'F2' && !readOnly) {
			e.preventDefault();
			startRename(views[i]!);
			return;
		}
		if (to < 0) return;
		e.preventDefault();
		void select(views[to]!.id, true);
	}

	// ---- rename --------------------------------------------------------------------------------------------------------
	function startRename(v: View) {
		if (readOnly) return;
		store.setActiveView(v.id);
		draft = v.name;
		renaming = v.id;
	}
	async function endRename(save: boolean) {
		const id = renaming;
		if (id === null) return;
		renaming = null; // first: the input disappearing must not run this twice
		const name = draft.trim().slice(0, 60);
		const current = views.find((v) => v.id === id);
		if (save && current && name && name !== current.name) store.renameView(id, name);
		await tick();
		tabEls[id]?.focus();
	}
	const focusAndSelect = (node: HTMLInputElement) => {
		node.focus();
		node.select();
	};

	// ---- delete --------------------------------------------------------------------------------------------------------
	async function askDelete() {
		menu = null;
		if (views.length <= 1) return;
		await tick(); // let the menu give focus back to its button, so the dialog returns focus there
		confirming = active;
	}
	function confirmDelete() {
		if (confirming) store.deleteView(confirming.id);
		confirming = null;
	}
</script>

<div class="mb-2 flex items-end border-b border-border">
	<div bind:this={scroller} class="relative -mb-px flex min-w-0 flex-1 items-end gap-1 overflow-x-auto overflow-y-hidden" role="tablist" aria-label="Views" data-testid="db-tabs">
		{#each views as v, i (v.id)}
			{#if renaming === v.id}
				<input
					class="my-0.5 w-40 shrink-0 rounded-md border border-border bg-surface px-2 py-1 text-sm text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none max-sm:min-h-10"
					bind:value={draft}
					maxlength="60"
					aria-label="View name"
					onkeydown={(e) => {
						if (e.key === 'Enter') {
							e.preventDefault();
							void endRename(true);
						} else if (e.key === 'Escape') {
							e.preventDefault();
							e.stopPropagation();
							void endRename(false);
						}
					}}
					onblur={() => void endRename(true)}
					{@attach focusAndSelect}
					data-testid="db-view-name"
				/>
			{:else}
				{const isActive = $derived(v.id === active.id)}
				<button
					bind:this={tabEls[v.id]}
					type="button"
					role="tab"
					id="{idPrefix}-tab-{v.id}"
					aria-selected={isActive}
					aria-controls="{idPrefix}-panel"
					tabindex={isActive ? 0 : -1}
					class={[
						tabButton,
						'cursor-pointer',
						isActive ? 'text-text' : 'text-muted hover:text-text'
					]}
					onclick={() => select(v.id)}
					ondblclick={() => startRename(v)}
					onkeydown={(e) => onTabKeydown(e, i)}
					data-testid="db-tab-{v.id}"
				>
					<span class={['transition-colors', isActive ? 'text-accent' : 'text-muted']}>
						<LayoutIcon type={v.type} />
					</span>
					<span data-testid="view-{v.type}">{v.name}</span>
					<span
						class={[
							'pointer-events-none absolute inset-x-2 bottom-0 h-[2px] origin-center rounded-full bg-text transition-all duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
							isActive ? 'scale-x-100 opacity-100' : 'scale-x-0 opacity-0'
						]}
						aria-hidden="true"
					></span>
				</button>
			{/if}
		{/each}

		{#if !readOnly && !full && missingLayouts.length > 0}
			<span class="mx-1 mb-2 h-4 w-px shrink-0 bg-border/80" aria-hidden="true"></span>
			{#each missingLayouts as t (t)}
				<button
					type="button"
					class={[
						tabButton,
						'cursor-pointer border-transparent text-muted/80 hover:bg-surface-alt/70 hover:text-text'
					]}
					onclick={() => store.addView(t)}
					title="Add {VIEW_LABEL[t]} view"
					data-testid="db-quick-view-{t}"
				>
					<LayoutIcon type={t} />
					<span>{VIEW_LABEL[t]}</span>
				</button>
			{/each}
		{/if}
	</div>

	{#if !readOnly}
		<div class="flex shrink-0 items-center gap-0.5 pb-0.5 pl-1">
			<DropdownMenu.Root
				open={menu === 'view'}
				onOpenChange={(next) => (menu = next ? 'view' : menu === 'view' ? null : menu)}
			>
				<DropdownMenu.Trigger
					type="button"
					class={iconButton}
					aria-label="Options for the view {active.name}"
					data-testid="db-tab-menu"
				>
					<MoreHorizontal size={15} aria-hidden="true" />
				</DropdownMenu.Trigger>
				<DropdownMenu.Portal>
					<DropdownMenu.Content forceMount side="bottom" align="end" sideOffset={6} collisionPadding={12}>
						{#snippet child({ wrapperProps, props, open: isOpen })}
							{#if isOpen}
								<div {...wrapperProps}>
									<div
										{...props}
										transition:fly={{ y: -6, duration: 150, easing: cubicOut }}
										class={panelClass}
										aria-label="Options for the view {active.name}"
										data-testid="db-view-menu"
									>
										<DropdownMenu.Item class={rowClass} onSelect={act(() => startRename(active))} data-testid="db-view-rename">
											Rename
										</DropdownMenu.Item>
										<DropdownMenu.Item
											class={rowClass}
											disabled={full}
											title={full ? `A project can have at most ${LIMITS.views} views` : undefined}
											onSelect={full ? undefined : act(() => store.duplicateView(active.id))}
											data-testid="db-view-duplicate"
										>
											Duplicate
										</DropdownMenu.Item>
										<DropdownMenu.Separator class={sepClass} />
										<p class={headingClass}>Layout</p>
										<DropdownMenu.RadioGroup value={active.type}>
											{#each VIEW_TYPES as t (t)}
												<DropdownMenu.RadioItem
													value={t}
													class={rowClass}
													onSelect={act(() => store.changeLayout(active.id, t))}
													data-testid="db-view-layout-{t}"
												>
													<span class="grid w-4 place-items-center" aria-hidden="true">
														{#if active.type === t}<Check size={14} />{/if}
													</span>
													<LayoutIcon type={t} />{VIEW_LABEL[t]}
												</DropdownMenu.RadioItem>
											{/each}
										</DropdownMenu.RadioGroup>
										<DropdownMenu.Separator class={sepClass} />
										<DropdownMenu.Item
											class={[rowClass, views.length > 1 && 'text-red-700 dark:text-red-300']}
											disabled={views.length <= 1}
											title={views.length <= 1 ? 'A project needs at least one view' : undefined}
											onSelect={views.length > 1 ? askDelete : undefined}
											data-testid="db-view-delete"
										>
											Delete view
										</DropdownMenu.Item>
									</div>
								</div>
							{/if}
						{/snippet}
					</DropdownMenu.Content>
				</DropdownMenu.Portal>
			</DropdownMenu.Root>

			<DropdownMenu.Root
				open={menu === 'add'}
				onOpenChange={(next) => (menu = next ? 'add' : menu === 'add' ? null : menu)}
			>
				<DropdownMenu.Trigger
					type="button"
					class={iconButton}
					aria-label="Add a view"
					data-testid="db-add-view"
				>
					<Plus size={15} aria-hidden="true" />
				</DropdownMenu.Trigger>
				<DropdownMenu.Portal>
					<DropdownMenu.Content forceMount side="bottom" align="end" sideOffset={6} collisionPadding={12}>
						{#snippet child({ wrapperProps, props, open: isOpen })}
							{#if isOpen}
								<div {...wrapperProps}>
									<div
										{...props}
										transition:fly={{ y: -6, duration: 150, easing: cubicOut }}
										class={panelClass}
										aria-label="Add a view"
										data-testid="db-add-view-menu"
									>
										<p class={headingClass}>New view</p>
										{#each VIEW_TYPES as t (t)}
											<DropdownMenu.Item
												class={rowClass}
												disabled={full}
												title={full ? `A project can have at most ${LIMITS.views} views` : undefined}
												onSelect={full ? undefined : act(() => store.addView(t))}
												data-testid="db-add-view-{t}"
											>
												<LayoutIcon type={t} />{VIEW_LABEL[t]}
											</DropdownMenu.Item>
										{/each}
									</div>
								</div>
							{/if}
						{/snippet}
					</DropdownMenu.Content>
				</DropdownMenu.Portal>
			</DropdownMenu.Root>
		</div>
	{/if}
</div>

{#if confirming}
	<ConfirmDialog
		title="Delete the view “{confirming.name}”?"
		message="Your rows and properties stay. Only this view and its filters, sorts and layout settings are deleted."
		confirmLabel="Delete view"
		danger
		onconfirm={confirmDelete}
		oncancel={() => (confirming = null)}
	/>
{/if}
