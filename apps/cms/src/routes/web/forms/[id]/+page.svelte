<script lang="ts">
	import { Tabs } from 'bits-ui';
	import {
		ArrowDown,
		ArrowLeft,
		ArrowUp,
		Check,
		Database,
		Download,
		Plus,
		Save,
		Search,
		Trash2,
		X
	} from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { api } from '#lib/api.js';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import FormRenderer from '#ui/components/FormRenderer.svelte';
	import {
		CHOICE_FIELD_TYPES,
		DISPLAY_ONLY_FIELD_TYPES,
		FORM_FIELD_TYPES,
		FORM_SUBMISSION_STATUSES,
		makeFormId,
		sanitizeFieldName,
		type FormActions,
		type FormField,
		type FormFieldType,
		type FormRecord,
		type FormSettings,
		type FormStatus,
		type FormSubmissionRecord,
		type FormSubmissionStatus,
		type PublicFormDefinition
	} from '#ui/forms.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let activeTab = $state<'builder' | 'submissions' | 'settings'>('builder');
	let form = $state<FormRecord>(untrack(() => structuredClone(data.form)));
	let title = $state(untrack(() => data.form.title));
	let slug = $state(untrack(() => data.form.slug));
	let description = $state(untrack(() => data.form.description));
	let status = $state<FormStatus>(untrack(() => data.form.status));
	let fields = $state<FormField[]>(untrack(() => structuredClone(data.form.fields)));
	let settings = $state<FormSettings>(untrack(() => structuredClone(data.form.settings)));
	let actions = $state<FormActions>(untrack(() => structuredClone(data.form.actions)));

	let submissions = $state<FormSubmissionRecord[]>(untrack(() => data.submissions));
	let statusFilter = $state<'all' | FormSubmissionStatus>('all');
	let searchQuery = $state('');
	let selectedSubmission = $state<FormSubmissionRecord | null>(null);
	let noteDraft = $state('');
	let pendingDeleteIds = $state<string[]>([]);
	let selectedIds = $state<string[]>([]);

	let saving = $state(false);
	let savedBanner = $state(false);
	let errorMsg = $state('');
	let selectedFieldId = $state<string | null>(untrack(() => data.form.fields[0]?.id ?? null));

	const selectedField = $derived(fields.find((f) => f.id === selectedFieldId) ?? null);
	const dataFields = $derived(fields.filter((f) => !DISPLAY_ONLY_FIELD_TYPES.has(f.type)));

	const previewDef = $derived<PublicFormDefinition>({
		slug,
		title,
		description,
		fields,
		submitLabel: settings.submitLabel,
		successMessage: settings.successMessage,
		redirectUrl: settings.redirectUrl,
		closedMessage: settings.closedMessage,
		honeypotEnabled: settings.honeypotEnabled,
		accepting: true
	});

	async function setFormStatus(nextStatus: FormStatus) {
		status = nextStatus;
		await saveForm();
	}

	async function saveForm() {
		saving = true;
		savedBanner = false;
		errorMsg = '';
		try {
			const res = await api<{ form: FormRecord }>(`/api/forms/${form.id}`, {
				method: 'PATCH',
				body: JSON.stringify({
					title,
					slug,
					description,
					status,
					fields,
					settings,
					actions
				})
			});
			form = res.form;
			title = res.form.title;
			slug = res.form.slug;
			status = res.form.status;
			fields = res.form.fields;
			settings = res.form.settings;
			actions = res.form.actions;
			savedBanner = true;
			setTimeout(() => (savedBanner = false), 2500);
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Could not save form';
		} finally {
			saving = false;
		}
	}

	function addField(type: FormFieldType = 'text') {
		const id = makeFormId('fld');
		const label =
			type === 'divider'
				? 'Divider'
				: type === 'heading'
					? 'Section heading'
					: type === 'consent'
						? 'I agree to the privacy policy'
						: `New ${type.replace('_', ' ')}`;
		const next: FormField = {
			id,
			name: sanitizeFieldName(label),
			type,
			label,
			width: 'full',
			...(CHOICE_FIELD_TYPES.has(type)
				? {
						options: [
							{ label: 'Option 1', value: 'option_1' },
							{ label: 'Option 2', value: 'option_2' }
						]
					}
				: {})
		};
		fields = [...fields, next];
		selectedFieldId = id;
	}

	function moveField(index: number, dir: -1 | 1) {
		const target = index + dir;
		if (target < 0 || target >= fields.length) return;
		const copy = [...fields];
		const [item] = copy.splice(index, 1);
		copy.splice(target, 0, item);
		fields = copy;
	}

	function removeField(id: string) {
		fields = fields.filter((f) => f.id !== id);
		if (selectedFieldId === id) {
			selectedFieldId = fields[0]?.id ?? null;
		}
	}

	function updateFieldOptionsText(field: FormField, raw: string) {
		const options = raw
			.split('\n')
			.map((line) => line.trim())
			.filter(Boolean)
			.map((line) => {
				const [labelPart, valuePart] = line.split('|').map((s) => s.trim());
				const label = labelPart || valuePart || line;
				const value = valuePart || sanitizeFieldName(label);
				return { label, value };
			});
		fields = fields.map((f) => (f.id === field.id ? { ...f, options } : f));
	}

	function optionsToText(field: FormField): string {
		return (field.options ?? []).map((o) => (o.label === o.value ? o.label : `${o.label} | ${o.value}`)).join('\n');
	}

	async function refreshSubmissions() {
		const params = new URLSearchParams({ limit: '100' });
		if (statusFilter !== 'all') params.set('status', statusFilter);
		if (searchQuery.trim()) params.set('q', searchQuery.trim());
		try {
			const res = await api<{ submissions: FormSubmissionRecord[] }>(
				`/api/forms/${form.id}/submissions?${params.toString()}`
			);
			submissions = res.submissions;
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Could not load submissions';
		}
	}

	function openSubmission(sub: FormSubmissionRecord) {
		selectedSubmission = sub;
		noteDraft = sub.notes;
	}

	async function updateSubmission(sub: FormSubmissionRecord, next: { status?: FormSubmissionStatus; notes?: string }) {
		try {
			const res = await api<{ submission: FormSubmissionRecord }>(
				`/api/forms/${form.id}/submissions/${sub.id}`,
				{
					method: 'PATCH',
					body: JSON.stringify(next)
				}
			);
			submissions = submissions.map((s) => (s.id === sub.id ? res.submission : s));
			if (selectedSubmission?.id === sub.id) {
				selectedSubmission = res.submission;
				noteDraft = res.submission.notes;
			}
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Could not update submission';
		}
	}

	async function bulkSetStatus(nextStatus: FormSubmissionStatus) {
		if (selectedIds.length === 0) return;
		try {
			await api(`/api/forms/${form.id}/submissions`, {
				method: 'PATCH',
				body: JSON.stringify({ ids: selectedIds, status: nextStatus })
			});
			selectedIds = [];
			await refreshSubmissions();
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Could not update selected submissions';
		}
	}

	async function confirmDeleteSubmissions() {
		if (pendingDeleteIds.length === 0) return;
		try {
			await api(`/api/forms/${form.id}/submissions`, {
				method: 'DELETE',
				body: JSON.stringify({ ids: pendingDeleteIds })
			});
			submissions = submissions.filter((s) => !pendingDeleteIds.includes(s.id));
			selectedIds = selectedIds.filter((id) => !pendingDeleteIds.includes(id));
			if (selectedSubmission && pendingDeleteIds.includes(selectedSubmission.id)) {
				selectedSubmission = null;
			}
			pendingDeleteIds = [];
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Could not delete submissions';
		}
	}

	function toggleSelect(id: string) {
		if (selectedIds.includes(id)) selectedIds = selectedIds.filter((x) => x !== id);
		else selectedIds = [...selectedIds, id];
	}

	function formatCell(val: unknown): string {
		if (val === null || val === undefined || val === '') return '—';
		if (Array.isArray(val)) return val.join(', ');
		if (typeof val === 'boolean') return val ? 'Yes' : 'No';
		return String(val);
	}
