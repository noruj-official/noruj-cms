<script lang="ts">
	import {
		Archive,
		Bell,
		Database,
		Download,
		FileSpreadsheet,
		FileText,
		FolderUp,
		HardDrive,
		Palette,
		Plus,
		Settings as SettingsIcon,
		Sparkles,
		Trash2
	} from '@lucide/svelte';
	import { api } from '#lib/api.js';
	import Checkbox from '#lib/components/ui/Checkbox.svelte';
	import Switch from '#lib/components/ui/Switch.svelte';
	import { workspace } from '#lib/workspace.svelte.js';
	import { onMount, untrack } from 'svelte';
	import ConfirmBox from '../trash/ConfirmBox.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	type Tally = { count: number; bytes: number };
	type Sweep = { dry_run: boolean; files: Tally; in_use: Tally; unused: Tally; recent_unused: Tally; deleted: Tally; remaining: number };

	const MAX_IMPORT_BYTES = 2_000_000;
	const size = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`);
	const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
	const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

	// ---------------------------------------------------------------------------------------------- import
	type Kind = 'markdown' | 'text' | 'csv';
	type Outcome = { ok: true; title: string; url: string; summary: string; warnings: string[] } | { ok: false; error: string };
	let outcome = $state<Record<'markdown' | 'csv', Outcome | null>>({ markdown: null, csv: null });
	let busy = $state<Record<'markdown' | 'csv' | 'files', boolean>>({ markdown: false, csv: false, files: false });

	/** Which importer reads a file, by its extension; null = a type that is not imported. */
	const kindOf = (name: string): Kind | null => (/\.(md|markdown)$/i.test(name) ? 'markdown' : /\.txt$/i.test(name) ? 'text' : /\.csv$/i.test(name) ? 'csv' : null);

	/** Sends one file to its importer; never throws: a problem is an `Outcome` that says what went wrong in plain words. */
	async function importFile(file: File, kind: Kind): Promise<Outcome> {
		if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: `That file is ${size(file.size)}; the limit is 2 MB.` };
		try {
			const form = new FormData();
			form.set('file', file);
			const r = await api<{ title: string; url: string; warnings: string[]; rows?: number; columns?: number }>(`/api/import/${kind}`, { method: 'POST', body: form });
			return { ok: true, title: r.title, url: r.url, warnings: r.warnings, summary: kind === 'csv' ? `${plural(r.rows ?? 0, 'row')}, ${plural(r.columns ?? 0, 'column')}` : 'document' };
		} catch (e) {
			return { ok: false, error: message(e, 'The import failed.') };
		}
	}

	async function upload(slot: 'markdown' | 'csv', input: HTMLInputElement) {
		const file = input.files?.[0];
		if (!file) return;
		outcome[slot] = null;
		busy[slot] = true;
		try {
			// the document picker also takes plain text files, which are not read as Markdown
			const o = await importFile(file, slot === 'csv' ? 'csv' : kindOf(file.name) === 'text' ? 'text' : 'markdown');
			outcome[slot] = o;
			if (o.ok) void workspace.refresh(); // the new page appears in the sidebar
		} finally {
			busy[slot] = false;
			input.value = ''; // picking the same file again must trigger a new import
		}
	}

	// Several files at once: at most MAX_FILES, each read by the importer its extension names, one after the other.
	const MAX_FILES = 20;
	type FileResult = { name: string; outcome: Outcome };
	let fileResults = $state<FileResult[]>([]);
	let filesError = $state<string | null>(null);
	let filesProgress = $state<{ done: number; total: number } | null>(null);

	async function uploadMany(input: HTMLInputElement) {
		const picked = [...(input.files ?? [])];
		input.value = '';
		fileResults = [];
		filesError = null;
		if (picked.length === 0) return;
		if (picked.length > MAX_FILES) {
			filesError = `You picked ${picked.length} files; up to ${MAX_FILES} can be imported at once.`;
			return;
		}
		busy.files = true;
		let imported = 0;
		for (const [i, file] of picked.entries()) {
			filesProgress = { done: i, total: picked.length };
			const kind = kindOf(file.name);
			const o: Outcome = kind ? await importFile(file, kind) : { ok: false, error: 'This type of file cannot be imported. Use .md, .txt or .csv.' };
			if (o.ok) imported++;
			fileResults.push({ name: file.name, outcome: o });
		}
		filesProgress = null;
		busy.files = false;
		if (imported > 0) void workspace.refresh();
	}

	// ---------------------------------------------------------------------------------------------- export everything
	let zipBusy = $state(false);
	let zipError = $state<string | null>(null);
	let zipNote = $state<string | null>(null);

	async function downloadEverything() {
		zipError = null;
		zipNote = null;
		zipBusy = true;
		try {
			// Ask first: a download that is too big would otherwise only show up as a failed file.
			const plan = await api<{ files: number; pages: number; images: number; bytes: number }>('/api/export/zip?check=1');
			zipNote = `Downloading ${plural(plan.pages, 'page')} and ${plural(plan.images, 'image')} (about ${size(plan.bytes)}).`;
			const a = document.createElement('a');
			a.href = '/api/export/zip';
			a.download = '';
			document.body.appendChild(a);
			a.click();
			a.remove();
		} catch (e) {
			zipError = message(e, 'Could not prepare the download.');
		} finally {
			zipBusy = false;
		}
	}

	// ---------------------------------------------------------------------------------------------- AI & RAG
	let aiProvider = $state(untrack(() => data.ai.provider));
	let aiModel = $state(untrack(() => data.ai.model));
	let aiBaseUrl = $state(untrack(() => data.ai.baseUrl));
	let aiApiKey = $state('');
	let aiHasApiKey = $state(untrack(() => data.ai.hasApiKey));
	let aiClearApiKey = $state(false);
	let aiSystemPrompt = $state(untrack(() => data.ai.systemPrompt));
	let aiTemperature = $state(untrack(() => data.ai.temperature));
	let aiRagEnabled = $state(untrack(() => data.ai.ragEnabled));
	let aiRagTopK = $state(untrack(() => data.ai.ragTopK));
	let aiSaving = $state(false);
	let aiSavedNote = $state<string | null>(null);
	let aiError = $state<string | null>(null);

	async function saveAi() {
		aiSaving = true;
		aiSavedNote = null;
		aiError = null;
		try {
			const res = await api<{
				provider: string;
				model: string;
				baseUrl: string;
				hasApiKey: boolean;
				systemPrompt: string;
				temperature: number;
				ragEnabled: boolean;
				ragTopK: number;
			}>('/api/ai/settings', {
				method: 'PUT',
				json: {
					provider: aiProvider,
					model: aiModel,
					baseUrl: aiBaseUrl,
					apiKey: aiApiKey.trim() || undefined,
					clearApiKey: aiClearApiKey,
					systemPrompt: aiSystemPrompt,
					temperature: Number(aiTemperature) || 0.3,
					ragEnabled: aiRagEnabled,
					ragTopK: Math.min(Math.max(Math.round(Number(aiRagTopK) || 4), 1), 10)
				}
			});
			aiProvider = res.provider as typeof aiProvider;
			aiModel = res.model;
			aiBaseUrl = res.baseUrl;
			aiHasApiKey = res.hasApiKey;
			aiApiKey = '';
			aiClearApiKey = false;
			aiSystemPrompt = res.systemPrompt;
			aiTemperature = res.temperature;
			aiRagEnabled = res.ragEnabled;
			aiRagTopK = res.ragTopK;
			aiSavedNote = 'AI & RAG settings saved.';
		} catch (e) {
			aiError = message(e, 'Could not save AI settings.');
		} finally {
			aiSaving = false;
		}
	}

	// ---------------------------------------------------------------------------------------------- theme
	type ThemeMode = 'system' | 'light' | 'dark';
	type Accent = 'blue' | 'emerald' | 'violet' | 'amber' | 'rose';
	let themeMode = $state<ThemeMode>('system');
	let themeAccent = $state<Accent>('blue');

	function applyTheme(mode: ThemeMode, accent: Accent) {
		themeMode = mode;
		themeAccent = accent;
		try {
			if (mode === 'system') {
				delete document.documentElement.dataset.themeMode;
				localStorage.removeItem('flow.theme.mode');
				document.cookie = 'flow_theme_mode=; Path=/; Max-Age=0; SameSite=Lax';
			} else {
				document.documentElement.dataset.themeMode = mode;
				localStorage.setItem('flow.theme.mode', mode);
				document.cookie = `flow_theme_mode=${mode}; Path=/; Max-Age=31536000; SameSite=Lax`;
			}
			const meta = document.querySelector('meta[name="theme-color"]');
			if (meta) {
				const isDark =
					mode === 'dark' || (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
				meta.setAttribute('content', isDark ? '#0e0f11' : '#faf9f5');
			}
			document.documentElement.dataset.accent = accent;
			localStorage.setItem('flow.theme.accent', accent);
			document.cookie = `flow_theme_accent=${accent}; Path=/; Max-Age=31536000; SameSite=Lax`;
		} catch {
			/* ignore storage errors */
		}
	}

	// ---------------------------------------------------------------------------------------------- reminders
	type Reminder = { id: string; page_id: string | null; title: string; due_at: number; done_at: number | null; created_at: number };
	let reminders = $state<Reminder[]>([]);
	let reminderTitle = $state('');
	let reminderDue = $state('');
	let reminderError = $state<string | null>(null);
	let reminderBusy = $state(false);
	let notifPermission = $state<string>('default');

	async function loadReminders() {
		try {
			const res = await api<{ reminders: Reminder[] }>('/api/reminders');
			reminders = res.reminders;
		} catch {
			/* leave empty on error */
		}
	}

	async function addReminder() {
		const title = reminderTitle.trim();
		const dueMs = reminderDue ? new Date(reminderDue).getTime() : NaN;
		if (!title || !Number.isFinite(dueMs)) {
			reminderError = 'Enter a title and a valid date/time.';
			return;
		}
		reminderBusy = true;
		reminderError = null;
		try {
			const created = await api<Reminder>('/api/reminders', {
				method: 'POST',
				json: { title, due_at: dueMs }
			});
			reminders = [created, ...reminders];
			reminderTitle = '';
			reminderDue = '';
		} catch (e) {
			reminderError = message(e, 'Could not create reminder.');
		} finally {
			reminderBusy = false;
		}
	}

	async function toggleReminder(r: Reminder) {
		try {
			const updated = await api<Reminder>(`/api/reminders/${r.id}`, {
				method: 'PATCH',
				json: { done: r.done_at === null }
			});
			reminders = reminders.map((x) => (x.id === r.id ? updated : x));
		} catch (e) {
			reminderError = message(e, 'Could not update reminder.');
		}
	}

	async function removeReminder(id: string) {
		try {
			await api(`/api/reminders/${id}`, { method: 'DELETE' });
			reminders = reminders.filter((x) => x.id !== id);
		} catch (e) {
			reminderError = message(e, 'Could not delete reminder.');
		}
	}

	async function requestNotifications() {
		if (typeof Notification === 'undefined') return;
		notifPermission = await Notification.requestPermission();
	}

	// ---------------------------------------------------------------------------------------------- storage
	let sweep = $state<Sweep | null>(null);
	let sweepError = $state<string | null>(null);
	let working = $state(false);
	let confirming = $state(false);
	let cleanupNote = $state<string | null>(null);

	const files = $derived(sweep?.files ?? data.storage);

	async function check() {
		sweepError = null;
		try {
			sweep = await api<Sweep>('/api/maintenance/sweep', { method: 'POST', json: { dry_run: true } });
		} catch (e) {
			sweepError = message(e, 'Could not check for unused images.');
		}
	}
	onMount(() => {
		void check();
		void loadReminders();
		if (typeof Notification !== 'undefined') notifPermission = Notification.permission;
		try {
			const m = localStorage.getItem('flow.theme.mode');
			if (m === 'light' || m === 'dark') themeMode = m;
			const a = localStorage.getItem('flow.theme.accent');
			if (a && ['blue', 'emerald', 'violet', 'amber', 'rose'].includes(a)) themeAccent = a as Accent;
		} catch {
			/* ignore */
		}
	});

	async function startCleanup() {
		cleanupNote = null;
		working = true;
		await check(); // fresh numbers: what the dialog says is what gets deleted
		working = false;
		if (sweepError || !sweep) return;
		if (sweep.unused.count === 0) cleanupNote = 'Nothing to clean up: every image is used, or was uploaded in the last 24 hours.';
		else confirming = true;
	}

	async function cleanup() {
		confirming = false;
		working = true;
		cleanupNote = null;
		try {
			const r = await api<Sweep>('/api/maintenance/sweep', { method: 'POST', json: { dry_run: false } });
			cleanupNote = `Deleted ${plural(r.deleted.count, 'image')} and freed ${size(r.deleted.bytes)}.${r.remaining > 0 ? ` ${plural(r.remaining, 'more unused image')} remain: run the clean-up again.` : ''}`;
		} catch (e) {
			sweepError = message(e, 'The clean-up failed.');
		}
		await check();
		working = false;
	}
</script>

<svelte:head><title>Settings</title></svelte:head>

<div class="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10" data-testid="settings-page">
	<header class="flex items-start gap-3">
		<span class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
			<SettingsIcon size={20} aria-hidden="true" />
		</span>
		<div>
			<h1 class="text-2xl font-semibold tracking-tight text-text">Settings</h1>
			<p class="mt-0.5 text-sm text-muted">Your data is yours: take it out, bring data in, and keep storage tidy.</p>
		</div>
	</header>

	<!-- Export -->
	<section class="mt-8 rounded-2xl border border-border bg-surface p-6 shadow-xs" aria-labelledby="export-title" data-testid="export-section">
		<div class="flex items-center gap-2.5">
			<span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface-alt text-muted">
				<Download size={16} aria-hidden="true" />
			</span>
			<h2 id="export-title" class="text-lg font-semibold tracking-tight text-text">Export</h2>
		</div>
		<p class="mt-3 text-sm leading-relaxed text-muted">
			The full backup is one JSON file with all your pages (including the ones in the trash), the rows of your databases and a list of your images.
			<strong class="font-medium text-text">The images themselves are not inside the file</strong>: it lists their keys, and each one can be fetched from <code class="rounded-md border border-border bg-surface-alt px-1.5 py-0.5 font-mono text-xs text-text">/api/files/&lt;key&gt;</code> while you are signed in. Page settings are included; version history is not.
		</p>
		<p class="mt-2 text-sm leading-relaxed text-muted">
			<strong class="font-medium text-text">Download everything</strong> is a ZIP you can open anywhere: one Markdown file per document, one CSV file per database, and the images your documents use in a <code class="rounded-md border border-border bg-surface-alt px-1.5 py-0.5 font-mono text-xs text-text">files</code> folder. Pages in the trash are left out. Up to 1,000 files and 50 MB.
		</p>
		<p class="mt-2 text-sm leading-relaxed text-muted">A single document can be exported as Markdown, HTML or plain text, and a single database as CSV, from that page's menu.</p>
		<div class="mt-5 flex flex-wrap gap-2.5">
			<a
				href="/api/export/backup"
				download
				data-sveltekit-reload
				class="inline-flex items-center gap-2 rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-white shadow-xs transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
				data-testid="download-backup"
			>
				<Database size={15} aria-hidden="true" />
				Download full backup (.json)
			</a>
			<button
				type="button"
				disabled={zipBusy}
				class="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface px-3.5 py-2 text-sm font-medium text-text shadow-xs transition-colors duration-150 hover:bg-surface-alt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50"
				onclick={() => void downloadEverything()}
				data-testid="download-everything"
			>
				<Archive size={15} class="text-muted" aria-hidden="true" />
				{zipBusy ? 'Preparing…' : 'Download everything (ZIP)'}
			</button>
		</div>
		{#if zipError}<p role="alert" class="mt-3 text-sm text-red-700 dark:text-red-400" data-testid="download-everything-error">{zipError}</p>{/if}
		{#if zipNote}<p role="status" class="mt-3 text-sm text-text" data-testid="download-everything-note">{zipNote}</p>{/if}
	</section>

	<!-- Import -->
	<section class="mt-6 rounded-2xl border border-border bg-surface p-6 shadow-xs" aria-labelledby="import-title" data-testid="import-section">
		<div class="flex items-center gap-2.5">
			<span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface-alt text-muted">
				<FolderUp size={16} aria-hidden="true" />
			</span>
			<h2 id="import-title" class="text-lg font-semibold tracking-tight text-text">Import</h2>
		</div>
		<p class="mt-2.5 text-sm text-muted">Each file becomes a new page at the top level. Files can be up to 2 MB.</p>

		<div class="mt-5 grid gap-5 sm:grid-cols-2">
			<div class="rounded-xl border border-border bg-bg/40 p-4">
				<label for="import-md" class="flex items-center gap-2 text-sm font-medium text-text">
					<FileText size={15} class="text-muted" aria-hidden="true" />
					Document (.md or .txt)
				</label>
				<p class="mt-1.5 text-xs leading-relaxed text-muted">
					In Markdown, the first top-level heading becomes the title; links are limited to http(s) and mail, and images from other places are skipped. A .txt file keeps its text as it is: one paragraph per block of lines.
				</p>
				<input
					id="import-md"
					type="file"
					accept=".md,.markdown,.txt,text/markdown,text/plain"
					disabled={busy.markdown}
					class="mt-3 block w-full text-sm text-muted file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-border file:bg-surface file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-text file:transition-colors hover:file:bg-surface-alt"
					onchange={(e) => void upload('markdown', e.currentTarget)}
					data-testid="import-markdown"
				/>
				{#if busy.markdown}<p class="mt-2 text-sm text-muted" role="status">Importing…</p>{/if}
				{@render result(outcome.markdown, 'markdown')}
			</div>
			<div class="rounded-xl border border-border bg-bg/40 p-4">
				<label for="import-csv" class="flex items-center gap-2 text-sm font-medium text-text">
					<FileSpreadsheet size={15} class="text-muted" aria-hidden="true" />
					CSV table (.csv)
				</label>
				<p class="mt-1.5 text-xs leading-relaxed text-muted">The first row names the columns and the first column is the title. Numbers, true/false and YYYY-MM-DD dates are detected; the rest is text. Up to 5,000 rows and 30 columns.</p>
				<input
					id="import-csv"
					type="file"
					accept=".csv,text/csv"
					disabled={busy.csv}
					class="mt-3 block w-full text-sm text-muted file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-border file:bg-surface file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-text file:transition-colors hover:file:bg-surface-alt"
					onchange={(e) => void upload('csv', e.currentTarget)}
					data-testid="import-csv"
				/>
				{#if busy.csv}<p class="mt-2 text-sm text-muted" role="status">Importing…</p>{/if}
				{@render result(outcome.csv, 'csv')}
			</div>
		</div>

		<div class="mt-5 border-t border-border pt-5">
			<label for="import-files" class="text-sm font-medium text-text">Several files at once</label>
			<p class="mt-1 text-xs leading-relaxed text-muted">Pick up to {MAX_FILES} files, .md, .txt and .csv mixed, up to 2 MB each. Each one becomes its own page, and the list below says how every file went.</p>
			<input
				id="import-files"
				type="file"
				multiple
				accept=".md,.markdown,.txt,.csv,text/markdown,text/plain,text/csv"
				disabled={busy.files}
				class="mt-3 block w-full text-sm text-muted file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-border file:bg-surface-alt file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-text file:transition-colors hover:file:bg-border/60"
				onchange={(e) => void uploadMany(e.currentTarget)}
				data-testid="import-files"
			/>
			{#if filesProgress}<p class="mt-2 text-sm text-muted" role="status" data-testid="import-files-progress">Importing file {filesProgress.done + 1} of {filesProgress.total}…</p>{/if}
			{#if filesError}<p class="mt-2 text-sm text-red-700 dark:text-red-400" role="alert" data-testid="import-files-error">{filesError}</p>{/if}
			{#if fileResults.length}
				<ul class="mt-3 divide-y divide-border rounded-xl border border-border bg-bg/40 text-sm" data-testid="import-files-results">
					{#each fileResults as f (f.name + fileResults.indexOf(f))}
						<li class="flex flex-wrap items-baseline gap-x-2 gap-y-1 px-3.5 py-2.5" data-testid="import-file-result" data-status={f.outcome.ok ? 'ok' : 'error'}>
							<span class="font-medium text-text [overflow-wrap:anywhere]">{f.name}</span>
							{#if f.outcome.ok}
								<span class="text-emerald-700 dark:text-emerald-400">Imported “{f.outcome.title}” ({f.outcome.summary}).</span>
								<a href={f.outcome.url} class="font-medium text-accent underline underline-offset-2" data-testid="import-file-link">Open it</a>
								{#each f.outcome.warnings as w, wi (`${wi}:${w}`)}<span class="basis-full text-muted" data-testid="import-file-warning">{w}</span>{/each}
							{:else}
								<span class="text-red-700 dark:text-red-400" role="alert" data-testid="import-file-error">{f.outcome.error}</span>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	</section>

	<!-- Storage -->
	<section class="mt-6 rounded-2xl border border-border bg-surface p-6 shadow-xs" aria-labelledby="storage-title" data-testid="storage-section">
		<div class="flex items-center gap-2.5">
			<span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface-alt text-muted">
				<HardDrive size={16} aria-hidden="true" />
			</span>
			<h2 id="storage-title" class="text-lg font-semibold tracking-tight text-text">Storage</h2>
		</div>
		<dl class="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-xl border border-border bg-bg/40 p-4 text-sm">
			<dt class="text-muted">Images</dt>
			<dd class="font-medium text-text" data-testid="storage-images">{plural(files.count, 'image')} · {size(files.bytes)}</dd>
			<dt class="text-muted">Unused</dt>
			<dd class="font-medium text-text" data-testid="storage-unused">
				{#if sweep}{plural(sweep.unused.count, 'image')} · {size(sweep.unused.bytes)}{:else if sweepError}unknown{:else}checking…{/if}
			</dd>
			{#if sweep && sweep.recent_unused.count > 0}
				<dt class="text-muted">Kept for now</dt>
				<dd class="text-text" data-testid="storage-recent">{plural(sweep.recent_unused.count, 'new image')} not in a page yet (uploaded in the last 24 hours)</dd>
			{/if}
		</dl>
		<p class="mt-3 text-sm leading-relaxed text-muted">
			An image is unused when no page, database row, cover or saved version uses it, for example after the page it was in was deleted forever. Clean-up never touches images uploaded in the last 24 hours.
		</p>
		<button
			type="button"
			disabled={working}
			class="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-white shadow-xs transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-50"
			onclick={() => void startCleanup()}
			data-testid="cleanup-images"
		>
			<Trash2 size={15} aria-hidden="true" />
			{working ? 'Working…' : 'Clean up unused images'}
		</button>
		{#if sweepError}<p role="alert" class="mt-3 text-sm text-red-700 dark:text-red-400" data-testid="storage-error">{sweepError}</p>{/if}
		{#if cleanupNote}<p role="status" class="mt-3 text-sm text-text" data-testid="cleanup-result">{cleanupNote}</p>{/if}
	</section>

	<!-- AI & RAG -->
	<section class="mt-6 rounded-2xl border border-border bg-surface p-6 shadow-xs" aria-labelledby="ai-title" data-testid="ai-section">
		<div class="flex items-center gap-2.5">
			<span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">
				<Sparkles size={16} aria-hidden="true" />
			</span>
			<h2 id="ai-title" class="text-lg font-semibold tracking-tight text-text">AI &amp; RAG</h2>
		</div>
		<p class="mt-2 text-sm text-muted">
			Configure your LLM provider, API key, system prompt, and built-in workspace RAG right here — used inside the editor’s <strong class="font-medium text-text">Ask AI</strong> debugging &amp; writing assistant.
		</p>
		<form
			class="mt-4 space-y-4"
			onsubmit={(e) => {
				e.preventDefault();
				void saveAi();
			}}
		>
			<div class="grid gap-4 sm:grid-cols-2">
				<div>
					<label for="ai-provider" class="block text-sm font-medium text-text">Provider</label>
					<select
						id="ai-provider"
						class="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text outline-none transition-colors hover:border-accent focus:border-accent focus:ring-2 focus:ring-accent/20"
						bind:value={aiProvider}
						data-testid="ai-provider"
					>
						<option value="off">Off</option>
						<option value="openrouter">OpenRouter</option>
						<option value="openai_compatible">OpenAI-compatible (Ollama, Groq, LM Studio…)</option>
						<option value="workers_ai">Cloudflare Workers AI</option>
						{#if data.aiCaps.devMockAvailable}
							<option value="mock">Mock (local test)</option>
						{/if}
					</select>
				</div>

				{#if aiProvider !== 'off'}
					<div>
						<label for="ai-model" class="block text-sm font-medium text-text">Model</label>
						<input
							id="ai-model"
							type="text"
							class="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text placeholder:text-muted outline-none transition-colors hover:border-accent focus:border-accent focus:ring-2 focus:ring-accent/20"
							placeholder={aiProvider === 'openrouter' ? 'openai/gpt-4o-mini' : aiProvider === 'openai_compatible' ? 'llama3.1 / gpt-4o-mini' : aiProvider === 'workers_ai' ? '@cf/meta/llama-3.1-8b-instruct' : 'mock-model'}
							maxlength="120"
							bind:value={aiModel}
							data-testid="ai-model"
						/>
					</div>
				{/if}
			</div>

			{#if aiProvider === 'openai_compatible'}
				<div>
					<label for="ai-base-url" class="block text-sm font-medium text-text">Base URL</label>
					<input
						id="ai-base-url"
						type="url"
						class="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-text placeholder:text-muted outline-none transition-colors hover:border-accent focus:border-accent focus:ring-2 focus:ring-accent/20"
						placeholder="http://localhost:11434/v1"
						maxlength="300"
						bind:value={aiBaseUrl}
						data-testid="ai-base-url"
					/>
					<p class="mt-1 text-xs text-muted">Works with Ollama, LM Studio, Groq, Together, OpenAI, or any <code class="font-mono">/v1/chat/completions</code> server.</p>
				</div>
			{/if}

			{#if aiProvider === 'openrouter' || aiProvider === 'openai_compatible'}
				<div>
					<div class="flex items-center justify-between gap-2">
						<label for="ai-api-key" class="block text-sm font-medium text-text">API key</label>
						{#if aiHasApiKey && !aiClearApiKey}
							<span class="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
								Saved in Flow DB
								<button
									type="button"
									class="cursor-pointer font-medium text-muted underline hover:text-red-600"
									onclick={() => (aiClearApiKey = true)}
								>Remove</button>
							</span>
						{:else if aiClearApiKey}
							<span class="text-xs text-amber-700 dark:text-amber-400">Will be removed on save</span>
						{/if}
					</div>
					<input
						id="ai-api-key"
						type="password"
						autocomplete="off"
						class="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-text placeholder:text-muted outline-none transition-colors hover:border-accent focus:border-accent focus:ring-2 focus:ring-accent/20"
						placeholder={aiHasApiKey ? 'Leave blank to keep saved key' : 'sk-... (optional if set via server env)'}
						maxlength="300"
						bind:value={aiApiKey}
						data-testid="ai-api-key"
					/>
					{#if aiProvider === 'openrouter'}
						<p class="mt-1 text-xs text-muted">
							Server fallback (<code class="font-mono">OPENROUTER_API_KEY</code>): {data.aiCaps.openrouterConfigured ? 'configured' : 'not set'}. Saved UI keys are never returned in plaintext.
						</p>
					{/if}
				</div>
			{/if}

			{#if aiProvider === 'workers_ai'}
				<p class="text-xs text-muted">
					Workers AI binding: {data.aiCaps.workersAiConfigured ? 'configured' : 'not bound (configure AI binding in cloudflare.config.ts)'}.
				</p>
			{/if}

			{#if aiProvider !== 'off'}
				<div class="grid gap-4 sm:grid-cols-[1fr_9rem]">
					<div>
						<label for="ai-system-prompt" class="block text-sm font-medium text-text">Custom instructions (optional)</label>
						<textarea
							id="ai-system-prompt"
							rows="2"
							maxlength="2000"
							class="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs text-text placeholder:text-muted outline-none transition-colors hover:border-accent focus:border-accent focus:ring-2 focus:ring-accent/20"
							placeholder="e.g. Prefer concise debugging steps, Svelte 5 runes, and exact code diffs."
							bind:value={aiSystemPrompt}
							data-testid="ai-system-prompt"
						></textarea>
					</div>
					<div>
						<label for="ai-temperature" class="block text-sm font-medium text-text">Temperature</label>
						<input
							id="ai-temperature"
							type="number"
							min="0"
							max="2"
							step="0.1"
							class="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text tabular-nums outline-none transition-colors hover:border-accent focus:border-accent focus:ring-2 focus:ring-accent/20"
							bind:value={aiTemperature}
							data-testid="ai-temperature"
						/>
						<p class="mt-1 text-[11px] text-muted">0.2 = precise, 0.8 = creative</p>
					</div>
				</div>

				<div class="space-y-3 rounded-xl border border-border bg-surface-alt/40 p-4">
					<div class="flex items-center justify-between gap-3">
						<div>
							<label for="ai-rag-enabled" class="cursor-pointer text-sm font-semibold text-text">Workspace RAG (Knowledge Base)</label>
							<p class="text-xs text-muted">Automatically retrieves relevant pages and project rows from your workspace when asking AI inside the editor.</p>
						</div>
						<Switch id="ai-rag-enabled" bind:checked={aiRagEnabled} ariaLabel="Enable workspace RAG" />
					</div>
					{#if aiRagEnabled}
						<div class="flex items-center gap-3 pt-1">
							<label for="ai-rag-topk" class="text-xs font-medium text-muted">Max docs retrieved per query</label>
							<input
								id="ai-rag-topk"
								type="number"
								min="1"
								max="10"
								class="w-20 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs text-text tabular-nums"
								bind:value={aiRagTopK}
								data-testid="ai-rag-topk"
							/>
						</div>
					{/if}
				</div>

				<p
					class="rounded-xl border border-amber-300/80 bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-100"
					data-testid="ai-privacy-notice"
				>
					Privacy note: when you use Ask AI, your prompt, up to {12_000 .toLocaleString('en-US')} characters of the current page{aiRagEnabled ? ', and matching workspace RAG snippets' : ''} are sent to
					{aiProvider === 'openrouter' ? 'OpenRouter' : aiProvider === 'openai_compatible' ? (aiBaseUrl || 'your custom OpenAI-compatible endpoint') : aiProvider === 'workers_ai' ? 'Cloudflare Workers AI' : 'the local mock provider'}.
				</p>
			{/if}

			<div class="flex flex-wrap items-center gap-3">
				<button
					type="submit"
					disabled={aiSaving}
					class="cursor-pointer rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-white shadow-xs transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-50"
					data-testid="ai-save"
				>
					{aiSaving ? 'Saving…' : 'Save AI & RAG settings'}
				</button>
				{#if aiSavedNote}<span role="status" class="text-sm text-emerald-700 dark:text-emerald-400" data-testid="ai-saved">{aiSavedNote}</span>{/if}
				{#if aiError}<span role="alert" class="text-sm text-red-700 dark:text-red-400" data-testid="ai-error">{aiError}</span>{/if}
			</div>
		</form>
	</section>

	<!-- Appearance / Themes -->
	<section class="mt-6 rounded-2xl border border-border bg-surface p-6 shadow-xs" aria-labelledby="theme-title" data-testid="theme-section">
		<div class="flex items-center gap-2.5">
			<span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface-alt text-muted">
				<Palette size={16} aria-hidden="true" />
			</span>
			<h2 id="theme-title" class="text-lg font-semibold tracking-tight text-text">Appearance</h2>
		</div>
		<p class="mt-2 text-sm text-muted">Choose a color mode and accent for this browser.</p>
		<div class="mt-5 flex flex-wrap gap-8">
			<div>
				<p class="text-sm font-medium text-text">Mode</p>
				<div class="mt-2 flex gap-2">
					{#each ['system', 'light', 'dark'] as mode (mode)}
						<button
							type="button"
							class="cursor-pointer rounded-lg border px-3.5 py-1.5 text-sm font-medium capitalize transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent {themeMode === mode
								? 'border-accent bg-accent text-white shadow-xs'
								: 'border-border bg-surface text-text hover:bg-surface-alt'}"
							aria-pressed={themeMode === mode}
							onclick={() => applyTheme(mode as ThemeMode, themeAccent)}
							data-testid="theme-mode-{mode}"
						>{mode}</button>
					{/each}
				</div>
			</div>
			<div>
				<p class="text-sm font-medium text-text">Accent</p>
				<div class="mt-2.5 flex items-center gap-2.5">
					{#each [
						['blue', '#2563eb'],
						['emerald', '#059669'],
						['violet', '#7c3aed'],
						['amber', '#d97706'],
						['rose', '#e11d48']
					] as [name, hex] (name)}
						<button
							type="button"
							class="h-7 w-7 cursor-pointer rounded-full transition-transform duration-150 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface {themeAccent === name ? 'ring-2 ring-accent ring-offset-2 ring-offset-surface' : ''}"
							style:background-color={hex}
							title={name}
							aria-label="Accent {name}"
							aria-pressed={themeAccent === name}
							onclick={() => applyTheme(themeMode, name as Accent)}
							data-testid="theme-accent-{name}"
						></button>
					{/each}
				</div>
			</div>
		</div>
	</section>

	<!-- Reminders -->
	<section class="mt-6 rounded-2xl border border-border bg-surface p-6 shadow-xs" aria-labelledby="reminders-title" data-testid="reminders-section">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<div class="flex items-center gap-2.5">
				<span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface-alt text-muted">
					<Bell size={16} aria-hidden="true" />
				</span>
				<h2 id="reminders-title" class="text-lg font-semibold tracking-tight text-text">Reminders</h2>
			</div>
			{#if notifPermission === 'default'}
				<button
					type="button"
					class="cursor-pointer rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text shadow-xs transition-colors duration-150 hover:bg-surface-alt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
					onclick={() => void requestNotifications()}
					data-testid="enable-notifications"
				>Enable browser notifications</button>
			{/if}
		</div>
		<form
			class="mt-4 flex flex-wrap gap-2"
			onsubmit={(e) => {
				e.preventDefault();
				void addReminder();
			}}
		>
			<input
				type="text"
				placeholder="Reminder title…"
				class="min-w-[12rem] flex-1 rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text placeholder:text-muted outline-none transition-colors hover:border-accent focus:border-accent focus:ring-2 focus:ring-accent/20"
				bind:value={reminderTitle}
				maxlength="200"
				data-testid="reminder-title"
			/>
			<input
				type="datetime-local"
				class="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text outline-none transition-colors hover:border-accent focus:border-accent focus:ring-2 focus:ring-accent/20"
				bind:value={reminderDue}
				data-testid="reminder-due"
			/>
			<button
				type="submit"
				disabled={reminderBusy}
				class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-white shadow-xs transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-50"
				data-testid="reminder-add"
			>
				<Plus size={15} aria-hidden="true" />
				Add
			</button>
		</form>
		{#if reminderError}<p role="alert" class="mt-2 text-xs text-red-700 dark:text-red-400">{reminderError}</p>{/if}
		{#if reminders.length}
			<ul class="mt-4 divide-y divide-border rounded-xl border border-border bg-bg/40 px-3" data-testid="reminder-list">
				{#each reminders as r (r.id)}
					<li class="flex items-center gap-3 py-2.5 text-sm">
						<Checkbox
							checked={r.done_at !== null}
							onCheckedChange={() => void toggleReminder(r)}
							aria-label="Mark reminder done"
						/>
						<span class="min-w-0 flex-1 truncate text-text {r.done_at ? 'line-through opacity-55' : ''}">{r.title}</span>
						<span class="shrink-0 font-mono text-xs text-muted">{new Date(r.due_at).toLocaleString()}</span>
						<button
							type="button"
							class="cursor-pointer rounded-md px-2 py-1 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-red-400 dark:hover:bg-red-950/60"
							onclick={() => void removeReminder(r.id)}
						>Delete</button>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="mt-4 text-xs text-muted">No reminders yet.</p>
		{/if}
	</section>
</div>

{#snippet result(o: Outcome | null, kind: 'markdown' | 'csv')}
	{#if o?.ok}
		<div class="mt-2.5 text-sm" role="status" data-testid="import-{kind}-result">
			<p class="text-emerald-700 dark:text-emerald-400">
				Imported “{o.title}” ({o.summary}).
				<a href={o.url} class="font-medium text-accent underline underline-offset-2" data-testid="import-{kind}-link">Open it</a>
			</p>
			{#each o.warnings as w, wi (`${wi}:${w}`)}<p class="mt-1 text-muted" data-testid="import-{kind}-warning">{w}</p>{/each}
		</div>
	{:else if o}
		<p class="mt-2.5 text-sm text-red-700 dark:text-red-400" role="alert" data-testid="import-{kind}-error">{o.error}</p>
	{/if}
{/snippet}

<ConfirmBox
	open={confirming}
	testid="cleanup-dialog"
	title="Delete unused images?"
	message={sweep
		? `${plural(sweep.unused.count, 'unused image')} (${size(sweep.unused.bytes)}) will be deleted permanently. Images in use are not touched. This cannot be undone.`
		: ''}
	confirmLabel="Delete {sweep ? plural(sweep.unused.count, 'image') : 'images'}"
	oncancel={() => (confirming = false)}
	onconfirm={() => void cleanup()}
/>
