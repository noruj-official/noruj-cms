<script lang="ts">
	import {
		Bell,
		Check,
		Download,
		ExternalLink,
		Globe,
		HardDrive,
		Monitor,
		Moon,
		Palette,
		Plus,
		Plug,
		Settings as SettingsIcon,
		Sparkles,
		Sun
	} from '@lucide/svelte';
	import { Tabs } from 'bits-ui';
	import { api } from '#lib/api.js';
	import Checkbox from '#lib/components/ui/Checkbox.svelte';
	import {
		ACCENT_OPTIONS,
		getAccentOption,
		isThemeAccent,
		THEME_MODES,
		type ThemeAccent,
		type ThemeMode
	} from '#lib/theme.js';
	import { getSiteTemplate } from '#ui/templates.js';
	import { onMount } from 'svelte';
	import type { PageProps } from './$types';
	import AiRagSection from './AiRagSection.svelte';
	import ExportImportSection from './ExportImportSection.svelte';
	import McpSection from './McpSection.svelte';
	import StorageSection from './StorageSection.svelte';

	let { data }: PageProps = $props();

	type SectionId = 'theme' | 'ai' | 'reminders' | 'data' | 'storage' | 'mcp';
	let activeSection = $state<SectionId>('theme');
	let slideHeights = $state<Partial<Record<SectionId, number>>>({});

	const SECTIONS: { id: SectionId; label: string; icon: typeof Palette }[] = [
		{ id: 'theme', label: 'Theme & Brand', icon: Palette },
		{ id: 'ai', label: 'AI & RAG', icon: Sparkles },
		{ id: 'reminders', label: 'Reminders', icon: Bell },
		{ id: 'data', label: 'Export & Import', icon: Download },
		{ id: 'storage', label: 'Storage', icon: HardDrive },
		{ id: 'mcp', label: 'MCP', icon: Plug }
	];

	const activeIndex = $derived(Math.max(0, SECTIONS.findIndex((s) => s.id === activeSection)));
	const activeHeight = $derived(slideHeights[activeSection]);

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

	// ---------------------------------------------------------------------------------------------- published site design summary (managed in /site/design)
	const activeSiteTemplate = $derived(getSiteTemplate(data.siteTheme.template));
	const activeSiteAccent = $derived(getAccentOption(data.siteTheme.accent));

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

	onMount(() => {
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

		// Support direct hash links like /settings#ai
		const hash = window.location.hash.replace('#', '').replace(/^settings-/, '') as SectionId;
		if (SECTIONS.some((s) => s.id === hash)) {
			activeSection = hash;
		}
	});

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
						Manage {data.appName} appearance, the live <span class="font-medium text-text">{data.siteHost}</span> brand theme, AI &amp; RAG, reminders, and your data.
					</p>
				</div>
			</div>
			<a
				href="/web"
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
								<!-- Compact link to Web → Design (single source of truth for the public site's theme & template) -->
								<section
									class="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface px-6 py-4 shadow-xs"
									aria-labelledby="public-theme-title"
									data-testid="public-theme-section"
								>
									<div class="flex items-center gap-3">
										<span class="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
											<Globe size={17} aria-hidden="true" />
										</span>
										<div>
											<h2 id="public-theme-title" class="text-sm font-semibold tracking-tight text-text">Public Website Design</h2>
											<p class="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
												<span>{activeSiteTemplate.name}</span>
												<span>·</span>
												<span class="inline-flex items-center gap-1">
													<span class="h-2 w-2 rounded-full" style:background-color={activeSiteAccent.bright}></span>
													{activeSiteAccent.label}
												</span>
												<span>·</span>
												<span class="capitalize">{data.siteTheme.defaultMode} mode</span>
											</p>
										</div>
									</div>
									<a
										href="/web/builder?panel=theme"
										class="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface-alt/70 px-3.5 py-2 text-xs font-medium text-text transition-colors hover:border-border-strong hover:bg-surface-alt"
									>
										Manage in Web → Studio
									</a>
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
								<AiRagSection ai={data.ai} aiCaps={data.aiCaps} />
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
								<ExportImportSection />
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
								<StorageSection storage={data.storage} />
							</div>
						</div>
					{/snippet}
				</Tabs.Content>

				<!-- Slide 6: MCP -->
				<Tabs.Content value="mcp">
					{#snippet child({ props })}
						<div
							{...props}
							hidden={undefined}
							inert={activeSection !== 'mcp'}
							class="w-full shrink-0 outline-none transition-opacity duration-350 motion-reduce:transition-none {activeSection === 'mcp' ? 'opacity-100' : 'opacity-25'}"
						>
							<div bind:offsetHeight={slideHeights.mcp} class="pb-1">
								{#if activeSection === 'mcp'}<McpSection />{/if}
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
