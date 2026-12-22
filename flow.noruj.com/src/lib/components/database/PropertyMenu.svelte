<script lang="ts">
	import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Copy, Eye, EyeOff, Plus, Trash2, X } from '@lucide/svelte';
	import { Popover } from 'bits-ui';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import { dbApi } from '#lib/api.js';
	import Checkbox from '#lib/components/ui/Checkbox.svelte';
	import { buildOptionsFromValues, convertValue } from '#lib/db/convert.js';
	import { COLORS, LIMITS, type CellValue, type Property, type PropertyConfig, type PropertyType } from '#lib/db/types.js';
	import { isComputedType, valueToText } from '#lib/db/values.js';
	import { workspace } from '#lib/workspace.svelte.js';
	import ConfirmDialog from '../page/ConfirmDialog.svelte';
	import { clone, movedOrder, newId, PROPERTY_LABEL, uniqueName } from './schema-ops.js';
	import type { DatabaseStore } from './store.svelte.js';

	const DATE_FORMATS = ['friendly', 'us', 'eu', 'iso'] as const;

	let {
		store,
		property,
		open = true,
		anchor = null,
		onOpenChange,
		onclose
	}: {
		store: DatabaseStore;
		property: Property;
		open?: boolean;
		anchor?: HTMLElement | null;
		onOpenChange?: (open: boolean) => void;
		onclose: () => void;
	} = $props();

	let deleting = $state(false);
	const readonly = $derived(store.readOnly);
	const view = $derived(store.view);
	const isTitle = $derived(property.type === 'title');
	const isWrapped = $derived((view.wrap ?? []).includes(property.id));
	const isHidden = $derived((view.hidden ?? []).includes(property.id));
	const databases = $derived(workspace.pages.filter((p) => p.kind === 'database'));

	const NON_TITLE_TYPES: Exclude<PropertyType, 'title'>[] = [
		'text',
		'number',
		'select',
		'multi_select',
		'date',
		'checkbox',
		'url',
		'checklist',
		'created_time',
		'last_edited_time',
		'relation',
		'media'
	];

	function setConfig(patch: Partial<PropertyConfig>) {
		if (readonly) return;
		const next: PropertyConfig = { ...(property.config ?? {}), ...patch };
		// Clean undefined keys
		for (const k of Object.keys(next) as (keyof PropertyConfig)[]) {
			if (next[k] === undefined) delete next[k];
		}
		store.updateProperty(property.id, { config: Object.keys(next).length ? next : null });
	}

	function toggleWrap() {
		const cur = view.wrap ?? [];
		const next = cur.includes(property.id) ? cur.filter((id) => id !== property.id) : [...cur, property.id];
		store.updateView({ wrap: next.length ? next : undefined });
	}

	function toggleHide() {
		if (isTitle) return;
		const cur = view.hidden ?? [];
		const next = cur.includes(property.id) ? cur.filter((id) => id !== property.id) : [...cur, property.id];
		store.updateView({ hidden: next.length ? next : undefined });
		onclose();
	}

	function moveBy(delta: -1 | 1) {
		const order = movedOrder(store.schema, view, property.id, null);
		// Use current ordered ids to find neighbor
		const visible = store.visibleProperties.map((p) => p.id);
		const idx = visible.indexOf(property.id);
		if (idx <= 0) return;
		const targetIdx = idx + delta;
		if (targetIdx < 1 || targetIdx >= visible.length) return;
		const beforeId = delta === -1 ? visible[targetIdx]! : (visible[targetIdx + 1] ?? null);
		const nextOrder = movedOrder(store.schema, view, property.id, beforeId);
		void order;
		store.updateView({ order: nextOrder });
	}

	/**
	 * Changes the type AND converts what the rows hold (the server only stores the new type): a text column becomes a select whose
	 * options are the distinct texts, a number column becomes text, "true" ticks a checkbox, and so on. Values that cannot be
	 * represented in the new type are cleared. The rows are rewritten once the new type is saved.
	 */
	async function changeType(type: Exclude<PropertyType, 'title'>, select: HTMLSelectElement) {
		if (readonly || isTitle || type === property.type) return;
		const from = clone(property);
		const to: Property = { ...clone(from), type };
		delete to.config;
		delete to.options;
		const withValue = store.rows.filter((r) => from.id in r.props);
		if (type === 'select' || type === 'multi_select') {
			const keep = from.type === 'select' || from.type === 'multi_select';
			// options come from what the rows show (not from the ids of another select's options)
			const names = keep ? [] : withValue.map((r) => ({ props: { [from.id]: valueToText(from, r.props[from.id]) } as Record<string, CellValue> }));
			to.options = buildOptionsFromValues(names, to, { newId, existing: from.options });
		}
		if (!store.updateProperty(from.id, to.options ? { type, options: to.options } : { type })) {
			select.value = property.type; // refused (the shell says why): the picker shows the real type again
			return;
		}
		const updates = withValue.map((r) => ({ id: r.id, props: { [from.id]: convertValue(from, to, r.props[from.id], { newId }) } }));
		if (updates.length === 0) return;
		try {
			await store.flush(); // the server checks the values against the SAVED schema
			for (let i = 0; i < updates.length; i += LIMITS.bulk) await dbApi.bulkRows(store.pageId, { update: updates.slice(i, i + LIMITS.bulk) });
			// the store re-reads the rows after a type change on its own; wait until what it shows is what was just written
			const probe = updates[0]!;
			for (let attempt = 0; attempt < 8; attempt++) {
				await store.refresh(true);
				const shown = store.rowById(probe.id)?.props[from.id] ?? null;
				if (JSON.stringify(shown) === JSON.stringify(probe.props[from.id] ?? null)) break;
				await new Promise((resolve) => setTimeout(resolve, 150));
			}
		} catch (e) {
			store.error = e instanceof Error ? e.message : 'The values could not be converted.';
		}
	}

	function moveOption(index: number, delta: -1 | 1) {
		if (readonly) return;
		const options = [...(property.options ?? [])];
		const target = index + delta;
		if (target < 0 || target >= options.length) return;
		[options[index], options[target]] = [options[target]!, options[index]!];
		store.updateProperty(property.id, { options });
	}

	/** A new property with the same type and settings, named "<name> copy", with every row's value copied over. */
	async function duplicate() {
		if (readonly || isTitle) return;
		const created = store.addProperty({
			name: uniqueName(`${property.name} copy`, store.properties.map((p) => p.name), 100),
			type: property.type as Exclude<PropertyType, 'title'>,
			options: property.options ? clone(property.options) : undefined,
			config: property.config ? clone(property.config) : undefined
		});
		onclose();
		if (!created || isComputedType(property.type)) return;
		const updates = store.rows.filter((r) => property.id in r.props).map((r) => ({ id: r.id, props: { [created.id]: clone(r.props[property.id]!) } }));
		if (updates.length === 0) return;
		try {
			await store.flush(); // the server checks the values against the SAVED schema, so the new property must be saved first
			for (let i = 0; i < updates.length; i += LIMITS.bulk) await dbApi.bulkRows(store.pageId, { update: updates.slice(i, i + LIMITS.bulk) });
			await store.refresh(true);
		} catch (e) {
			store.error = e instanceof Error ? e.message : 'The values could not be copied.';
		}
	}

	function handleOpenChange(next: boolean) {
		if (!next && deleting) return;
		if (onOpenChange) onOpenChange(next);
		else if (!next) onclose();
	}

	const inputClass =
		'mt-1 w-full rounded-md border border-border bg-surface px-2 py-1 text-xs text-text focus-visible:border-accent focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50';

	const iconBtn =
		'rounded-md p-1 text-muted transition-colors hover:bg-surface-alt hover:text-text disabled:cursor-not-allowed disabled:opacity-30 max-sm:min-h-10';