</script>

<div class="pb-12">
	<div class="mb-4 flex flex-wrap items-center justify-between gap-3">
		<div class="flex items-center gap-3">
			<a
				href="/web/forms"
				class="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted hover:text-text"
				aria-label="Back to forms"
			>
				<ArrowLeft size={15} />
			</a>
			<div>
				<p class="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted">
					slug: {slug} · {status}
				</p>
				<h1 class="text-lg font-semibold tracking-tight text-text">{title || 'Untitled Form'}</h1>
			</div>
		</div>

		<div class="flex items-center gap-2">
			{#if savedBanner}
				<span class="inline-flex items-center gap-1 rounded-lg bg-emerald-600/12 px-2.5 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
					<Check size={13} /> Saved
				</span>
			{/if}
			{#if status !== 'published'}
				<button
					type="button"
					disabled={saving}
					class="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
					onclick={() => void setFormStatus('published')}
				>
					Publish form
				</button>
			{:else}
				<span class="rounded-lg bg-emerald-600/12 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
					Published
				</span>
			{/if}
			<button
				type="button"
				disabled={saving}
				class="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
				onclick={() => void saveForm()}
			>
				<Save size={14} /> {saving ? 'Saving…' : 'Save form'}
			</button>
		</div>
	</div>

	{#if errorMsg}
		<p role="alert" class="mb-4 rounded-xl bg-red-600/10 px-4 py-3 text-sm text-red-700 dark:text-red-400">
			{errorMsg}
		</p>
	{/if}

	<Tabs.Root bind:value={activeTab}>
		<Tabs.List class="mb-5 inline-flex gap-1 rounded-xl border border-border bg-surface p-1">
			<Tabs.Trigger
				value="builder"
				class="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium text-muted data-[state=active]:bg-bg data-[state=active]:text-text data-[state=active]:shadow-sm"
			>
				Builder & Preview
			</Tabs.Trigger>
			<Tabs.Trigger
				value="submissions"
				class="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium text-muted data-[state=active]:bg-bg data-[state=active]:text-text data-[state=active]:shadow-sm"
			>
				Submissions ({submissions.length})
			</Tabs.Trigger>
			<Tabs.Trigger
				value="settings"
				class="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium text-muted data-[state=active]:bg-bg data-[state=active]:text-text data-[state=active]:shadow-sm"
			>
				Settings &amp; Project Sync
			</Tabs.Trigger>
		</Tabs.List>

		<!-- TAB 1: BUILDER & PREVIEW -->
		<Tabs.Content value="builder">
			<div class="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
				<div class="space-y-4">
					<div class="rounded-xl border border-border bg-surface p-4">
						<div class="mb-3 flex items-center justify-between">
							<h2 class="text-sm font-semibold text-text">Fields ({fields.length})</h2>
							<button
								type="button"
								class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-bg px-2.5 py-1 text-xs font-medium text-text hover:border-accent"
								onclick={() => addField('text')}
							>
								<Plus size={13} /> Add field
							</button>
						</div>

						<div class="space-y-1.5">
							{#each fields as field, idx (field.id)}
								<div
									class={[
										'flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs',
										selectedFieldId === field.id
											? 'border-accent bg-accent-soft/35'
											: 'border-border bg-bg hover:border-border-strong'
									]}
								>
									<button
										type="button"
										class="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
										onclick={() => (selectedFieldId = field.id)}
									>
										<span class="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] text-muted">
											{field.type}
										</span>
										<span class="truncate font-medium text-text">{field.label}</span>
										{#if field.validation?.required}
											<span class="text-red-500">*</span>
										{/if}
									</button>
									<div class="flex shrink-0 items-center gap-0.5">
										<button
											type="button"
											class="cursor-pointer rounded p-1 text-muted hover:text-text disabled:opacity-30"
											aria-label="Move field up"
											disabled={idx === 0}
											onclick={() => moveField(idx, -1)}
										>
											<ArrowUp size={12} />
										</button>
										<button
											type="button"
											class="cursor-pointer rounded p-1 text-muted hover:text-text disabled:opacity-30"
											aria-label="Move field down"
											disabled={idx === fields.length - 1}
											onclick={() => moveField(idx, 1)}
										>
											<ArrowDown size={12} />
										</button>
										<button
											type="button"
											class="cursor-pointer rounded p-1 text-muted hover:text-red-600"
											aria-label="Remove field"
											onclick={() => removeField(field.id)}
										>
											<Trash2 size={12} />
										</button>
									</div>
								</div>
							{/each}
						</div>
					</div>

					{#if selectedField}
						<div class="space-y-3 rounded-xl border border-border bg-surface p-4">
							<h3 class="text-xs font-semibold uppercase tracking-wide text-muted">Edit field</h3>

							<div class="grid gap-3 sm:grid-cols-2">
								<label class="grid gap-1 text-xs text-muted">
									<span>Label</span>
									<input
										type="text"
										bind:value={selectedField.label}
										class="rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs text-text"
									/>
								</label>
								<label class="grid gap-1 text-xs text-muted">
									<span>Field key</span>
									<input
										type="text"
										bind:value={selectedField.name}
										class="rounded-lg border border-border bg-bg px-2.5 py-1.5 font-mono text-xs text-text"
									/>
								</label>
								<label class="grid gap-1 text-xs text-muted">
									<span>Type</span>
									<select
										bind:value={selectedField.type}
										class="rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs text-text"
									>
										{#each FORM_FIELD_TYPES as t (t)}
											<option value={t}>{t}</option>
										{/each}
									</select>
								</label>
								<label class="grid gap-1 text-xs text-muted">
									<span>Width</span>
									<select
										bind:value={selectedField.width}
										class="rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs text-text"
									>
										<option value="full">Full width</option>
										<option value="half">Half (1/2)</option>
										<option value="third">Third (1/3)</option>
									</select>
								</label>
							</div>

							<div class="grid gap-3 sm:grid-cols-2">
								<label class="grid gap-1 text-xs text-muted">
									<span>Placeholder</span>
									<input
										type="text"
										bind:value={selectedField.placeholder}
										class="rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs text-text"
									/>
								</label>
								<label class="grid gap-1 text-xs text-muted">
									<span>Help text</span>
									<input
										type="text"
										bind:value={selectedField.helpText}
										class="rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs text-text"
									/>
								</label>
							</div>

							{#if CHOICE_FIELD_TYPES.has(selectedField.type)}
								<label class="grid gap-1 text-xs text-muted">
									<span>Options (one per line, optional `Label | value`)</span>
									<textarea
										rows="4"
										value={optionsToText(selectedField)}
										oninput={(e) =>
											updateFieldOptionsText(selectedField, (e.currentTarget as HTMLTextAreaElement).value)}
										class="rounded-lg border border-border bg-bg px-2.5 py-1.5 font-mono text-xs text-text"
									></textarea>
								</label>
							{/if}

							{#if !DISPLAY_ONLY_FIELD_TYPES.has(selectedField.type)}
								<label class="inline-flex cursor-pointer items-center gap-2 text-xs text-text">
									<input
										type="checkbox"
										checked={Boolean(selectedField.validation?.required)}
										onchange={(e) => {
											const checked = (e.currentTarget as HTMLInputElement).checked;
											fields = fields.map((f) =>
												f.id === selectedField.id
													? { ...f, validation: { ...(f.validation ?? {}), required: checked } }
													: f
											);
										}}
									/>
									Required field
								</label>
							{/if}
						</div>
					{/if}
				</div>

				<!-- Live Preview -->
				<div class="rounded-2xl border border-dashed border-border bg-bg p-5">
					<p class="mb-3 font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted">
						Live Preview (preview mode — submissions disabled)
					</p>
					<FormRenderer form={previewDef} previewMode={true} />
				</div>
			</div>
		</Tabs.Content>

		<!-- TAB 2: SUBMISSIONS -->
		<Tabs.Content value="submissions">
			<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
				<div class="flex flex-wrap items-center gap-2">
					<div class="relative">
						<Search size={13} class="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted" />
						<input
							type="search"
							placeholder="Search submissions…"
							bind:value={searchQuery}
							onkeydown={(e) => e.key === 'Enter' && void refreshSubmissions()}
							class="rounded-lg border border-border bg-surface py-1.5 pr-3 pl-8 text-xs text-text"
						/>
					</div>
					<select
						bind:value={statusFilter}
						onchange={() => void refreshSubmissions()}
						class="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text"
					>
						<option value="all">All statuses</option>
						{#each FORM_SUBMISSION_STATUSES as st (st)}
							<option value={st}>{st}</option>
						{/each}
					</select>
					<button
						type="button"
						class="cursor-pointer rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text hover:border-accent"
						onclick={() => void refreshSubmissions()}
					>
						Refresh
					</button>
				</div>

				<div class="flex items-center gap-2">
					{#if selectedIds.length > 0}
						<button
							type="button"
							class="cursor-pointer rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text"
							onclick={() => void bulkSetStatus('read')}
						>
							Mark read ({selectedIds.length})
						</button>
						<button
							type="button"
							class="cursor-pointer rounded-lg border border-red-500/40 bg-red-600/10 px-2.5 py-1.5 text-xs text-red-700 dark:text-red-400"
							onclick={() => (pendingDeleteIds = [...selectedIds])}
						>
							Delete ({selectedIds.length})
						</button>
					{/if}
					<a
						href="/api/forms/{form.id}/export?format=csv{statusFilter !== 'all' ? `&status=${statusFilter}` : ''}"
						class="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-text hover:border-accent"
					>
						<Download size={13} /> CSV
					</a>
					<a
						href="/api/forms/{form.id}/export?format=json{statusFilter !== 'all' ? `&status=${statusFilter}` : ''}"
						class="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-text hover:border-accent"
					>
						<Download size={13} /> JSON
					</a>
				</div>
			</div>

			{#if submissions.length === 0}
				<div class="rounded-2xl border border-dashed border-border bg-surface/60 p-10 text-center text-xs text-muted">
					No submissions yet. Embed this form using the <strong class="text-text">Form</strong> block in Studio with slug <code class="font-mono text-text">{slug}</code>.
				</div>
			{:else}
				<div class="overflow-x-auto rounded-xl border border-border bg-surface">
					<table class="w-full text-left text-xs">
						<thead class="border-b border-border bg-bg text-[11px] text-muted">
							<tr>
								<th class="w-8 px-3 py-2.5"></th>
								<th class="px-3 py-2.5 font-medium">Status</th>
								<th class="px-3 py-2.5 font-medium">Submitted</th>
								{#each dataFields.slice(0, 4) as col (col.id)}
									<th class="px-3 py-2.5 font-medium">{col.label}</th>
								{/each}
								<th class="px-3 py-2.5 text-right font-medium">Actions</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-border">
							{#each submissions as sub (sub.id)}
								<tr class="hover:bg-bg/60">
									<td class="px-3 py-2.5">
										<input
											type="checkbox"
											checked={selectedIds.includes(sub.id)}
											onchange={() => toggleSelect(sub.id)}
										/>
									</td>
									<td class="px-3 py-2.5">
										<span class="rounded-full bg-accent-soft px-2 py-0.5 text-[10.5px] font-medium capitalize text-accent">
											{sub.status}
										</span>
									</td>
									<td class="whitespace-nowrap px-3 py-2.5 text-muted">
										{new Date(sub.createdAt).toLocaleString()}
									</td>
									{#each dataFields.slice(0, 4) as col (col.id)}
										<td class="max-w-[200px] truncate px-3 py-2.5 text-text">
											{formatCell(sub.data[col.name])}
										</td>
									{/each}
									<td class="whitespace-nowrap px-3 py-2.5 text-right">
										<button
											type="button"
											class="cursor-pointer font-medium text-accent hover:underline"
											onclick={() => openSubmission(sub)}
										>
											View
										</button>
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}

			{#if selectedSubmission}
				<div class="mt-4 rounded-xl border border-border bg-surface p-5">
					<div class="mb-4 flex items-start justify-between gap-4">
						<div>
							<p class="font-mono text-[10.5px] text-muted">{selectedSubmission.id}</p>
							<p class="text-xs text-muted">{new Date(selectedSubmission.createdAt).toLocaleString()}</p>
							{#if selectedSubmission.syncedRowId}
								<span class="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-600/12 px-2 py-0.5 text-[10.5px] text-emerald-700 dark:text-emerald-400">
									<Database size={11} /> Synced row: {selectedSubmission.syncedRowId}
								</span>
							{/if}
						</div>
						<button
							type="button"
							class="cursor-pointer rounded-lg p-1 text-muted hover:text-text"
							onclick={() => (selectedSubmission = null)}
						>
							<X size={16} />
						</button>
					</div>

					<dl class="mb-4 grid gap-3 sm:grid-cols-2">
						{#each Object.entries(selectedSubmission.data) as [k, v] (k)}
							<div class="rounded-lg border border-border bg-bg p-3">
								<dt class="font-mono text-[10.5px] uppercase text-muted">{k}</dt>
								<dd class="mt-1 whitespace-pre-wrap text-sm text-text">{formatCell(v)}</dd>
							</div>
						{/each}
					</dl>

					<div class="grid gap-3 border-t border-border pt-4 sm:grid-cols-[180px_1fr]">
						<label class="grid gap-1 text-xs text-muted">
							<span>Status</span>
							<select
								value={selectedSubmission.status}
								onchange={(e) =>
									selectedSubmission &&
									void updateSubmission(selectedSubmission, {
										status: (e.currentTarget as HTMLSelectElement).value as FormSubmissionStatus
									})}
								class="rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs text-text"
							>
								{#each FORM_SUBMISSION_STATUSES as st (st)}
									<option value={st}>{st}</option>
								{/each}
							</select>
						</label>
						<label class="grid gap-1 text-xs text-muted">
							<span>Internal notes</span>
							<textarea
								rows="2"
								bind:value={noteDraft}
								class="rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs text-text"
							></textarea>
						</label>
					</div>
					<div class="mt-3 flex items-center justify-between">
						<button
							type="button"
							class="cursor-pointer text-xs font-medium text-red-600 hover:underline"
							onclick={() => selectedSubmission && (pendingDeleteIds = [selectedSubmission.id])}
						>
							Delete submission
						</button>
						<button
							type="button"
							class="cursor-pointer rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white"
							onclick={() =>
								selectedSubmission && void updateSubmission(selectedSubmission, { notes: noteDraft })}
						>
							Save notes
						</button>
					</div>
				</div>
			{/if}
		</Tabs.Content>

		<!-- TAB 3: SETTINGS & PROJECT SYNC -->
		<Tabs.Content value="settings">
			<div class="grid gap-5 lg:grid-cols-2">
				<section class="space-y-3 rounded-xl border border-border bg-surface p-5">
					<h2 class="text-sm font-semibold text-text">General & Publication</h2>
					<label class="grid gap-1 text-xs text-muted">
						<span>Form title</span>
						<input type="text" bind:value={title} class="rounded-lg border border-border bg-bg px-3 py-2 text-xs text-text" />
					</label>
					<label class="grid gap-1 text-xs text-muted">
						<span>Slug (used in Page Builder & API)</span>
						<input type="text" bind:value={slug} class="rounded-lg border border-border bg-bg px-3 py-2 font-mono text-xs text-text" />
					</label>
					<label class="grid gap-1 text-xs text-muted">
						<span>Description</span>
						<textarea rows="2" bind:value={description} class="rounded-lg border border-border bg-bg px-3 py-2 text-xs text-text"></textarea>
					</label>
					<label class="grid gap-1 text-xs text-muted">
						<span>Status</span>
						<select bind:value={status} class="rounded-lg border border-border bg-bg px-3 py-2 text-xs text-text">
							<option value="draft">Draft (hidden from public site)</option>
							<option value="published">Published (accepting submissions)</option>
							<option value="archived">Archived</option>
						</select>
					</label>
					<label class="grid gap-1 text-xs text-muted">
						<span>Submit button label</span>
						<input type="text" bind:value={settings.submitLabel} class="rounded-lg border border-border bg-bg px-3 py-2 text-xs text-text" />
					</label>
					<label class="grid gap-1 text-xs text-muted">
						<span>Success message</span>
						<textarea rows="2" bind:value={settings.successMessage} class="rounded-lg border border-border bg-bg px-3 py-2 text-xs text-text"></textarea>
					</label>
					<label class="grid gap-1 text-xs text-muted">
						<span>Redirect URL after submit (optional)</span>
						<input type="url" bind:value={settings.redirectUrl} placeholder="https:// or /thanks" class="rounded-lg border border-border bg-bg px-3 py-2 text-xs text-text" />
					</label>
				</section>

				<div class="space-y-5">
					<section class="space-y-3 rounded-xl border border-border bg-surface p-5">
						<h2 class="flex items-center gap-1.5 text-sm font-semibold text-text">
							<Database size={15} class="text-accent" /> Project Sync &amp; Actions
						</h2>
						<label class="grid gap-1 text-xs text-muted">
							<span>Also mirror each submission as a row in a Project (optional)</span>
							<select
								bind:value={actions.syncDatabasePageId}
								class="rounded-lg border border-border bg-bg px-3 py-2 text-xs text-text"
							>
								<option value="">Off — keep in Forms &amp; Collected Data only</option>
								{#each data.databases as db (db.id)}
									<option value={db.id}>{db.title}</option>
								{/each}
							</select>
						</label>
						<label class="inline-flex cursor-pointer items-center gap-2 text-xs text-text">
							<input type="checkbox" bind:checked={actions.notifyInApp} />
							Send in-app notification on new submission
						</label>
						<label class="inline-flex cursor-pointer items-center gap-2 text-xs text-text">
							<input type="checkbox" bind:checked={actions.notifyEmail} />
							Send email alert via Resend integration
						</label>
						<label class="grid gap-1 text-xs text-muted">
							<span>Outbound Webhook URL (optional, HMAC-SHA256 signed)</span>
							<input
								type="url"
								bind:value={actions.webhookUrl}
								placeholder="https://example.com/webhook"
								class="rounded-lg border border-border bg-bg px-3 py-2 text-xs text-text"
							/>
						</label>
					</section>

					<section class="space-y-3 rounded-xl border border-border bg-surface p-5">
						<h2 class="text-sm font-semibold text-text">Security & Spam Protection</h2>
						<label class="inline-flex cursor-pointer items-center gap-2 text-xs text-text">
							<input type="checkbox" bind:checked={settings.honeypotEnabled} />
							Enable hidden honeypot field
						</label>
						<div class="grid gap-3 sm:grid-cols-2">
							<label class="grid gap-1 text-xs text-muted">
								<span>Turnstile mode</span>
								<select bind:value={settings.turnstileMode} class="rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs text-text">
									<option value="inherit">Inherit integration secret</option>
									<option value="required">Require Turnstile</option>
									<option value="off">Off</option>
								</select>
							</label>
							<label class="grid gap-1 text-xs text-muted">
								<span>Rate limit / hour (IP & email)</span>
								<input type="number" min="1" max="1000" bind:value={settings.rateLimitPerHour} class="rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs text-text" />
							</label>
							<label class="grid gap-1 text-xs text-muted">
								<span>Min fill time (seconds)</span>
								<input type="number" min="0" max="60" bind:value={settings.minSubmitSeconds} class="rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs text-text" />
							</label>
							<label class="grid gap-1 text-xs text-muted">
								<span>Retention (days, blank = forever)</span>
								<input
									type="number"
									min="1"
									max="3650"
									value={settings.retentionDays ?? ''}
									oninput={(e) => {
										const raw = (e.currentTarget as HTMLInputElement).value;
										settings.retentionDays = raw ? Number(raw) : null;
									}}
									class="rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs text-text"
								/>
							</label>
						</div>
					</section>
				</div>
			</div>
		</Tabs.Content>
	</Tabs.Root>
</div>

<ConfirmDialog
	open={pendingDeleteIds.length > 0}
	title="Delete {pendingDeleteIds.length === 1 ? 'submission' : `${pendingDeleteIds.length} submissions`}?"
	message="This permanently removes the selected submission data from the CMS."
	confirmLabel="Delete"
	danger
	oncancel={() => (pendingDeleteIds = [])}
	onconfirm={() => void confirmDeleteSubmissions()}
/>
