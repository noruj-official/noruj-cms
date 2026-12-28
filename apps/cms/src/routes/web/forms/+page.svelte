<script lang="ts">
	import { goto } from '$app/navigation';
	import { Dialog, Tabs } from 'bits-ui';
	import {
		ClipboardList,
		Copy,
		ExternalLink,
		Inbox,
		Plus,
		Trash2,
		X
	} from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { api } from '#lib/api.js';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import {
		FORM_PRESETS,
		FORM_SUBMISSION_STATUSES,
		type FormPresetId,
		type FormRecord,
		type FormSubmissionRecord,
		type FormSubmissionStatus
	} from '#ui/forms.js';
	import type { PageProps } from './$types';

	type UnifiedSubmission = FormSubmissionRecord & { formTitle: string; formSlug: string };
	type FormSection =
		| 'all'
		| 'contact'
		| 'subscription'
		| 'waitlist'
		| 'feedback'
		| 'quote'
		| 'event'
		| 'custom';

	const SECTIONS: Array<{ id: FormSection; label: string }> = [
		{ id: 'all', label: 'All' },
		{ id: 'contact', label: 'Contact' },
		{ id: 'subscription', label: 'Subscriptions' },
		{ id: 'waitlist', label: 'Waitlist' },
		{ id: 'feedback', label: 'Feedback' },
		{ id: 'quote', label: 'Quotes' },
		{ id: 'event', label: 'Events' },
		{ id: 'custom', label: 'Custom' }
	];

	function classifyForm(form: Pick<FormRecord, 'slug' | 'title'>): Exclude<FormSection, 'all'> {
		const text = `${form.slug} ${form.title}`.toLowerCase();
		if (/contact|support|message|help/.test(text)) return 'contact';
		if (/newsletter|subscri|signup|mailing/.test(text)) return 'subscription';
		if (/waitlist|early[- ]access/.test(text)) return 'waitlist';
		if (/feedback|survey|review|poll|rating/.test(text)) return 'feedback';
		if (/quote|inquiry|lead|pricing|sales/.test(text)) return 'quote';
		if (/rsvp|event|register|booking/.test(text)) return 'event';
		return 'custom';
	}

	let { data }: PageProps = $props();

	let activeView = $state<'forms' | 'submissions'>('forms');
	let forms = $state<FormRecord[]>(untrack(() => data.forms));
	let allSubmissions = $state<UnifiedSubmission[]>(untrack(() => data.allSubmissions));
	let sectionFilter = $state<FormSection>('all');
	let selectedFormFilter = $state<string>('all');
	let statusFilter = $state<'all' | FormSubmissionStatus>('all');
	let createOpen = $state(false);
	let busy = $state(false);
	let errorMsg = $state('');
	let pendingDelete = $state<FormRecord | null>(null);

	async function createFromPreset(presetId: FormPresetId) {
		busy = true;
		errorMsg = '';
		try {
			const res = await api<{ form: FormRecord }>('/api/forms', {
				method: 'POST',
				body: JSON.stringify({ preset: presetId })
			});
			createOpen = false;
			await goto(`/web/forms/${res.form.id}`);
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Could not create form';
		} finally {
			busy = false;
		}
	}

	async function duplicate(form: FormRecord) {
		busy = true;
		errorMsg = '';
		try {
			const res = await api<{ form: FormRecord }>(`/api/forms/${form.id}`, {
				method: 'POST'
			});
			forms = [res.form, ...forms];
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Could not duplicate form';
		} finally {
			busy = false;
		}
	}

	async function confirmDelete() {
		if (!pendingDelete) return;
		busy = true;
		errorMsg = '';
		try {
			await api(`/api/forms/${pendingDelete.id}`, { method: 'DELETE' });
			forms = forms.filter((f) => f.id !== pendingDelete?.id);
			allSubmissions = allSubmissions.filter((s) => s.formId !== pendingDelete?.id);
			pendingDelete = null;
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Could not delete form';
		} finally {
			busy = false;
		}
	}

	function submissionPreview(sub: UnifiedSubmission): string {
		const d = sub.data;
		const main = d.name ?? d.first_name ?? d.email ?? d.subject ?? d.message ?? Object.values(d)[0];
		return main === undefined || main === null || main === '' ? '—' : String(main);
	}

	const filteredForms = $derived(
		sectionFilter === 'all' ? forms : forms.filter((f) => classifyForm(f) === sectionFilter)
	);

	const sectionCounts = $derived.by(() => {
		const counts: Record<FormSection, number> = {
			all: forms.length,
			contact: 0,
			subscription: 0,
			waitlist: 0,
			feedback: 0,
			quote: 0,
			event: 0,
			custom: 0
		};
		for (const f of forms) {
			counts[classifyForm(f)] += 1;
		}
		return counts;
	});

	const filteredSubmissions = $derived(
		allSubmissions.filter((s) => {
			if (sectionFilter !== 'all' && classifyForm({ slug: s.formSlug, title: s.formTitle }) !== sectionFilter) {
				return false;
			}
			if (selectedFormFilter !== 'all' && s.formId !== selectedFormFilter) {
				return false;
			}
			if (statusFilter !== 'all' && s.status !== statusFilter) {
				return false;
			}
			return true;
		})
	);

	const totalSubmissions = $derived(forms.reduce((sum, f) => sum + f.submissionCount, 0));
	const totalUnread = $derived(forms.reduce((sum, f) => sum + f.unreadCount, 0));