</script>

<Popover.Root {open} onOpenChange={handleOpenChange}>
	<Popover.Portal>
		<Popover.Content
			customAnchor={anchor}
			forceMount
			side="bottom"
			align="start"
			sideOffset={4}
			collisionPadding={12}
			onEscapeKeydown={(e) => {
				if (deleting) e.preventDefault();
			}}
			onInteractOutside={(e) => {
				if (deleting) e.preventDefault();
			}}
		>
			{#snippet child({ wrapperProps, props, open: isOpen })}
				{#if isOpen}
					<div {...wrapperProps}>
						<div
							{...props}
							transition:fly={{ y: -6, duration: 150, easing: cubicOut }}
							class="z-50 max-h-[calc(100dvh-8rem)] w-64 max-w-[calc(100vw-1.5rem)] space-y-2.5 overflow-y-auto overscroll-contain rounded-xl border border-border bg-surface p-3 text-xs text-text shadow-lg outline-none"
							role="dialog"
							aria-label="Property settings for {property.name}"
							data-testid="db-prop-menu"
						>
							<label class="block text-muted">
								Name
								<input
									type="text"
									class={inputClass}
									value={property.name}
									{readonly}
									maxlength="100"
									onchange={(e) => {
										if (!store.updateProperty(property.id, { name: e.currentTarget.value })) e.currentTarget.value = property.name;
									}}
									data-testid="db-prop-name"
								/>
							</label>

							{#if !isTitle}
								<label class="block text-muted">
									Type
									<select
										class={inputClass}
										disabled={readonly}
										value={property.type}
										onchange={(e) => void changeType(e.currentTarget.value as Exclude<PropertyType, 'title'>, e.currentTarget)}
										data-testid="db-prop-type"
									>
										{#each NON_TITLE_TYPES as t (t)}
											<option value={t}>{PROPERTY_LABEL[t] ?? t}</option>
										{/each}
									</select>
								</label>
							{/if}

							{#if property.type === 'number'}
								<div class="space-y-2 border-t border-border pt-2.5">
									<label class="block text-muted">
										Format
										<select
											class={inputClass}
											disabled={readonly}
											value={property.config?.format ?? 'plain'}
											onchange={(e) => {
												const format = e.currentTarget.value as 'plain' | 'percent' | 'currency';
												setConfig({ format, currency: format === 'currency' ? (property.config?.currency ?? 'USD') : undefined });
											}}
											data-testid="db-prop-number-format"
										>
											<option value="plain">Plain</option>
											<option value="percent">Percent</option>
											<option value="currency">Currency</option>
										</select>
									</label>
									{#if property.config?.format === 'currency'}
										<label class="block text-muted">
											Currency (ISO 4217)
											<input
												type="text"
												class="{inputClass} uppercase"
												value={property.config?.currency ?? 'USD'}
												maxlength="3"
												onchange={(e) => {
													const code = e.currentTarget.value.trim().toUpperCase();
													if (/^[A-Z]{3}$/.test(code)) setConfig({ currency: code });
													else e.currentTarget.value = property.config?.currency ?? 'USD';
												}}
											/>
										</label>
									{/if}
								</div>
							{:else if property.type === 'date' || property.type === 'created_time' || property.type === 'last_edited_time'}
								<div class="space-y-2 border-t border-border pt-2.5">
									<label class="block text-muted">
										Date format
										<select
											class={inputClass}
											disabled={readonly}
											value={property.config?.dateFormat ?? 'friendly'}
											onchange={(e) => setConfig({ dateFormat: e.currentTarget.value as PropertyConfig['dateFormat'] })}
										>
											{#each DATE_FORMATS as fmt (fmt)}
												<option value={fmt}>{fmt}</option>
											{/each}
										</select>
									</label>
									<div class="flex items-center gap-2">
										<Checkbox
											id="db-prop-time-{property.id}"
											checked={!!property.config?.time}
											disabled={readonly}
											onCheckedChange={(checked) => setConfig({ time: checked || undefined })}
										/>
										<label for="db-prop-time-{property.id}" class="cursor-pointer text-text select-none">
											Show time
										</label>
									</div>
								</div>
							{:else if property.type === 'relation'}
								<div class="border-t border-border pt-2.5">
									<label class="block text-muted">
										Target database
										<select
											class={inputClass}
											disabled={readonly}
											value={property.config?.databaseId ?? ''}
											onchange={(e) => setConfig({ databaseId: e.currentTarget.value || undefined })}
											data-testid="db-prop-relation-db"
										>
											<option value="">Choose database...</option>
											{#each databases as db (db.id)}
												<option value={db.id}>{db.title || 'Untitled'}</option>
											{/each}
										</select>
									</label>
								</div>
							{:else if property.type === 'select' || property.type === 'multi_select'}
								<div class="space-y-1.5 border-t border-border pt-2.5" data-testid="db-prop-options">
									<div class="font-medium text-muted">Options</div>
									<div class="max-h-36 space-y-1 overflow-y-auto">
										{#each property.options ?? [] as opt, optIndex (opt.id)}
											<div class="flex items-center gap-1 rounded-md border border-border bg-surface-alt p-1" data-testid="db-prop-option">
												<select
													class="rounded border border-border bg-surface px-1 py-0.5 text-[11px] text-text focus-visible:border-accent focus-visible:outline-none"
													aria-label="Option color"
													disabled={readonly}
													value={opt.color}
													onchange={(e) => store.updateOption(property.id, opt.id, { color: COLORS.find((c) => c === e.currentTarget.value) })}
												>
													{#each COLORS as c (c)}<option value={c}>{c}</option>{/each}
												</select>
												<input
													type="text"
													class="min-w-0 flex-1 rounded border border-border bg-surface px-1.5 py-0.5 text-xs text-text focus-visible:border-accent focus-visible:outline-none"
													value={opt.name}
													{readonly}
													maxlength="60"
													aria-label="Option name"
													onchange={(e) => {
														if (!store.updateOption(property.id, opt.id, { name: e.currentTarget.value })) e.currentTarget.value = opt.name;
													}}
												/>
												{#if !readonly}
													<button
														type="button"
														class={iconBtn}
														aria-label="Move option {opt.name} up"
														disabled={optIndex === 0}
														onclick={() => moveOption(optIndex, -1)}
														data-testid="db-option-up"
													>
														<ArrowUp size={12} aria-hidden="true" />
													</button>
													<button
														type="button"
														class={iconBtn}
														aria-label="Move option {opt.name} down"
														disabled={optIndex === (property.options?.length ?? 0) - 1}
														onclick={() => moveOption(optIndex, 1)}
														data-testid="db-option-down"
													>
														<ArrowDown size={12} aria-hidden="true" />
													</button>
													<button
														type="button"
														class="rounded-md p-1 text-muted transition-colors hover:bg-surface hover:text-red-600 dark:hover:text-red-400 max-sm:min-h-10"
														aria-label="Remove option {opt.name}"
														onclick={() => store.removeOption(property.id, opt.id)}
														data-testid="db-option-remove"
													>
														<X size={12} aria-hidden="true" />
													</button>
												{/if}
											</div>
										{/each}
									</div>
									{#if !readonly}
										<button
											type="button"
											class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-accent transition-colors hover:bg-accent-soft"
											onclick={() => store.addOption(property.id)}
										>
											<Plus size={12} aria-hidden="true" />
											Add option
										</button>
									{/if}
								</div>
							{/if}

							<div class="space-y-1 border-t border-border pt-2.5">
								<div class="flex items-center gap-2 rounded-md px-1 py-1 hover:bg-surface-alt">
									<Checkbox
										id="db-prop-wrap-{property.id}"
										checked={isWrapped}
										disabled={readonly}
										onCheckedChange={toggleWrap}
										data-testid="db-prop-wrap"
									/>
									<label for="db-prop-wrap-{property.id}" class="cursor-pointer text-text select-none">
										Wrap text
									</label>
								</div>
								{#if !isTitle && !readonly}
									<div class="flex items-center gap-1 pt-1">
										<button
											type="button"
											class="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-border bg-surface-alt px-2 py-1 text-text transition-colors hover:border-accent hover:text-accent"
											onclick={() => moveBy(-1)}
											data-testid="db-prop-move-left"
										>
											<ArrowLeft size={12} aria-hidden="true" />
											Move left
										</button>
										<button
											type="button"
											class="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-border bg-surface-alt px-2 py-1 text-text transition-colors hover:border-accent hover:text-accent"
											onclick={() => moveBy(1)}
											data-testid="db-prop-move-right"
										>
											Move right
											<ArrowRight size={12} aria-hidden="true" />
										</button>
									</div>
									<button
										type="button"
										class="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-text transition-colors hover:bg-surface-alt"
										onclick={() => void duplicate()}
										data-testid="db-prop-duplicate"
									>
										<Copy size={13} class="text-muted" aria-hidden="true" />
										Duplicate property
									</button>
									<button
										type="button"
										class="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-text transition-colors hover:bg-surface-alt"
										onclick={toggleHide}
										data-testid="db-prop-hide"
									>
										{#if isHidden}
											<Eye size={13} class="text-muted" aria-hidden="true" />
											Show in view
										{:else}
											<EyeOff size={13} class="text-muted" aria-hidden="true" />
											Hide in view
										{/if}
									</button>
									<button
										type="button"
										class="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-red-700 transition-colors hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950"
										onclick={() => (deleting = true)}
										data-testid="db-prop-delete"
									>
										<Trash2 size={13} aria-hidden="true" />
										Delete property
									</button>
								{/if}
							</div>
						</div>
					</div>
				{/if}
			{/snippet}
		</Popover.Content>
	</Popover.Portal>
</Popover.Root>

{#if deleting}
	<ConfirmDialog
		title="Delete “{property.name}”?"
		message="Its values will be removed from every row. This cannot be undone."
		confirmLabel="Delete property"
		danger
		onconfirm={() => {
			deleting = false;
			store.removeProperty(property.id);
			onclose();
		}}
		oncancel={() => (deleting = false)}
	/>
{/if}
