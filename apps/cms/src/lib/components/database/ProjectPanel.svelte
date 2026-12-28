<script lang="ts">
	import { CheckCircle2, FileText, KanbanSquare, Play, Plus, X } from '@lucide/svelte';
	import { Dialog } from 'bits-ui';
	import { api, ApiError } from '#lib/api.js';
	import PageIcon from '#lib/components/page/PageIcon.svelte';
	import Checkbox from '#lib/components/ui/Checkbox.svelte';
	import Sheet from '#lib/components/ui/Sheet.svelte';
	import ToggleGroup from '#lib/components/ui/ToggleGroup.svelte';
	import { projectKeySchema, type SprintStatus, type SprintView } from '#lib/projects.js';
	import { summarizeSprintClosure } from './sprint-summary.js';
	import type { DatabaseStore } from './store.svelte.js';

	interface LinkedDocItem {
		pageId: string;
		title: string;
		icon: string | null;
		rowId: string;
		issueKey: string | null;
		createdAt: number;
	}

	let {
		store,
		pageId,
		open = $bindable(false),
		onkeychange,
		onsprintschange
	}: {
		store?: DatabaseStore;
		pageId: string;
		open?: boolean;
		onkeychange?: (key: string | null) => void;
		onsprintschange?: (sprints: SprintView[]) => void;
	} = $props();

	let keyInput = $state('');
	let activeKey = $state<string | null>(null);
	let nextIssueNumber = $state<number | null>(null);
	let keySaving = $state(false);
	let keyError = $state<string | null>(null);
	let keySaved = $state<string | null>(null);

	let sprints = $state.raw<SprintView[]>([]);
	let linkedDocs = $state.raw<LinkedDocItem[]>([]);
	let activeTab = $state<'settings' | 'docs'>('settings');
	let sprintsLoading = $state(false);
	let sprintsError = $state<string | null>(null);
	let loadedPageId = '';

	const PANEL_TABS = [
		{ value: 'settings', label: 'Key & Sprints' },
		{ value: 'docs', label: 'Docs' }
	] as const;

	let newName = $state('');
	let newGoal = $state('');
	let creatingSprint = $state(false);
	let busySprintId = $state<string | null>(null);
	let closingSprint = $state<SprintView | null>(null);
	let moveRemainingToBacklog = $state(true);

	const closingSummary = $derived(
		closingSprint && store ? summarizeSprintClosure(store.rows, store.properties, closingSprint.id) : null
	);

	const STATUS_LABEL: Record<SprintStatus, string> = {
		planned: 'Planned',
		active: 'Active',
		completed: 'Completed'
	};

	function statusBadgeClass(status: SprintStatus): string {
		if (status === 'active') return 'border-accent/30 bg-accent-soft text-accent';
		if (status === 'completed') return 'border-border bg-surface text-muted';
		return 'border-border bg-surface-alt text-muted';
	}

	function errorMessage(err: unknown, fallback: string): string {
		return err instanceof ApiError ? err.message : fallback;
	}

	async function loadProject(id: string, isCurrent: () => boolean) {
		sprintsLoading = true;
		sprintsError = null;
		try {
			const [sprintsRes, keyRes, docsRes] = await Promise.all([
				api<{ sprints: SprintView[] }>(`/api/projects/sprints?pageId=${encodeURIComponent(id)}`),
				api<{ projectKey: string | null; nextIssueNumber: number }>(
					`/api/projects/key?pageId=${encodeURIComponent(id)}`
				),
				api<{ docs: LinkedDocItem[] }>(`/api/projects/links?databaseId=${encodeURIComponent(id)}`)
			]);
			if (isCurrent()) {
				sprints = sprintsRes.sprints ?? [];
				linkedDocs = docsRes.docs ?? [];
				onsprintschange?.(sprints);
				activeKey = keyRes.projectKey;
				nextIssueNumber = keyRes.nextIssueNumber;
				if (keyRes.projectKey) keyInput = keyRes.projectKey;
				onkeychange?.(keyRes.projectKey);
				loadedPageId = id;
			}
		} catch (err) {
			if (isCurrent()) {
				sprintsError = errorMessage(err, 'Could not load project settings.');
			}
		} finally {
			if (isCurrent()) {
				sprintsLoading = false;
			}
		}
	}

	$effect(() => {
		const id = pageId;
		const isOpen = open;
		if (loadedPageId && loadedPageId !== id) {
			loadedPageId = '';
			keyError = null;
			keySaved = null;
			activeKey = null;
			nextIssueNumber = null;
			sprints = [];
			linkedDocs = [];
			sprintsError = null;
		}
		if (!isOpen || loadedPageId === id) return;
		let current = true;
		void loadProject(id, () => current);
		return () => {
			current = false;
		};
	});

	async function saveProjectKey(e: SubmitEvent) {
		e.preventDefault();
		keyError = null;
		keySaved = null;
		const parsed = projectKeySchema.safeParse(keyInput);
		if (!parsed.success) {
			keyError = parsed.error.issues[0]?.message ?? 'Invalid project key.';
			return;
		}
		keySaving = true;
		try {
			const res = await api<{ projectKey: string; nextIssueNumber: number }>('/api/projects/key', {
				method: 'POST',
				json: { pageId, projectKey: parsed.data }
			});
			activeKey = res.projectKey;
			nextIssueNumber = res.nextIssueNumber;
			keyInput = res.projectKey;
			onkeychange?.(res.projectKey);
			keySaved = `Saved key ${res.projectKey} (next issue ${res.projectKey}-${res.nextIssueNumber}).`;
		} catch (err) {
			keyError = errorMessage(err, 'Could not save project key.');
		} finally {
			keySaving = false;
		}
	}

	async function handleCreateSprint(e: SubmitEvent) {
		e.preventDefault();
		sprintsError = null;
		const name = newName.trim();
		const goal = newGoal.trim();
		if (!name) {
			sprintsError = 'Sprint name is required.';
			return;
		}
		creatingSprint = true;
		try {
			const res = await api<{ sprint: SprintView }>('/api/projects/sprints', {
				method: 'POST',
				json: { pageId, name, goal, startsAt: null, endsAt: null }
			});
			sprints = [res.sprint, ...sprints];
			onsprintschange?.(sprints);
			newName = '';
			newGoal = '';
		} catch (err) {
			sprintsError = errorMessage(err, 'Could not create sprint.');
		} finally {
			creatingSprint = false;
		}
	}

	async function updateSprintStatus(sprintId: string, status: SprintStatus): Promise<boolean> {
		sprintsError = null;
		busySprintId = sprintId;
		try {
			await api<{ ok: boolean }>('/api/projects/sprints', {
				method: 'PATCH',
				json: { sprintId, status }
			});
			sprints = sprints.map((s) => (s.id === sprintId ? { ...s, status } : s));
			onsprintschange?.(sprints);
			return true;
		} catch (err) {
			sprintsError = errorMessage(err, 'Could not update sprint status.');
			return false;
		} finally {
			busySprintId = null;
		}
	}

	function requestCompleteSprint(sprint: SprintView) {
		if (sprint.status === 'active' && store) {
			moveRemainingToBacklog = true;
			closingSprint = sprint;
			return;
		}
		void updateSprintStatus(sprint.id, 'completed');
	}

	async function confirmCloseSprint() {
		const sprint = closingSprint;
		const summary = closingSummary;
		if (!sprint) return;
		const ok = await updateSprintStatus(sprint.id, 'completed');
		if (!ok) return;
		if (store && moveRemainingToBacklog && summary && summary.remainingRows.length > 0) {
			for (const row of summary.remainingRows) {
				store.setRowSprint(row.id, null);
			}
		}
		closingSprint = null;
	}