</script>

<div class="pb-10">
	<div class="mb-5 flex flex-wrap items-center justify-between gap-3">
		<div>
			<p class="font-mono text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted">
				{data.siteHost}
			</p>
			<h1 class="mt-0.5 text-xl font-semibold tracking-tight text-text">Forms & Submissions</h1>
		</div>
		<button
			type="button"
			class="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-white transition hover:opacity-90"
			onclick={() => (createOpen = true)}
		>
			<Plus size={14} /> New form
		</button>
	</div>

	<div class="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
		<div class="rounded-xl border border-border bg-surface px-4 py-3">
			<p class="text-[11px] font-medium text-muted">Total forms</p>
			<p class="mt-1 text-2xl font-semibold tabular-nums text-text">{forms.length}</p>
		</div>
		<div class="rounded-xl border border-border bg-surface px-4 py-3">
			<p class="text-[11px] font-medium text-muted">Submissions</p>
			<p class="mt-1 text-2xl font-semibold tabular-nums text-text">{totalSubmissions}</p>
		</div>
		<div class="col-span-2 rounded-xl border border-border bg-surface px-4 py-3 sm:col-span-1">
			<p class="text-[11px] font-medium text-muted">Unread</p>
			<p class="mt-1 text-2xl font-semibold tabular-nums text-accent">{totalUnread}</p>
		</div>
	</div>

	<!-- Organized Section Chips -->
	<div class="mb-4 flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by form category">
		{#each SECTIONS as sec (sec.id)}
			{const count = $derived(sectionCounts[sec.id])}
			{#if sec.id === 'all' || count > 0}
				<button
					type="button"
					class={[
						'cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition',
						sectionFilter === sec.id
							? 'border-accent bg-accent-soft text-accent'
							: 'border-border bg-surface text-muted hover:text-text'
					]}
					onclick={() => (sectionFilter = sec.id)}
				>
					{sec.label} <span class="ml-1 opacity-70">{count}</span>
				</button>
			{/if}
		{/each}
	</div>

	{#if errorMsg}
		<p role="alert" class="mb-4 rounded-xl bg-red-600/10 px-4 py-3 text-sm text-red-700 dark:text-red-400">
			{errorMsg}
		</p>
	{/if}

	<Tabs.Root bind:value={activeView}>
		<Tabs.List class="mb-4 inline-flex gap-1 rounded-xl border border-border bg-surface p-1">
			<Tabs.Trigger
				value="forms"
				class="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium text-muted data-[state=active]:bg-bg data-[state=active]:text-text data-[state=active]:shadow-sm"
			>
				Forms ({filteredForms.length})
			</Tabs.Trigger>
			<Tabs.Trigger
				value="submissions"
				class="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium text-muted data-[state=active]:bg-bg data-[state=active]:text-text data-[state=active]:shadow-sm"
			>
				Collected Data ({filteredSubmissions.length})
			</Tabs.Trigger>
		</Tabs.List>

		<!-- TAB 1: FORMS LIST -->
		<Tabs.Content value="forms">
			{#if filteredForms.length === 0}
				<div class="rounded-2xl border border-dashed border-border bg-surface/60 p-10 text-center">
					<ClipboardList size={26} class="mx-auto mb-2 text-muted" />
					<p class="text-sm font-medium text-text">
						{forms.length === 0 ? 'No forms yet' : 'No forms in this category'}
					</p>
					<p class="mt-1 text-xs text-muted">
						Create a contact form, subscription signup, waitlist, quote inquiry, or custom survey.
					</p>
					<button
						type="button"
						class="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-white"
						onclick={() => (createOpen = true)}
					>
						<Plus size={14} /> Create form
					</button>
				</div>
			{:else}
				<div class="grid gap-3 md:grid-cols-2">
					{#each filteredForms as form (form.id)}
						{const section = $derived(classifyForm(form))}
						<article class="flex flex-col justify-between rounded-xl border border-border bg-surface p-4 transition-colors hover:border-border-strong">
							<div>
								<div class="flex items-start justify-between gap-3">
									<div>
										<div class="flex flex-wrap items-center gap-2">
											<a
												href="/web/forms/{form.id}"
												class="text-sm font-semibold text-text hover:text-accent hover:underline"
											>
												{form.title}
											</a>
											<span class="rounded-full bg-border/60 px-2 py-0.5 text-[10px] font-medium capitalize text-muted">
												{section}
											</span>
											<span
												class={[
													'rounded-full px-2 py-0.5 text-[10.5px] font-medium capitalize',
													form.status === 'published'
														? 'bg-emerald-600/12 text-emerald-700 dark:text-emerald-400'
														: form.status === 'archived'
															? 'bg-border/60 text-muted'
															: 'bg-amber-500/12 text-amber-700 dark:text-amber-400'
												]}
											>
												{form.status}
											</span>
										</div>
										<p class="mt-0.5 font-mono text-[11px] text-muted">slug: {form.slug}</p>
									</div>
									<div class="flex items-center gap-1">
										<button
											type="button"
											class="cursor-pointer rounded-lg border border-border p-1.5 text-muted hover:text-text"
											aria-label="Duplicate form"
											disabled={busy}
											onclick={() => void duplicate(form)}
										>
											<Copy size={13} />
										</button>
										<button
											type="button"
											class="cursor-pointer rounded-lg border border-border p-1.5 text-muted hover:text-red-600"
											aria-label="Delete form"
											disabled={busy}
											onclick={() => (pendingDelete = form)}
										>
											<Trash2 size={13} />
										</button>
									</div>
								</div>
								{#if form.description}
									<p class="mt-2 line-clamp-2 text-xs text-muted">{form.description}</p>
								{/if}
							</div>

							<div class="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
								<div class="flex items-center gap-3 text-muted">
									<span>{form.fields.length} fields</span>
									<span>{form.submissionCount} submissions</span>
									{#if form.unreadCount > 0}
										<span class="rounded-full bg-accent-soft px-1.5 py-0.5 text-[10.5px] font-semibold text-accent">
											{form.unreadCount} new
										</span>
									{/if}
								</div>
								<a
									href="/web/forms/{form.id}"
									class="inline-flex items-center gap-1 font-medium text-accent hover:underline"
								>
									Open <ExternalLink size={12} />
								</a>
							</div>
						</article>
					{/each}
				</div>
			{/if}
		</Tabs.Content>

		<!-- TAB 2: UNIFIED COLLECTED DATA ORGANIZED BY FORM -->
		<Tabs.Content value="submissions">
			<div class="mb-3 flex flex-wrap items-center gap-2">
				<select
					bind:value={selectedFormFilter}
					class="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text"
					aria-label="Filter by form"
				>
					<option value="all">All forms</option>
					{#each forms as f (f.id)}
						<option value={f.id}>{f.title} ({f.submissionCount})</option>
					{/each}
				</select>
				<select
					bind:value={statusFilter}
					class="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text"
					aria-label="Filter by status"
				>
					<option value="all">All statuses</option>
					{#each FORM_SUBMISSION_STATUSES as st (st)}
						<option value={st}>{st}</option>
					{/each}
				</select>
			</div>

			{#if filteredSubmissions.length === 0}
				<div class="rounded-2xl border border-dashed border-border bg-surface/60 p-10 text-center">
					<Inbox size={24} class="mx-auto mb-2 text-muted" />
					<p class="text-xs text-muted">No collected submissions match these filters yet.</p>
				</div>
			{:else}
				<div class="overflow-x-auto rounded-xl border border-border bg-surface">
					<table class="w-full text-left text-xs">
						<thead class="border-b border-border bg-bg text-[11px] text-muted">
							<tr>
								<th class="px-3 py-2.5 font-medium">Form</th>
								<th class="px-3 py-2.5 font-medium">Category</th>
								<th class="px-3 py-2.5 font-medium">Status</th>
								<th class="px-3 py-2.5 font-medium">Preview</th>
								<th class="px-3 py-2.5 font-medium">Submitted</th>
								<th class="px-3 py-2.5 text-right font-medium">Open</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-border">
							{#each filteredSubmissions as sub (sub.id)}
								{const cat = $derived(classifyForm({ slug: sub.formSlug, title: sub.formTitle }))}
								<tr class="hover:bg-bg/60">
									<td class="whitespace-nowrap px-3 py-2.5 font-medium text-text">
										{sub.formTitle}
										<span class="ml-1 font-mono text-[10px] text-muted">({sub.formSlug})</span>
									</td>
									<td class="px-3 py-2.5">
										<span class="rounded-full bg-border/60 px-2 py-0.5 text-[10px] font-medium capitalize text-muted">
											{cat}
										</span>
									</td>
									<td class="px-3 py-2.5">
										<span class="rounded-full bg-accent-soft px-2 py-0.5 text-[10.5px] font-medium capitalize text-accent">
											{sub.status}
										</span>
									</td>
									<td class="max-w-[260px] truncate px-3 py-2.5 text-text">
										{submissionPreview(sub)}
									</td>
									<td class="whitespace-nowrap px-3 py-2.5 text-muted">
										{new Date(sub.createdAt).toLocaleString()}
									</td>
									<td class="whitespace-nowrap px-3 py-2.5 text-right">
										<a href="/web/forms/{sub.formId}" class="font-medium text-accent hover:underline">
											Manage
										</a>
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
		</Tabs.Content>
	</Tabs.Root>
</div>

<Dialog.Root bind:open={createOpen}>
	<Dialog.Portal>
		<Dialog.Overlay class="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px]" />
		<Dialog.Content class="fixed top-1/2 left-1/2 z-50 w-[min(92vw,40rem)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-surface p-5 shadow-2xl">
			<div class="mb-4 flex items-center justify-between">
				<div>
					<Dialog.Title class="text-base font-semibold text-text">Create a new form</Dialog.Title>
					<Dialog.Description class="text-xs text-muted">
						Start from a preset template or build from scratch.
					</Dialog.Description>
				</div>
				<Dialog.Close class="cursor-pointer rounded-lg p-1 text-muted hover:text-text">
					<X size={16} />
				</Dialog.Close>
			</div>

			<div class="grid gap-2.5 sm:grid-cols-2">
				{#each FORM_PRESETS as preset (preset.id)}
					<button
						type="button"
						disabled={busy}
						class="cursor-pointer rounded-xl border border-border bg-bg p-3 text-left transition hover:border-accent hover:bg-accent-soft/30 disabled:opacity-60"
						onclick={() => void createFromPreset(preset.id)}
					>
						<p class="text-sm font-semibold text-text">{preset.label}</p>
						<p class="mt-0.5 text-xs text-muted">{preset.description}</p>
					</button>
				{/each}
			</div>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>

<ConfirmDialog
	open={Boolean(pendingDelete)}
	title="Delete form?"
	message={pendingDelete ? `Delete "${pendingDelete.title}" and all ${pendingDelete.submissionCount} submissions? This cannot be undone.` : ''}
	confirmLabel="Delete"
	danger
	{busy}
	oncancel={() => (pendingDelete = null)}
	onconfirm={() => void confirmDelete()}
/>
