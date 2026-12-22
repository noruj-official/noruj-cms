<script lang="ts">
	import {
		Archive,
		Bell,
		Check,
		Database,
		Download,
		ExternalLink,
		FileSpreadsheet,
		FileText,
		FolderUp,
		Globe,
		HardDrive,
		Monitor,
		Moon,
		Palette,
		Plus,
		Settings as SettingsIcon,
		Sparkles,
		Sun,
		Trash2
	} from '@lucide/svelte';
	import { Tabs } from 'bits-ui';
	import { api } from '#lib/api.js';
	import Checkbox from '#lib/components/ui/Checkbox.svelte';
	import Switch from '#lib/components/ui/Switch.svelte';
	import {
		ACCENT_OPTIONS,
		getAccentOption,
		isThemeAccent,
		THEME_MODES,
		type SiteTheme,
		type ThemeAccent,
		type ThemeMode
	} from '#lib/theme.js';
	import { workspace } from '#lib/workspace.svelte.js';
	import { onMount, untrack } from 'svelte';
	import ConfirmBox from '../trash/ConfirmBox.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	type Tally = { count: number; bytes: number };
	type Sweep = {
		dry_run: boolean;
		files: Tally;
		in_use: Tally;
		unused: Tally;
		recent_unused: Tally;
		deleted: Tally;
		remaining: number;
	};

	type SectionId = 'theme' | 'ai' | 'reminders' | 'data' | 'storage';
	let activeSection = $state<SectionId>('theme');
	let slideHeights = $state<Partial<Record<SectionId, number>>>({});

	const SECTIONS: { id: SectionId; label: string; icon: typeof Palette }[] = [
		{ id: 'theme', label: 'Theme & Brand', icon: Palette },
		{ id: 'ai', label: 'AI & RAG', icon: Sparkles },
		{ id: 'reminders', label: 'Reminders', icon: Bell },
		{ id: 'data', label: 'Export & Import', icon: Download },
		{ id: 'storage', label: 'Storage', icon: HardDrive }
	];

	const activeIndex = $derived(Math.max(0, SECTIONS.findIndex((s) => s.id === activeSection)));
	const activeHeight = $derived(slideHeights[activeSection]);

	const MAX_IMPORT_BYTES = 2_000_000;
	const size = (n: number) =>
		n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`;
	const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
	const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

	// ---------------------------------------------------------------------------------------------- Flow local theme
	let themeMode = $state<ThemeMode>('system');
	let themeAccent = $state<ThemeAccent>('terracotta');

	function applyFlowTheme(mode: ThemeMode, accent: ThemeAccent) {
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
				meta.setAttribute('content', isDark ? '#111112' : '#faf9f5');
			}
			document.documentElement.dataset.accent = accent;
			localStorage.setItem('flow.theme.accent', accent);
			document.cookie = `flow_theme_accent=${accent}; Path=/; Max-Age=31536000; SameSite=Lax`;
		} catch {
			/* ignore storage errors */
		}
	}

	// ---------------------------------------------------------------------------------------------- noruj.com published theme
	let siteAccent = $state<ThemeAccent>(untrack(() => data.siteTheme.accent));
	let siteDefaultMode = $state<ThemeMode>(untrack(() => data.siteTheme.defaultMode));
	let siteUpdatedAt = $state<number | null>(untrack(() => data.siteTheme.updatedAt));
	let sitePreviewDark = $state(false);
	let siteSaving = $state(false);
	let siteSavedNote = $state<string | null>(null);
	let siteError = $state<string | null>(null);

	const selectedSiteAccent = $derived(getAccentOption(siteAccent));
	const siteDirty = $derived(siteAccent !== data.siteTheme.accent || siteDefaultMode !== data.siteTheme.defaultMode);

	async function saveSiteThemeSettings() {
		siteSaving = true;
		siteSavedNote = null;
		siteError = null;
		try {
			const res = await api<{ theme: SiteTheme }>('/api/site/theme', {
				method: 'PUT',
				json: { accent: siteAccent, defaultMode: siteDefaultMode }
			});
			siteAccent = res.theme.accent;
			siteDefaultMode = res.theme.defaultMode;
			siteUpdatedAt = res.theme.updatedAt;
			siteSavedNote = `Published “${getAccentOption(res.theme.accent).label}” (${res.theme.defaultMode}) to noruj.com.`;
		} catch (e) {
			siteError = message(e, 'Could not save noruj.com theme.');
		} finally {
			siteSaving = false;
		}
	}

	// ---------------------------------------------------------------------------------------------- import
	type Kind = 'markdown' | 'text' | 'csv';
	type Outcome =
		| { ok: true; title: string; url: string; summary: string; warnings: string[] }
		| { ok: false; error: string };
	let outcome = $state<Record<'markdown' | 'csv', Outcome | null>>({ markdown: null, csv: null });
	let busy = $state<Record<'markdown' | 'csv' | 'files', boolean>>({ markdown: false, csv: false, files: false });

	const kindOf = (name: string): Kind | null =>
		/\.(md|markdown)$/i.test(name) ? 'markdown' : /\.txt$/i.test(name) ? 'text' : /\.csv$/i.test(name) ? 'csv' : null;

	async function importFile(file: File, kind: Kind): Promise<Outcome> {
		if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: `That file is ${size(file.size)}; the limit is 2 MB.` };
		try {
			const form = new FormData();
			form.set('file', file);
			const r = await api<{ title: string; url: string; warnings: string[]; rows?: number; columns?: number }>(
				`/api/import/${kind}`,
				{ method: 'POST', body: form }
			);
			return {
				ok: true,
				title: r.title,
				url: r.url,
				warnings: r.warnings,
				summary: kind === 'csv' ? `${plural(r.rows ?? 0, 'row')}, ${plural(r.columns ?? 0, 'column')}` : 'document'
			};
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
			const o = await importFile(file, slot === 'csv' ? 'csv' : kindOf(file.name) === 'text' ? 'text' : 'markdown');
			outcome[slot] = o;
			if (o.ok) void workspace.refresh();
		} finally {
			busy[slot] = false;
			input.value = '';
		}
	}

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
			const o: Outcome = kind
				? await importFile(file, kind)
				: { ok: false, error: 'This type of file cannot be imported. Use .md, .txt or .csv.' };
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

	// ---------------------------------------------------------------------------------------------- reminders
	type Reminder = {
		id: string;
		page_id: string | null;
		title: string;
		due_at: number;
		done_at: number | null;
		created_at: number;
	};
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
	const unusedRatio = $derived(files.bytes > 0 && sweep ? Math.min(100, Math.round((sweep.unused.bytes / files.bytes) * 100)) : 0);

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
			if (isThemeAccent(a)) themeAccent = a;
		} catch {
			/* ignore */
		}
		sitePreviewDark = siteDefaultMode === 'dark';

		// Support direct hash links like /settings#ai
		const hash = window.location.hash.replace('#', '').replace(/^settings-/, '') as SectionId;
		if (SECTIONS.some((s) => s.id === hash)) {
			activeSection = hash;
		}
	});

	async function startCleanup() {
		cleanupNote = null;
		working = true;
		await check();
		working = false;
		if (sweepError || !sweep) return;
		if (sweep.unused.count === 0) {
			cleanupNote = 'Nothing to clean up: every image is used, or was uploaded in the last 24 hours.';
		} else {
			confirming = true;
		}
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

	function handleTabChange(next: string) {
		if (SECTIONS.some((s) => s.id === next)) {
			activeSection = next as SectionId;
		}
	}
</script>

<svelte:head><title>Settings</title></svelte:head>

<div class="mx-auto max-w-5xl px-4 pb-12 sm:px-6" data-testid="settings-page">
	<!-- Editorial studio hero header -->
	<header class="studio-dot-grid -mx-4 border-b border-border px-4 pt-9 pb-7 sm:-mx-6 sm:px-6 sm:pt-12 sm:pb-8">
		<div class="flex flex-wrap items-end justify-between gap-4">
			<div class="flex items-start gap-4">
				<span class="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-border bg-surface text-text shadow-xs">
					<SettingsIcon size={20} aria-hidden="true" />
				</span>
				<div>
					<p class="font-mono text-[11px] font-medium tracking-[0.12em] text-accent uppercase">Workspace &amp; CMS</p>
					<h1 class="mt-1 font-serif text-4xl font-normal tracking-tight text-text sm:text-5xl">Settings</h1>
					<p class="mt-1.5 max-w-xl text-sm leading-relaxed text-muted">
						Manage Flow appearance, the live <span class="font-medium text-text">noruj.com</span> brand theme, AI &amp; RAG, reminders, and your data.
					</p>
				</div>
			</div>
			<a
				href="/site"
				class="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface/90 px-3.5 py-2 text-xs font-medium text-text shadow-xs transition-colors hover:border-border-strong hover:bg-surface-alt"
			>
				<Globe size={13} class="text-muted" aria-hidden="true" />
				Site &amp; Routes
				<ExternalLink size={11} class="text-muted" aria-hidden="true" />
			</a>
		</div>
	</header>

	<Tabs.Root value={activeSection} onValueChange={handleTabChange} class="mt-6">
		<!-- Sleek gallery tab bar with smooth sliding active indicator -->
		<div class="relative border-b border-border">
			<Tabs.List
				class="flex items-center gap-1 overflow-x-auto pb-px"
				aria-label="Settings sections"
				data-testid="settings-tabs"
			>
				{#each SECTIONS as section (section.id)}
					<Tabs.Trigger
						value={section.id}
						data-testid="settings-tab-{section.id}"
						class="group relative inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-t-lg px-3.5 py-2.5 text-[13px] font-medium whitespace-nowrap text-muted transition-colors duration-150 outline-none hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset data-[state=active]:text-text"
					>
						<section.icon
							size={14}
							class="shrink-0 transition-colors group-data-[state=active]:text-accent"
							aria-hidden="true"
						/>
						<span>{section.label}</span>
						<span
							class="pointer-events-none absolute inset-x-2 -bottom-px h-[2px] origin-center scale-x-0 rounded-full bg-text opacity-0 transition-all duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] group-data-[state=active]:scale-x-100 group-data-[state=active]:opacity-100"
							aria-hidden="true"
						></span>
					</Tabs.Trigger>
				{/each}
			</Tabs.List>
		</div>

		<!-- Horizontal gallery slider viewport -->
		<div
			class="mt-6 overflow-hidden transition-[height] duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
			style:height={activeHeight ? `${activeHeight}px` : undefined}
			data-testid="settings-gallery"
		>
			<div
				class="flex w-full items-start transition-transform duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
				style:transform="translateX(-{activeIndex * 100}%)"
				data-active-index={activeIndex}
			>
				<!-- Slide 1: Theme & Brand -->
				<Tabs.Content value="theme">
					{#snippet child({ props })}
						<div
							{...props}
							hidden={undefined}
							inert={activeSection !== 'theme'}
							class="w-full shrink-0 outline-none transition-opacity duration-350 motion-reduce:transition-none {activeSection === 'theme' ? 'opacity-100' : 'opacity-25'}"
						>
					<div bind:offsetHeight={slideHeights.theme} id="settings-theme" class="space-y-5 pb-1">
				<!-- Published noruj.com Theme Manager -->
				<section
					class="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs"
					aria-labelledby="noruj-theme-title"
					data-testid="noruj-theme-section"
				>
					<div class="flex flex-wrap items-start justify-between gap-3 border-b border-border/80 bg-surface-alt/35 px-6 py-4">
						<div class="flex items-center gap-3">
							<span class="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
								<Globe size={17} aria-hidden="true" />
							</span>
							<div>
								<h2 id="noruj-theme-title" class="text-base font-semibold tracking-tight text-text">noruj.com Published Theme</h2>
								<p class="text-xs text-muted">Controls the live accent color and default mode served via <code class="font-mono">/api/public/site</code>.</p>
							</div>
						</div>
						<span class="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 font-mono text-[11px] font-medium text-muted">
							<span class="h-2 w-2 rounded-full" style:background-color={selectedSiteAccent.bright}></span>
							{selectedSiteAccent.label}
						</span>
					</div>

					<div class="grid gap-6 p-6 md:grid-cols-[1.15fr_0.85fr]">
						<div class="space-y-5">
							<div>
								<p class="text-xs font-semibold tracking-wide text-muted uppercase">Accent color</p>
								<div class="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
									{#each ACCENT_OPTIONS as opt (opt.id)}
										<button
											type="button"
											class="group flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-xs font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent {siteAccent === opt.id
												? 'border-accent bg-accent-soft/60 text-text shadow-xs'
												: 'border-border bg-surface text-muted hover:border-border hover:bg-surface-alt hover:text-text'}"
											aria-pressed={siteAccent === opt.id}
											onclick={() => (siteAccent = opt.id)}
											data-testid="noruj-accent-{opt.id}"
										>
											<span
												class="grid h-5 w-5 shrink-0 place-items-center rounded-full shadow-xs ring-1 ring-black/10"
												style:background-color={opt.bright}
											>
												{#if siteAccent === opt.id}
													<Check size={11} class="text-white" aria-hidden="true" />
												{/if}
											</span>
											<span class="truncate">{opt.label}</span>
										</button>
									{/each}
								</div>
							</div>

							<div>
								<p class="text-xs font-semibold tracking-wide text-muted uppercase">Default visitor mode</p>
								<div class="mt-2.5 inline-flex rounded-xl border border-border bg-surface-alt/60 p-1">
									{#each THEME_MODES as mode (mode)}
										<button
											type="button"
											class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent {siteDefaultMode === mode
												? 'bg-surface text-text shadow-xs'
												: 'text-muted hover:text-text'}"
											aria-pressed={siteDefaultMode === mode}
											onclick={() => {
												siteDefaultMode = mode;
												if (mode === 'dark') sitePreviewDark = true;
												else if (mode === 'light') sitePreviewDark = false;
											}}
											data-testid="noruj-mode-{mode}"
										>
											{@render modeIcon(mode, 13)}
											{mode}
										</button>
									{/each}
								</div>
								<p class="mt-1.5 text-[11px] text-muted">Visitors who toggle the moon/sun button keep their own local preference.</p>
							</div>

							<div class="flex flex-wrap items-center gap-2.5 pt-1">
								<button
									type="button"
									disabled={siteSaving}
									class="inline-flex cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-white shadow-xs transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-50"
									style:background-color={selectedSiteAccent.light}
									onclick={() => void saveSiteThemeSettings()}
									data-testid="noruj-theme-save"
								>
									{siteSaving ? 'Publishing…' : siteDirty ? 'Publish theme to noruj.com' : 'Save theme'}
								</button>
								<button
									type="button"
									class="cursor-pointer rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium text-text transition-colors hover:bg-surface-alt"
									onclick={() => applyFlowTheme(siteDefaultMode, siteAccent)}
									data-testid="apply-noruj-to-flow"
								>
									Match Flow to this
								</button>
							</div>
							{#if siteSavedNote}<p role="status" class="text-xs font-medium text-emerald-700 dark:text-emerald-400" data-testid="noruj-theme-saved">{siteSavedNote}</p>{/if}
							{#if siteError}<p role="alert" class="text-xs font-medium text-red-700 dark:text-red-400" data-testid="noruj-theme-error">{siteError}</p>{/if}
							{#if siteUpdatedAt && !siteSavedNote}
								<p class="text-[11px] text-muted">Last published {new Date(siteUpdatedAt).toLocaleString()}</p>
							{/if}
						</div>

						<!-- Live mini-preview of noruj.com -->
						<div class="flex flex-col gap-2">
							<div class="flex items-center justify-between">
								<span class="text-xs font-semibold tracking-wide text-muted uppercase">Live preview</span>
								<button
									type="button"
									class="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-muted hover:text-text"
									onclick={() => (sitePreviewDark = !sitePreviewDark)}
								>
									{#if sitePreviewDark}
										<Sun size={11} aria-hidden="true" /> Light
									{:else}
										<Moon size={11} aria-hidden="true" /> Dark
									{/if}
								</button>
							</div>
							<div
								class="flex flex-1 flex-col justify-between rounded-xl border p-4 transition-colors duration-200"
								style:background-color={sitePreviewDark ? '#111112' : '#faf9f5'}
								style:border-color={sitePreviewDark ? '#262932' : '#e2dfd7'}
								style:color={sitePreviewDark ? '#f3f2ee' : '#161615'}
								data-testid="noruj-theme-preview"
							>
								<div class="flex items-center justify-between border-b pb-2.5" style:border-color={sitePreviewDark ? '#262932' : '#e2dfd7'}>
									<span class="text-sm font-extrabold tracking-tight">Noruj</span>
									<div class="flex items-center gap-3 text-[11px]">
										<span class="relative font-semibold">
											Lab
											<span
												class="absolute inset-x-0 -bottom-1 h-0.5 rounded-full"
												style:background-color={selectedSiteAccent.bright}
											></span>
										</span>
										<span style:color={sitePreviewDark ? '#a1a09a' : '#5c5b56'}>Videos</span>
										<span style:color={sitePreviewDark ? '#a1a09a' : '#5c5b56'}>About</span>
									</div>
								</div>

								<div class="my-4 space-y-2">
									<p
										class="font-mono text-[10px] font-medium tracking-widest uppercase"
										style:color={sitePreviewDark ? selectedSiteAccent.dark : selectedSiteAccent.light}
									>
										Independent Lab
									</p>
									<p class="font-serif text-xl leading-tight">
										Explore, experiment, <span class="italic">engineer.</span>
									</p>
									<div
										class="rounded-lg border p-2.5"
										style:background-color={sitePreviewDark ? '#15171b' : '#ffffff'}
										style:border-color={sitePreviewDark ? '#262932' : '#e2dfd7'}
									>
										<div class="flex items-center justify-between gap-2">
											<span
												class="rounded-full px-2 py-0.5 text-[10px] font-medium"
												style:background-color={sitePreviewDark ? selectedSiteAccent.softDark : selectedSiteAccent.softLight}
												style:color={sitePreviewDark ? selectedSiteAccent.dark : selectedSiteAccent.light}
											>
												AI Notes
											</span>
											<span class="font-mono text-[10px]" style:color={sitePreviewDark ? '#a1a09a' : '#5c5b56'}>Dec 2026</span>
										</div>
										<p class="mt-1.5 text-xs font-semibold">Building a calm publishing workspace</p>
									</div>
								</div>

								<div class="flex items-center justify-between gap-2">
									<span
										class="inline-flex rounded-md px-2.5 py-1 text-[11px] font-medium text-white"
										style:background-color={sitePreviewDark ? selectedSiteAccent.bright : selectedSiteAccent.light}
									>
										Read entry
									</span>
									<span
										class="font-mono text-[10px]"
										style:color={sitePreviewDark ? selectedSiteAccent.dark : selectedSiteAccent.light}
									>
										{sitePreviewDark ? selectedSiteAccent.dark : selectedSiteAccent.light}
									</span>
								</div>
							</div>
						</div>
					</div>
				</section>

				<!-- Flow Workspace Local Appearance -->
				<section class="rounded-2xl border border-border bg-surface p-6 shadow-xs" aria-labelledby="theme-title" data-testid="theme-section">
					<div class="flex items-center gap-2.5">
						<span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface-alt text-muted">
							<Palette size={16} aria-hidden="true" />
						</span>
						<div>
							<h2 id="theme-title" class="text-base font-semibold tracking-tight text-text">Flow Workspace Appearance</h2>
							<p class="text-xs text-muted">Applies only to this browser.</p>
						</div>
					</div>
					<div class="mt-5 flex flex-wrap items-start gap-8">
						<div>
							<p class="text-xs font-semibold tracking-wide text-muted uppercase">Mode</p>
							<div class="mt-2 inline-flex rounded-xl border border-border bg-surface-alt/60 p-1">
								{#each THEME_MODES as mode (mode)}
									<button
										type="button"
										class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium capitalize transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent {themeMode === mode
											? 'bg-accent text-white shadow-xs'
											: 'text-muted hover:text-text'}"
										aria-pressed={themeMode === mode}
										onclick={() => applyFlowTheme(mode, themeAccent)}
										data-testid="theme-mode-{mode}"
									>
										{@render modeIcon(mode, 14)}
										{mode}
									</button>
								{/each}
							</div>
						</div>
						<div class="flex-1">
							<p class="text-xs font-semibold tracking-wide text-muted uppercase">Accent</p>
							<div class="mt-2.5 flex flex-wrap items-center gap-2.5">
								{#each ACCENT_OPTIONS as opt (opt.id)}
									<button
										type="button"
										class="grid h-8 w-8 cursor-pointer place-items-center rounded-full shadow-xs transition-transform duration-150 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface {themeAccent === opt.id ? 'ring-2 ring-accent ring-offset-2 ring-offset-surface' : 'ring-1 ring-black/10'}"
										style:background-color={opt.bright}
										title={opt.label}
										aria-label="Accent {opt.label}"
										aria-pressed={themeAccent === opt.id}
										onclick={() => applyFlowTheme(themeMode, opt.id)}
										data-testid="theme-accent-{opt.id}"
									>
										{#if themeAccent === opt.id}
											<Check size={14} class="text-white" aria-hidden="true" />
										{/if}
									</button>
								{/each}
							</div>
						</div>
					</div>
				</section>
				</div>
						</div>
					{/snippet}
				</Tabs.Content>

				<!-- Slide 2: AI & RAG -->
				<Tabs.Content value="ai">
					{#snippet child({ props })}
						<div
							{...props}
							hidden={undefined}
							inert={activeSection !== 'ai'}
							class="w-full shrink-0 outline-none transition-opacity duration-350 motion-reduce:transition-none {activeSection === 'ai' ? 'opacity-100' : 'opacity-25'}"
						>
					<div bind:offsetHeight={slideHeights.ai} class="pb-1">
			<section id="settings-ai" class="rounded-2xl border border-border bg-surface p-6 shadow-xs" aria-labelledby="ai-title" data-testid="ai-section">
				<div class="flex items-center gap-2.5">
					<span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">
						<Sparkles size={16} aria-hidden="true" />
					</span>
					<div>
						<h2 id="ai-title" class="text-base font-semibold tracking-tight text-text">AI &amp; RAG</h2>
						<p class="text-xs text-muted">Power the editor’s <strong class="font-medium text-text">Ask AI</strong> debugging &amp; writing assistant.</p>
					</div>
				</div>
				<form
					class="mt-5 space-y-4"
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
									placeholder={aiProvider === 'openrouter' ? 'openai/gpt-4o-mini or openrouter/free' : aiProvider === 'openai_compatible' ? 'llama3.1 / gpt-4o-mini' : aiProvider === 'workers_ai' ? '@cf/meta/llama-3.1-8b-instruct' : 'mock-model'}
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
									<p class="text-xs text-muted">Automatically retrieves relevant pages and project rows when asking AI inside the editor.</p>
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
							class="cursor-pointer rounded-xl bg-text px-4 py-2 text-sm font-medium text-bg shadow-xs transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-50"
							data-testid="ai-save"
						>
							{aiSaving ? 'Saving…' : 'Save AI & RAG settings'}
						</button>
						{#if aiSavedNote}<span role="status" class="text-sm text-emerald-700 dark:text-emerald-400" data-testid="ai-saved">{aiSavedNote}</span>{/if}
						{#if aiError}<span role="alert" class="text-sm text-red-700 dark:text-red-400" data-testid="ai-error">{aiError}</span>{/if}
					</div>
				</form>
			</section>
					</div>
						</div>
					{/snippet}
				</Tabs.Content>

				<!-- Slide 3: Reminders -->
				<Tabs.Content value="reminders">
					{#snippet child({ props })}
						<div
							{...props}
							hidden={undefined}
							inert={activeSection !== 'reminders'}
							class="w-full shrink-0 outline-none transition-opacity duration-350 motion-reduce:transition-none {activeSection === 'reminders' ? 'opacity-100' : 'opacity-25'}"
						>
					<div bind:offsetHeight={slideHeights.reminders} class="pb-1">
			<section id="settings-reminders" class="rounded-2xl border border-border bg-surface p-6 shadow-xs" aria-labelledby="reminders-title" data-testid="reminders-section">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<div class="flex items-center gap-2.5">
						<span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface-alt text-muted">
							<Bell size={16} aria-hidden="true" />
						</span>
						<div>
							<h2 id="reminders-title" class="text-base font-semibold tracking-tight text-text">Reminders</h2>
							<p class="text-xs text-muted">Schedule personal nudges and enable browser notifications.</p>
						</div>
					</div>
					{#if notifPermission === 'default'}
						<button
							type="button"
							class="cursor-pointer rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text shadow-xs transition-colors duration-150 hover:bg-surface-alt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
							onclick={() => void requestNotifications()}
							data-testid="enable-notifications"
						>Enable notifications</button>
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
						class="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-text px-3.5 py-2 text-sm font-medium text-bg shadow-xs transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-50"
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
						</div>
					{/snippet}
				</Tabs.Content>

				<!-- Slide 4: Export & Import -->
				<Tabs.Content value="data">
					{#snippet child({ props })}
						<div
							{...props}
							hidden={undefined}
							inert={activeSection !== 'data'}
							class="w-full shrink-0 outline-none transition-opacity duration-350 motion-reduce:transition-none {activeSection === 'data' ? 'opacity-100' : 'opacity-25'}"
						>
					<div bind:offsetHeight={slideHeights.data} id="settings-data" class="space-y-5 pb-1">
				<section class="rounded-2xl border border-border bg-surface p-6 shadow-xs" aria-labelledby="export-title" data-testid="export-section">
					<div class="flex items-center gap-2.5">
						<span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface-alt text-muted">
							<Download size={16} aria-hidden="true" />
						</span>
						<div>
							<h2 id="export-title" class="text-base font-semibold tracking-tight text-text">Export</h2>
							<p class="text-xs text-muted">Your data is yours — download a full JSON backup or a portable ZIP.</p>
						</div>
					</div>
					<div class="mt-4 grid gap-3 sm:grid-cols-2">
						<div class="flex flex-col justify-between rounded-xl border border-border bg-bg/40 p-4">
							<p class="text-xs leading-relaxed text-muted">
								One JSON file with all pages (including trash), database rows, and image keys (<code class="font-mono">/api/files/&lt;key&gt;</code>).
							</p>
							<a
								href="/api/export/backup"
								download
								data-sveltekit-reload
								class="mt-4 inline-flex w-fit items-center gap-2 rounded-xl bg-text px-3.5 py-2 text-xs font-medium text-bg shadow-xs transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
								data-testid="download-backup"
							>
								<Database size={14} aria-hidden="true" />
								Full backup (.json)
							</a>
						</div>
						<div class="flex flex-col justify-between rounded-xl border border-border bg-bg/40 p-4">
							<p class="text-xs leading-relaxed text-muted">
								Portable ZIP: Markdown per document, CSV per project, and used images in <code class="font-mono">files/</code> (up to 1,000 files / 50 MB).
							</p>
							<button
								type="button"
								disabled={zipBusy}
								class="mt-4 inline-flex w-fit cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface px-3.5 py-2 text-xs font-medium text-text shadow-xs transition-colors duration-150 hover:bg-surface-alt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50"
								onclick={() => void downloadEverything()}
								data-testid="download-everything"
							>
								<Archive size={14} class="text-muted" aria-hidden="true" />
								{zipBusy ? 'Preparing…' : 'Download everything (ZIP)'}
							</button>
						</div>
					</div>
					{#if zipError}<p role="alert" class="mt-3 text-sm text-red-700 dark:text-red-400" data-testid="download-everything-error">{zipError}</p>{/if}
					{#if zipNote}<p role="status" class="mt-3 text-sm text-text" data-testid="download-everything-note">{zipNote}</p>{/if}
				</section>

				<section class="rounded-2xl border border-border bg-surface p-6 shadow-xs" aria-labelledby="import-title" data-testid="import-section">
					<div class="flex items-center gap-2.5">
						<span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface-alt text-muted">
							<FolderUp size={16} aria-hidden="true" />
						</span>
						<div>
							<h2 id="import-title" class="text-base font-semibold tracking-tight text-text">Import</h2>
							<p class="text-xs text-muted">Each file becomes a new top-level page. Up to 2 MB per file.</p>
						</div>
					</div>

					<div class="mt-5 grid gap-4 sm:grid-cols-2">
						<div class="rounded-xl border border-border bg-bg/40 p-4">
							<label for="import-md" class="flex items-center gap-2 text-sm font-medium text-text">
								<FileText size={15} class="text-muted" aria-hidden="true" />
								Document (.md or .txt)
							</label>
							<p class="mt-1.5 text-xs leading-relaxed text-muted">
								First heading becomes the title in Markdown; plain <code class="font-mono">.txt</code> keeps text as paragraphs.
							</p>
							<input
								id="import-md"
								type="file"
								accept=".md,.markdown,.txt,text/markdown,text/plain"
								disabled={busy.markdown}
								class="mt-3 block w-full text-xs text-muted file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-border file:bg-surface file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-text file:transition-colors hover:file:bg-surface-alt"
								onchange={(e) => void upload('markdown', e.currentTarget)}
								data-testid="import-markdown"
							/>
							{#if busy.markdown}<p class="mt-2 text-xs text-muted" role="status">Importing…</p>{/if}
							{@render result(outcome.markdown, 'markdown')}
						</div>
						<div class="rounded-xl border border-border bg-bg/40 p-4">
							<label for="import-csv" class="flex items-center gap-2 text-sm font-medium text-text">
								<FileSpreadsheet size={15} class="text-muted" aria-hidden="true" />
								CSV table (.csv)
							</label>
							<p class="mt-1.5 text-xs leading-relaxed text-muted">First row names columns; numbers, booleans, and YYYY-MM-DD dates are auto-detected (up to 5,000 rows).</p>
							<input
								id="import-csv"
								type="file"
								accept=".csv,text/csv"
								disabled={busy.csv}
								class="mt-3 block w-full text-xs text-muted file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-border file:bg-surface file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-text file:transition-colors hover:file:bg-surface-alt"
								onchange={(e) => void upload('csv', e.currentTarget)}
								data-testid="import-csv"
							/>
							{#if busy.csv}<p class="mt-2 text-xs text-muted" role="status">Importing…</p>{/if}
							{@render result(outcome.csv, 'csv')}
						</div>
					</div>

					<div class="mt-4 rounded-xl border border-dashed border-border bg-surface-alt/30 p-4">
						<label for="import-files" class="text-sm font-medium text-text">Batch import (up to {MAX_FILES} files)</label>
						<p class="mt-1 text-xs text-muted">Mix <code class="font-mono">.md</code>, <code class="font-mono">.txt</code>, and <code class="font-mono">.csv</code> files — each becomes its own page.</p>
						<input
							id="import-files"
							type="file"
							multiple
							accept=".md,.markdown,.txt,.csv,text/markdown,text/plain,text/csv"
							disabled={busy.files}
							class="mt-3 block w-full text-xs text-muted file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-border file:bg-surface file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-text file:transition-colors hover:file:bg-surface-alt"
							onchange={(e) => void uploadMany(e.currentTarget)}
							data-testid="import-files"
						/>
						{#if filesProgress}<p class="mt-2 text-xs text-muted" role="status" data-testid="import-files-progress">Importing file {filesProgress.done + 1} of {filesProgress.total}…</p>{/if}
						{#if filesError}<p class="mt-2 text-xs text-red-700 dark:text-red-400" role="alert" data-testid="import-files-error">{filesError}</p>{/if}
						{#if fileResults.length}
							<ul class="mt-3 divide-y divide-border rounded-xl border border-border bg-surface text-xs" data-testid="import-files-results">
								{#each fileResults as f (f.name + fileResults.indexOf(f))}
									<li class="flex flex-wrap items-baseline gap-x-2 gap-y-1 px-3.5 py-2" data-testid="import-file-result" data-status={f.outcome.ok ? 'ok' : 'error'}>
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
			</div>
						</div>
					{/snippet}
				</Tabs.Content>

				<!-- Slide 5: Storage -->
				<Tabs.Content value="storage">
					{#snippet child({ props })}
						<div
							{...props}
							hidden={undefined}
							inert={activeSection !== 'storage'}
							class="w-full shrink-0 outline-none transition-opacity duration-350 motion-reduce:transition-none {activeSection === 'storage' ? 'opacity-100' : 'opacity-25'}"
						>
					<div bind:offsetHeight={slideHeights.storage} class="pb-1">
			<section id="settings-storage" class="rounded-2xl border border-border bg-surface p-6 shadow-xs" aria-labelledby="storage-title" data-testid="storage-section">
				<div class="flex items-center gap-2.5">
					<span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface-alt text-muted">
						<HardDrive size={16} aria-hidden="true" />
					</span>
					<div>
						<h2 id="storage-title" class="text-base font-semibold tracking-tight text-text">Storage</h2>
						<p class="text-xs text-muted">Images uploaded in the last 24 hours are always preserved during clean-up.</p>
					</div>
				</div>
				<div class="mt-4 grid gap-3 sm:grid-cols-2">
					<div class="rounded-xl border border-border bg-bg/40 p-4">
						<p class="text-xs font-medium text-muted">Total images</p>
						<p class="mt-1 text-lg font-semibold text-text tabular-nums" data-testid="storage-images">{plural(files.count, 'image')} · {size(files.bytes)}</p>
					</div>
					<div class="rounded-xl border border-border bg-bg/40 p-4">
						<p class="text-xs font-medium text-muted">Unused images</p>
						<p class="mt-1 text-lg font-semibold text-text tabular-nums" data-testid="storage-unused">
							{#if sweep}{plural(sweep.unused.count, 'image')} · {size(sweep.unused.bytes)}{:else if sweepError}unknown{:else}checking…{/if}
						</p>
					</div>
				</div>
				{#if sweep && files.bytes > 0}
					<div class="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-alt" aria-hidden="true">
						<div class="h-full rounded-full bg-accent transition-all duration-300" style:width="{Math.max(0, 100 - unusedRatio)}%"></div>
					</div>
				{/if}
				{#if sweep && sweep.recent_unused.count > 0}
					<p class="mt-2.5 text-xs text-muted" data-testid="storage-recent">
						Kept for now: <strong class="font-medium text-text">{plural(sweep.recent_unused.count, 'new image')}</strong> not in a page yet (uploaded in the last 24 hours).
					</p>
				{/if}
				<button
					type="button"
					disabled={working}
					class="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-text px-4 py-2 text-sm font-medium text-bg shadow-xs transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-50"
					onclick={() => void startCleanup()}
					data-testid="cleanup-images"
				>
					<Trash2 size={15} aria-hidden="true" />
					{working ? 'Working…' : 'Clean up unused images'}
				</button>
				{#if sweepError}<p role="alert" class="mt-3 text-sm text-red-700 dark:text-red-400" data-testid="storage-error">{sweepError}</p>{/if}
				{#if cleanupNote}<p role="status" class="mt-3 text-sm text-text" data-testid="cleanup-result">{cleanupNote}</p>{/if}
			</section>
					</div>
						</div>
					{/snippet}
				</Tabs.Content>
			</div>
		</div>
	</Tabs.Root>
</div>

{#snippet modeIcon(mode: ThemeMode, iconSize: number)}
	{#if mode === 'light'}
		<Sun size={iconSize} aria-hidden="true" />
	{:else if mode === 'dark'}
		<Moon size={iconSize} aria-hidden="true" />
	{:else}
		<Monitor size={iconSize} aria-hidden="true" />
	{/if}
{/snippet}

{#snippet result(o: Outcome | null, kind: 'markdown' | 'csv')}
	{#if o?.ok}
		<div class="mt-2.5 text-xs" role="status" data-testid="import-{kind}-result">
			<p class="text-emerald-700 dark:text-emerald-400">
				Imported “{o.title}” ({o.summary}).
				<a href={o.url} class="font-medium text-accent underline underline-offset-2" data-testid="import-{kind}-link">Open it</a>
			</p>
			{#each o.warnings as w, wi (`${wi}:${w}`)}<p class="mt-1 text-muted" data-testid="import-{kind}-warning">{w}</p>{/each}
		</div>
	{:else if o}
		<p class="mt-2.5 text-xs text-red-700 dark:text-red-400" role="alert" data-testid="import-{kind}-error">{o.error}</p>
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