</script>

<Sheet bind:open side="right" ariaLabel="Project settings">
	<div class="flex h-full flex-col">
		<header class="flex items-center justify-between gap-2 border-b border-border px-5 py-4">
			<div class="flex items-center gap-2">
				<span class="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent">
					<KanbanSquare size={16} aria-hidden="true" />
				</span>
				<div>
					<h2 class="text-sm font-semibold text-text">Project settings</h2>
					<p class="text-xs text-muted">Issue key &amp; sprints for this project</p>
				</div>
			</div>
			<button
				type="button"
				class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
				aria-label="Close project panel"
				onclick={() => (open = false)}
				data-testid="project-panel-close"
			>
				<X size={16} aria-hidden="true" />
			</button>
		</header>

		<div class="border-b border-border px-5 py-2.5">
			<ToggleGroup
				value={activeTab}
				options={PANEL_TABS}
				ariaLabel="Project panel section"
				onValueChange={(next) => (activeTab = next === 'docs' ? 'docs' : 'settings')}
				testId="project-panel-tabs"
			/>
		</div>

		<div class="flex-1 space-y-6 overflow-y-auto px-5 py-5">
			{#if activeTab === 'docs'}
				<section aria-labelledby="project-docs-heading" class="space-y-3">
					<div class="flex items-center justify-between gap-2">
						<h3 id="project-docs-heading" class="text-xs font-semibold tracking-wide text-muted uppercase">
							Linked docs
						</h3>
						{#if linkedDocs.length > 0}
							<span class="rounded-full bg-surface-alt px-2 py-0.5 text-xs font-medium text-muted">
								{linkedDocs.length}
							</span>
						{/if}
					</div>
					{#if sprintsLoading && linkedDocs.length === 0}
						<p class="py-6 text-center text-sm text-muted">Loading docs…</p>
					{:else if linkedDocs.length === 0}
						<div class="rounded-xl border border-dashed border-border px-4 py-6 text-center" data-testid="project-docs-empty">
							<FileText size={20} class="mx-auto mb-2 text-muted" aria-hidden="true" />
							<p class="text-sm font-medium text-text">No linked docs yet</p>
							<p class="mt-1 text-xs text-muted">Link any page to an item in this project to see it here.</p>
						</div>
					{:else}
						<ul class="space-y-1.5" data-testid="project-docs-list">
							{#each linkedDocs as doc (`${doc.pageId}:${doc.rowId}`)}
								<li>
									<a
										href="/p/{doc.pageId}"
										onclick={() => (open = false)}
										class="flex items-center gap-2 rounded-lg border border-border bg-surface-alt/40 px-3 py-2 text-sm text-text transition-colors hover:border-accent/40 hover:bg-surface-alt"
									>
										<PageIcon icon={doc.icon} kind="doc" class="shrink-0" />
										<span class="min-w-0 flex-1 truncate font-medium">{doc.title || 'Untitled'}</span>
										{#if doc.issueKey}
											<span class="shrink-0 rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted">
												{doc.issueKey}
											</span>
										{/if}
									</a>
								</li>
							{/each}
						</ul>
					{/if}
				</section>
			{:else}
			<section aria-labelledby="project-key-heading" class="space-y-3">
				<div>
					<h3 id="project-key-heading" class="text-xs font-semibold tracking-wide text-muted uppercase">
						Project key
					</h3>
					<p class="mt-1 text-xs text-muted">
						Enable short issue keys like <span class="font-mono text-text">NRJ-1</span> (2–8 letters or numbers).
					</p>
				</div>

				<form class="flex items-center gap-2" onsubmit={saveProjectKey}>
					<label for="project-key-input" class="sr-only">Project key</label>
					<input
						id="project-key-input"
						type="text"
						maxlength={8}
						placeholder="NRJ"
						bind:value={keyInput}
						oninput={() => {
							keyInput = keyInput.toUpperCase();
							keyError = null;
							keySaved = null;
						}}
						class="min-w-0 flex-1 rounded-lg border border-border bg-surface-alt px-3 py-2 font-mono text-sm text-text uppercase placeholder:text-muted/60 focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none"
						data-testid="project-key-input"
					/>
					<button
						type="submit"
						disabled={keySaving || !keyInput.trim()}
						class="inline-flex shrink-0 items-center justify-center rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
						data-testid="project-key-save"
					>
						{keySaving ? 'Saving…' : 'Save key'}
					</button>
				</form>

				{#if activeKey && nextIssueNumber !== null && !keySaved}
					<p class="text-xs text-muted">
						Current key: <span class="font-mono font-medium text-text">{activeKey}</span> · Next: <span class="font-mono text-text">{activeKey}-{nextIssueNumber}</span>
					</p>
				{/if}

				{#if keySaved}
					<p class="rounded-lg border border-accent/20 bg-accent-soft px-3 py-2 text-xs text-accent" role="status" data-testid="project-key-saved">
						{keySaved}
					</p>
				{/if}

				{#if keyError}
					<p class="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300" role="alert" data-testid="project-key-error">
						{keyError}
					</p>
				{/if}
			</section>

			<hr class="border-border" />

			<section aria-labelledby="project-sprints-heading" class="space-y-4">
				<div class="flex items-center justify-between gap-2">
					<h3 id="project-sprints-heading" class="text-xs font-semibold tracking-wide text-muted uppercase">
						Sprints
					</h3>
					{#if sprints.length > 0}
						<span class="rounded-full bg-surface-alt px-2 py-0.5 text-xs font-medium text-muted">
							{sprints.length}
						</span>
					{/if}
				</div>

				<form class="space-y-2.5 rounded-xl border border-border bg-surface-alt/50 p-3" onsubmit={handleCreateSprint}>
					<div class="space-y-1">
						<label for="sprint-name-input" class="sr-only">Sprint name</label>
						<input
							id="sprint-name-input"
							type="text"
							maxlength={80}
							placeholder="Sprint name (e.g. Sprint 1)"
							bind:value={newName}
							class="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text placeholder:text-muted/60 focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none"
							data-testid="sprint-name-input"
						/>
					</div>
					<div class="space-y-1">
						<label for="sprint-goal-input" class="sr-only">Sprint goal</label>
						<input
							id="sprint-goal-input"
							type="text"
							maxlength={300}
							placeholder="Goal (optional)"
							bind:value={newGoal}
							class="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text placeholder:text-muted/60 focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none"
							data-testid="sprint-goal-input"
						/>
					</div>
					<div class="flex justify-end">
						<button
							type="submit"
							disabled={creatingSprint || !newName.trim()}
							class="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
							data-testid="sprint-create"
						>
							<Plus size={14} aria-hidden="true" />
							{creatingSprint ? 'Creating…' : 'Create sprint'}
						</button>
					</div>
				</form>

				{#if sprintsError}
					<p class="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300" role="alert" data-testid="sprint-error">
						{sprintsError}
					</p>
				{/if}

				{#if sprintsLoading && sprints.length === 0}
					<p class="py-6 text-center text-sm text-muted">Loading sprints…</p>
				{:else if sprints.length === 0}
					<div class="rounded-xl border border-dashed border-border px-4 py-6 text-center" data-testid="sprints-empty">
						<p class="text-sm font-medium text-text">No sprints yet</p>
						<p class="mt-1 text-xs text-muted">Create your first sprint above to plan work.</p>
					</div>
				{:else}
					<ul class="space-y-2.5" data-testid="sprints-list">
						{#each sprints as sprint (sprint.id)}
							<li
								class="space-y-2 rounded-xl border border-border bg-surface-alt/40 p-3"
								data-testid="sprint-item"
								data-sprint-id={sprint.id}
							>
								<div class="flex items-start justify-between gap-2">
									<div class="min-w-0 flex-1">
										<p class="truncate text-sm font-medium text-text">{sprint.name}</p>
										{#if sprint.goal}
											<p class="mt-0.5 text-xs text-muted">{sprint.goal}</p>
										{/if}
									</div>
									<span
										class={[
											'shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium',
											statusBadgeClass(sprint.status)
										]}
										data-testid="sprint-status"
									>
										{STATUS_LABEL[sprint.status]}
									</span>
								</div>

								<div class="flex flex-wrap items-center gap-1.5">
									{#if sprint.status !== 'active'}
										<button
											type="button"
											disabled={busySprintId === sprint.id}
											onclick={() => updateSprintStatus(sprint.id, 'active')}
											class="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-xs font-medium text-text transition-colors hover:bg-accent-soft hover:text-accent focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
											data-testid="sprint-start"
										>
											<Play size={12} aria-hidden="true" />
											{sprint.status === 'completed' ? 'Reopen' : 'Start'}
										</button>
									{/if}
									{#if sprint.status !== 'completed'}
										<button
											type="button"
											disabled={busySprintId === sprint.id}
											onclick={() => requestCompleteSprint(sprint)}
											class="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-xs font-medium text-muted transition-colors hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
											data-testid="sprint-complete"
										>
											<CheckCircle2 size={12} aria-hidden="true" />
											Complete
										</button>
									{/if}
								</div>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
			{/if}
		</div>
	</div>
</Sheet>

<Dialog.Root
	open={closingSprint !== null}
	onOpenChange={(next) => {
		if (!next && busySprintId === null) closingSprint = null;
	}}
>
	<Dialog.Portal>
		<Dialog.Overlay class="fixed inset-0 z-50 bg-black/55 backdrop-blur-[4px]" />
		<Dialog.Content
			class="studio-popover fixed top-1/2 left-1/2 z-50 w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 space-y-4 rounded-2xl border border-border bg-surface p-5 text-text shadow-xl outline-none"
			data-testid="sprint-close-dialog"
		>
			{#if closingSprint && closingSummary}
				<div class="space-y-1">
					<Dialog.Title class="text-base font-semibold text-text">
						Complete “{closingSprint.name}”?
					</Dialog.Title>
					<Dialog.Description class="text-xs text-muted">
						Review the issues in this sprint before closing it.
					</Dialog.Description>
				</div>

				<div class="grid grid-cols-2 gap-2.5">
					<div class="rounded-xl border border-border bg-surface-alt/60 px-3 py-2.5">
						<p class="text-[11px] font-medium text-muted uppercase">Completed</p>
						<p class="mt-0.5 text-xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400" data-testid="sprint-close-done">
							{closingSummary.doneCount}
						</p>
					</div>
					<div class="rounded-xl border border-border bg-surface-alt/60 px-3 py-2.5">
						<p class="text-[11px] font-medium text-muted uppercase">Remaining</p>
						<p class="mt-0.5 text-xl font-semibold tabular-nums text-text" data-testid="sprint-close-remaining">
							{closingSummary.remainingCount}
						</p>
					</div>
				</div>

				{#if closingSummary.doneOptionIds.size === 0 && closingSummary.total > 0}
					<p class="text-xs text-muted">
						Completion counts only status options marked complete or with id <span class="font-mono text-text">done</span>.
					</p>
				{/if}

				{#if closingSummary.remainingCount > 0}
					<label class="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-surface-alt/40 px-3 py-2.5 text-sm">
						<Checkbox
							bind:checked={moveRemainingToBacklog}
							ariaLabel="Move remaining issues to backlog"
							testId="sprint-close-move-backlog"
						/>
						<span class="leading-snug">
							<span class="font-medium text-text">
								Move {closingSummary.remainingCount} remaining {closingSummary.remainingCount === 1 ? 'issue' : 'issues'} to backlog
							</span>
							<span class="block text-xs text-muted">
								Leave unchecked to keep them assigned to this completed sprint.
							</span>
						</span>
					</label>
				{:else}
					<p class="rounded-xl border border-border bg-surface-alt/40 px-3 py-2 text-xs text-muted">
						{closingSummary.total === 0
							? 'No issues are assigned to this sprint.'
							: 'All issues in this sprint are complete.'}
					</p>
				{/if}

				<div class="flex items-center justify-end gap-2 pt-1">
					<button
						type="button"
						disabled={busySprintId !== null}
						onclick={() => (closingSprint = null)}
						class="inline-flex items-center justify-center rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text transition-colors hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-50"
						data-testid="sprint-close-cancel"
					>
						Cancel
					</button>
					<button
						type="button"
						disabled={busySprintId !== null}
						onclick={() => void confirmCloseSprint()}
						class="inline-flex items-center justify-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-50"
						data-testid="sprint-close-confirm"
					>
						<CheckCircle2 size={13} aria-hidden="true" />
						{busySprintId !== null ? 'Completing…' : 'Complete sprint'}
					</button>
				</div>
			{/if}
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
