<script lang="ts">
	import {
		Activity,
		Bell,
		Check,
		ChevronDown,
		ChevronUp,
		Copy,
		CreditCard,
		Globe,
		HardDrive,
		Kanban,
		KeyRound,
		Plug,
		Plus,
		Search,
		ShieldCheck,
		Sparkles,
		Trash2,
		Video,
		X
	} from '@lucide/svelte';
	import { Dialog, Switch } from 'bits-ui';
	import { invalidateAll } from '$app/navigation';
	import { api } from '#lib/api.js';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import Select from '#lib/components/ui/Select.svelte';
	import type {
		IntegrationView,
		IntegrationWebhookEventView
	} from '#lib/server/integrations/registry.js';
	import { validateIntegrationManifest, type IntegrationManifest } from '#ui/integrations.js';
	import YouTubeSettings from '../YouTubeSettings.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let busyId = $state<string | null>(null);
	let errorMsg = $state<string | null>(null);
	let noticeMsg = $state<string | null>(null);
	let expandedId = $state<string | null>(null);

	// Search & status filter
	let searchQuery = $state('');
	let statusFilter = $state<'all' | 'enabled' | 'disabled'>('all');

	// Secret input buffers keyed by `${integrationId}:${secretKey}`
	let secretDrafts = $state<Record<string, string>>({});
	// Dynamic config field drafts keyed by `${integrationId}:${fieldKey}`
	let configDrafts = $state<Record<string, Record<string, string | number | boolean>>>({});
	// Copied webhook URL feedback
	let copiedWebhookId = $state<string | null>(null);
	// Recent webhook delivery logs per integration
	let webhookLogs = $state<Record<string, IntegrationWebhookEventView[]>>({});
	let loadingLogsId = $state<string | null>(null);
	let testingR2 = $state(false);
	let r2TestResult = $state<{ ok: boolean; message: string } | null>(null);

	async function testR2Connection() {
		testingR2 = true;
		r2TestResult = null;
		try {
			const res = await api<{ ok: boolean; message: string }>('/api/integrations/storage-r2/test', {
				method: 'POST'
			});
			r2TestResult = { ok: res.ok, message: res.message };
		} catch (e) {
			r2TestResult = { ok: false, message: e instanceof Error ? e.message : 'Connection test failed.' };
		} finally {
			testingR2 = false;
		}
	}

	// Confirmation dialog state
	let confirmState = $state<{
		open: boolean;
		title: string;
		description: string;
		confirmLabel: string;
		action: (() => Promise<void>) | null;
	}>({
		open: false,
		title: '',
		description: '',
		confirmLabel: 'Confirm',
		action: null
	});

	// Install declarative manifest modal state
	let installOpen = $state(false);
	let manifestDraft = $state('');
	let installBusy = $state(false);
	let installError = $state<string | null>(null);

	const filteredIntegrations = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		return data.integrations.filter((item) => {
			if (statusFilter === 'enabled' && !item.enabled) return false;
			if (statusFilter === 'disabled' && item.enabled) return false;
			if (!q) return true;
			return (
				item.manifest.name.toLowerCase().includes(q) ||
				item.manifest.description.toLowerCase().includes(q) ||
				item.manifest.category.toLowerCase().includes(q) ||
				item.manifest.id.toLowerCase().includes(q)
			);
		});
	});

	const enabledCount = $derived(data.integrations.filter((i) => i.enabled).length);

	const previewValidation = $derived.by(() => {
		if (!manifestDraft.trim()) {
			return { ok: false, errors: ['Paste a manifest JSON or select a reference template below.'] };
		}
		try {
			const parsed = JSON.parse(manifestDraft);
			return validateIntegrationManifest(parsed);
		} catch (e) {
			return {
				ok: false,
				errors: [e instanceof Error ? `Invalid JSON: ${e.message}` : 'Invalid JSON']
			};
		}
	});

	const errText = (e: unknown, fallback: string) =>
		e instanceof Error && e.message ? e.message : fallback;

	function clearFeedback() {
		errorMsg = null;
		noticeMsg = null;
	}

	function iconFor(name?: string) {
		switch (name) {
			case 'video':
				return Video;
			case 'sparkles':
				return Sparkles;
			case 'globe':
				return Globe;
			case 'kanban':
				return Kanban;
			case 'bell':
				return Bell;
			case 'hard-drive':
				return HardDrive;
			case 'credit-card':
				return CreditCard;
			default:
				return Plug;
		}
	}

	function openInstallDialog(template?: IntegrationManifest) {
		installError = null;
		const chosen = template ?? data.referenceManifests[0];
		manifestDraft = chosen ? JSON.stringify(chosen, null, 2) : '';
		installOpen = true;
	}

	function webhookUrlFor(id: string): string {
		const base = (data.siteUrl ?? '').replace(/\/+$/, '');
		return `${base}/api/public/integrations/${id}/webhook`;
	}

	async function copyWebhookUrl(id: string) {
		try {
			await navigator.clipboard.writeText(webhookUrlFor(id));
			copiedWebhookId = id;
			setTimeout(() => {
				if (copiedWebhookId === id) copiedWebhookId = null;
			}, 1800);
		} catch {
			errorMsg = 'Could not copy URL to clipboard.';
		}
	}

	async function loadWebhookLogs(integrationId: string) {
		loadingLogsId = integrationId;
		try {
			const res = await api<{ events: IntegrationWebhookEventView[] }>(
				`/api/integrations/${encodeURIComponent(integrationId)}/webhooks?limit=10`
			);
			webhookLogs = { ...webhookLogs, [integrationId]: res.events };
		} catch {
			// silently leave empty if logs unavailable
		} finally {
			loadingLogsId = null;
		}
	}

	function toggleExpand(item: IntegrationView) {
		const next = expandedId === item.manifest.id ? null : item.manifest.id;
		expandedId = next;
		if (next && item.manifest.permissions.scopes.includes('webhooks:inbound')) {
			void loadWebhookLogs(next);
		}
	}

	async function toggleEnabled(item: IntegrationView, next: boolean) {
		if (!data.canManage) return;
		clearFeedback();
		busyId = item.manifest.id;
		try {
			await api(`/api/integrations/${encodeURIComponent(item.manifest.id)}`, {
				method: 'PATCH',
				json: { enabled: next }
			});
			await invalidateAll();
			noticeMsg = `${item.manifest.name} ${next ? 'enabled' : 'disabled'}.`;
		} catch (e) {
			errorMsg = errText(e, 'Could not update integration status.');
		} finally {
			busyId = null;
		}
	}

	async function saveConfig(item: IntegrationView) {
		if (!data.canManage) return;
		clearFeedback();
		busyId = item.manifest.id;
		const draft = configDrafts[item.manifest.id] ?? {};
		try {
			await api(`/api/integrations/${encodeURIComponent(item.manifest.id)}`, {
				method: 'PATCH',
				json: { config: draft }
			});
			await invalidateAll();
			noticeMsg = `${item.manifest.name} configuration saved.`;
		} catch (e) {
			errorMsg = errText(e, 'Could not save configuration.');
		} finally {
			busyId = null;
		}
	}

	async function installFromManifest() {
		if (!data.canManage) return;
		installError = null;
		clearFeedback();
		if (!previewValidation.ok || !previewValidation.manifest) {
			installError = previewValidation.errors.join(' ');
			return;
		}
		installBusy = true;
		try {
			const res = await api<{ integration: IntegrationView }>('/api/integrations', {
				method: 'POST',
				json: {
					manifest: previewValidation.manifest,
					enabled: true,
					approvePermissions: true
				}
			});
			await invalidateAll();
			expandedId = res.integration.manifest.id;
			installOpen = false;
			noticeMsg = `${res.integration.manifest.name} installed with verified permissions.`;
		} catch (e) {
			installError = errText(e, 'Could not install integration.');
		} finally {
			installBusy = false;
		}
	}

	async function saveSecret(integrationId: string, secretKey: string) {
		if (!data.canManage) return;
		const bufferKey = `${integrationId}:${secretKey}`;
		const value = (secretDrafts[bufferKey] ?? '').trim();
		if (!value) return;
		clearFeedback();
		busyId = integrationId;
		try {
			await api(`/api/integrations/${encodeURIComponent(integrationId)}/secrets`, {
				method: 'PUT',
				json: { key: secretKey, value }
			});
			secretDrafts = { ...secretDrafts, [bufferKey]: '' };
			await invalidateAll();
			noticeMsg = `Encrypted secret ${secretKey} saved to vault.`;
		} catch (e) {
			errorMsg = errText(e, 'Could not save secret.');
		} finally {
			busyId = null;
		}
	}

	function confirmClearSecret(integrationId: string, secretKey: string) {
		confirmState = {
			open: true,
			title: `Clear ${secretKey}?`,
			description: 'This permanently deletes the encrypted secret from the vault. Dependent webhooks or API calls will stop working until a new value is saved.',
			confirmLabel: 'Clear secret',
			action: async () => {
				clearFeedback();
				busyId = integrationId;
				try {
					await api(`/api/integrations/${encodeURIComponent(integrationId)}/secrets`, {
						method: 'DELETE',
						json: { key: secretKey }
					});
					await invalidateAll();
					noticeMsg = `Removed ${secretKey} from vault.`;
				} catch (e) {
					errorMsg = errText(e, 'Could not remove secret.');
				} finally {
					busyId = null;
				}
			}
		};
	}

	function confirmUninstall(item: IntegrationView) {
		confirmState = {
			open: true,
			title: `Uninstall ${item.manifest.name}?`,
			description: 'This removes the integration manifest, its saved configuration, encrypted secrets, and webhook logs. This action cannot be undone.',
			confirmLabel: 'Uninstall',
			action: async () => {
				clearFeedback();
				busyId = item.manifest.id;
				try {
					await api(`/api/integrations/${encodeURIComponent(item.manifest.id)}`, {
						method: 'DELETE'
					});
					if (expandedId === item.manifest.id) expandedId = null;
					await invalidateAll();
					noticeMsg = `${item.manifest.name} uninstalled.`;
				} catch (e) {
					errorMsg = errText(e, 'Could not uninstall integration.');
				} finally {
					busyId = null;
				}
			}
		};
	}

	function getFieldValue(
		item: IntegrationView,
		key: string,
		fallback?: string | number | boolean
	): string | number | boolean {
		const draft = configDrafts[item.manifest.id];
		if (draft && key in draft) return draft[key];
		if (key in item.config) return item.config[key];
		return fallback ?? '';
	}

	function setFieldValue(integrationId: string, key: string, value: string | number | boolean) {
		const prev = configDrafts[integrationId] ?? {};
		configDrafts = {
			...configDrafts,
			[integrationId]: { ...prev, [key]: value }
		};
	}
</script>

<svelte:head><title>Integrations · Website</title></svelte:head>

<div class="pb-8">
<header class="mb-5 flex flex-wrap items-end justify-between gap-3">
	<div>
		<p class="font-mono text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted">
			{data.siteHost}
		</p>
		<h1 class="mt-0.5 text-xl font-semibold tracking-tight text-text">Integrations</h1>
		<p class="mt-1 max-w-2xl text-xs text-muted">
			{enabledCount} of {data.integrations.length} enabled. Permissions,
			CSP origins, and AES-GCM encrypted secrets are enforced automatically.
		</p>
	</div>

	<div class="flex flex-wrap items-center gap-2">
		{#if !data.canManage}
			<span class="rounded-full border border-border bg-surface-alt px-2.5 py-1 text-xs text-muted">
				Read-only (owner access required)
			</span>
		{/if}
		<Dialog.Root bind:open={installOpen}>
			<Dialog.Trigger
				disabled={!data.canManage}
				onclick={() => openInstallDialog()}
				class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white shadow-xs transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
				data-testid="install-integration-open"
			>
				<Plus size={14} aria-hidden="true" />
				Install integration
			</Dialog.Trigger>
			<Dialog.Portal>
				<Dialog.Overlay class="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px]" />
				<Dialog.Content
					class="fixed top-1/2 left-1/2 z-50 w-[min(94vw,44rem)] max-h-[88vh] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-border bg-surface p-6 shadow-xl outline-none"
					data-testid="install-integration-dialog"
				>
					<Dialog.Title class="font-serif text-2xl tracking-tight text-text">
						Install Integration Manifest
					</Dialog.Title>
					<Dialog.Description class="mt-1 text-sm text-muted">
						Start from a verified reference template or paste a custom declarative manifest JSON.
					</Dialog.Description>

					{#if data.referenceManifests.length}
						<div class="mt-4 flex flex-wrap items-center gap-2">
							<span class="text-xs font-medium text-muted">Templates:</span>
							{#each data.referenceManifests as ref (ref.id)}
								<button
									type="button"
									onclick={() => {
										installError = null;
										manifestDraft = JSON.stringify(ref, null, 2);
									}}
									class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface-alt px-2.5 py-1 text-xs font-medium text-text hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
									data-testid="template-manifest-{ref.id}"
								>
									<CreditCard size={12} class="text-accent" aria-hidden="true" />
									{ref.name}
								</button>
							{/each}
						</div>
					{/if}

					<textarea
						bind:value={manifestDraft}
						rows={11}
						spellcheck="false"
						aria-label="Integration manifest JSON"
						class="mt-3 w-full rounded-xl border border-border bg-bg p-3 font-mono text-xs leading-relaxed text-text outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
					></textarea>

					{#if previewValidation.ok && previewValidation.manifest}
						<div class="mt-4 rounded-xl border border-border bg-surface-alt/60 p-3.5 text-xs">
							<div class="flex items-center gap-1.5 font-semibold text-text">
								<ShieldCheck size={14} class="text-accent" aria-hidden="true" />
								Permissions to grant for {previewValidation.manifest.name}
							</div>
							<div class="mt-2 flex flex-wrap gap-1.5">
								{#each previewValidation.manifest.permissions.scopes as scope (scope)}
									<span class="rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-[11px] text-text">
										{scope}
									</span>
								{/each}
							</div>
							{#if previewValidation.manifest.permissions.outboundHosts?.length}
								<p class="mt-2 text-muted">
									<span class="font-medium text-text">Outbound hosts:</span>
									{previewValidation.manifest.permissions.outboundHosts.join(', ')}
								</p>
							{/if}
							{#if previewValidation.manifest.permissions.permissionsPolicy?.length}
								<p class="mt-1 text-muted">
									<span class="font-medium text-text">Permissions-Policy:</span>
									{previewValidation.manifest.permissions.permissionsPolicy.join(', ')}
								</p>
							{/if}
						</div>
					{:else}
						<div role="alert" class="mt-4 rounded-xl border border-red-300/60 bg-red-50/70 p-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
							<ul class="list-disc space-y-1 pl-4">
								{#each previewValidation.errors as err (err)}
									<li>{err}</li>
								{/each}
							</ul>
						</div>
					{/if}

					{#if installError}
						<p role="alert" class="mt-3 text-xs text-red-700 dark:text-red-400">{installError}</p>
					{/if}

					<div class="mt-5 flex justify-end gap-2">
						<Dialog.Close
							class="cursor-pointer rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium text-text hover:bg-surface-alt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
						>
							Cancel
						</Dialog.Close>
						<button
							type="button"
							disabled={installBusy || !previewValidation.ok}
							onclick={() => void installFromManifest()}
							class="cursor-pointer rounded-xl bg-accent px-4 py-2 text-sm font-medium text-white shadow-xs transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50"
							data-testid="install-integration-submit"
						>
							{installBusy ? 'Installing…' : 'Approve & Install'}
						</button>
					</div>
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	</div>
</header>

<!-- Filter bar -->
<div class="mb-5 flex flex-wrap items-center gap-3">
	<div class="relative min-w-52 flex-1">
		<Search size={15} class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" aria-hidden="true" />
		<input
			type="search"
			bind:value={searchQuery}
			placeholder="Search integrations…"
			aria-label="Search integrations"
			class="w-full rounded-xl border border-border bg-surface/80 py-2 pr-3 pl-9 text-sm text-text placeholder:text-muted transition-colors outline-none focus:border-border-strong focus:ring-2 focus:ring-accent/20"
		/>
	</div>
	<div class="inline-flex rounded-xl border border-border bg-surface-alt p-1" role="group" aria-label="Filter by status">
		{#each (['all', 'enabled', 'disabled'] as const) as tab (tab)}
			<button
				type="button"
				onclick={() => (statusFilter = tab)}
				aria-pressed={statusFilter === tab}
				class={[
					'cursor-pointer rounded-lg px-3 py-1 text-xs font-medium capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
					statusFilter === tab ? 'bg-surface text-text shadow-xs' : 'text-muted hover:text-text'
				]}
			>
				{tab}
			</button>
		{/each}
	</div>
</div>

{#if errorMsg}
	<div role="alert" class="mb-4 flex items-center justify-between gap-2 rounded-xl border border-red-300/60 bg-red-50/80 px-4 py-2.5 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
		<span>{errorMsg}</span>
		<button type="button" onclick={() => (errorMsg = null)} aria-label="Dismiss error" class="cursor-pointer rounded p-0.5 hover:bg-black/5">
			<X size={14} aria-hidden="true" />
		</button>
	</div>
{/if}
{#if noticeMsg}
	<div role="status" class="mb-4 flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-text">
		<span>{noticeMsg}</span>
		<button type="button" onclick={() => (noticeMsg = null)} aria-label="Dismiss notice" class="cursor-pointer rounded p-0.5 hover:bg-surface-alt">
			<X size={14} aria-hidden="true" />
		</button>
	</div>
{/if}

{#if filteredIntegrations.length === 0}
	<div class="rounded-2xl border border-dashed border-border bg-surface px-6 py-10 text-center text-sm text-muted">
		No integrations match your current filter.
	</div>
{:else}
	<div class="space-y-3" data-testid="integrations-list">
		{#each filteredIntegrations as item (item.manifest.id)}
			{const isExpanded = $derived(expandedId === item.manifest.id)}
			{const Icon = $derived(iconFor(item.manifest.icon))}
			{const panelId = $derived(`integration-panel-${item.manifest.id}`)}
			<section
				class="overflow-hidden rounded-xl border border-border bg-surface"
				data-testid="integration-card-{item.manifest.id}"
			>
				<div class="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5">
					<div class="flex min-w-0 items-center gap-3">
						<span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-border bg-surface-alt text-muted">
							<Icon size={14} aria-hidden="true" />
						</span>
						<div class="min-w-0">
							<div class="flex flex-wrap items-center gap-2">
								<h2 class="text-[13px] font-medium tracking-tight text-text">
									{item.manifest.name}
								</h2>
								<span class="rounded-full border border-border bg-surface-alt px-1.5 py-0.5 text-[10.5px] font-medium text-muted capitalize">
									{item.manifest.kind}
								</span>
								<span class="rounded-full bg-accent-soft px-1.5 py-0.5 text-[10.5px] font-medium text-accent capitalize">
									{item.manifest.category}
								</span>
								<span class="font-mono text-[10.5px] text-muted">v{item.manifest.version}</span>
							</div>
							<p class="mt-0.5 text-xs text-muted">{item.manifest.description}</p>
						</div>
					</div>

					<div class="flex items-center gap-3">
						<Switch.Root
							checked={item.enabled}
							disabled={!data.canManage || busyId === item.manifest.id}
							onCheckedChange={(checked) => void toggleEnabled(item, checked)}
							aria-label="Toggle {item.manifest.name}"
							data-testid="integration-toggle-{item.manifest.id}"
							class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-border-strong/40 bg-surface-alt transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent data-[state=checked]:border-transparent data-[state=checked]:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
						>
							<Switch.Thumb
								class="pointer-events-none block h-5 w-5 rounded-full bg-surface shadow-xs ring-1 ring-black/10 transition-transform data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0.5"
							/>
						</Switch.Root>

						<button
							type="button"
							onclick={() => toggleExpand(item)}
							class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-text hover:bg-surface-alt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
							aria-expanded={isExpanded}
							aria-controls={panelId}
							data-testid="integration-configure-{item.manifest.id}"
						>
							{isExpanded ? 'Hide' : 'Configure'}
							{#if isExpanded}
								<ChevronUp size={13} aria-hidden="true" />
							{:else}
								<ChevronDown size={13} aria-hidden="true" />
							{/if}
						</button>
					</div>
				</div>

				{#if isExpanded}
					<div id={panelId} class="space-y-4 border-t border-border bg-bg/40 px-5 py-4">
						<!-- Security & Permissions summary -->
						<div class="rounded-xl border border-border bg-surface p-4 text-xs">
							<div class="flex flex-wrap items-center justify-between gap-2">
								<span class="inline-flex items-center gap-1.5 font-semibold text-text">
									<ShieldCheck size={14} class="text-accent" aria-hidden="true" />
									Declared Security Permissions
								</span>
								<span class="font-mono text-[10px] text-muted">
									hash:{item.permissionsHash}
								</span>
							</div>
							<div class="mt-2.5 flex flex-wrap gap-1.5">
								{#each item.manifest.permissions.scopes as scope (scope)}
									<span class="rounded-md border border-border bg-surface-alt px-2 py-0.5 font-mono text-[11px] text-text">
										{scope}
									</span>
								{/each}
							</div>
							{#if item.manifest.permissions.outboundHosts?.length}
								<p class="mt-2 text-muted">
									<span class="font-medium text-text">Allowed outbound hosts:</span>
									{item.manifest.permissions.outboundHosts.join(', ')}
								</p>
							{/if}
							{#if item.manifest.permissions.csp}
								<p class="mt-1 text-muted">
									<span class="font-medium text-text">CSP origins:</span>
									{[
										...(item.manifest.permissions.csp.scriptSrc ?? []),
										...(item.manifest.permissions.csp.connectSrc ?? []),
										...(item.manifest.permissions.csp.frameSrc ?? []),
										...(item.manifest.permissions.csp.imgSrc ?? [])
									].join(', ')}
								</p>
							{/if}
							{#if item.manifest.permissions.scopes.includes('webhooks:inbound')}
								<div class="mt-2 flex flex-wrap items-center gap-2">
									<span class="font-medium text-text">Signed webhook URL:</span>
									<code class="rounded bg-surface-alt px-1.5 py-0.5 font-mono text-[11px] text-text">
										{webhookUrlFor(item.manifest.id)}
									</code>
									<button
										type="button"
										onclick={() => void copyWebhookUrl(item.manifest.id)}
										class="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-text hover:bg-surface-alt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
									>
										{#if copiedWebhookId === item.manifest.id}
											<Check size={11} class="text-accent" aria-hidden="true" />
											Copied
										{:else}
											<Copy size={11} aria-hidden="true" />
											Copy
										{/if}
									</button>
								</div>
							{/if}
							{#if item.manifest.navLinks?.length}
								<div class="mt-2.5 flex flex-wrap gap-2">
									{#each item.manifest.navLinks as link (link.href)}
										<a
											href={link.href}
											class="inline-flex items-center rounded-lg border border-border bg-surface-alt px-2.5 py-1 text-[11px] font-medium text-text hover:bg-surface"
										>
											Open {link.label} →
										</a>
									{/each}
								</div>
							{/if}
						</div>

						<!-- Dynamic manifest.fields configuration form -->
						{#if item.manifest.fields?.length}
							<form
								class="rounded-xl border border-border bg-surface p-4 space-y-3"
								onsubmit={(e) => {
									e.preventDefault();
									void saveConfig(item);
								}}
							>
								<h3 class="text-xs font-semibold text-text">Configuration</h3>
								{#each item.manifest.fields as field (field.key)}
									{const fid = $derived(`integration-field-${item.manifest.id}-${field.key}`)}
									<div class="space-y-1">
										<label for={fid} class="block text-xs font-medium text-text">
											{field.label}
										</label>
										{#if field.type === 'boolean'}
											<Switch.Root
												id={fid}
												checked={Boolean(getFieldValue(item, field.key, field.defaultValue))}
												disabled={!data.canManage}
												onCheckedChange={(v) => setFieldValue(item.manifest.id, field.key, v)}
												class="relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-border-strong/40 bg-surface-alt transition-colors data-[state=checked]:border-transparent data-[state=checked]:bg-accent"
											>
												<Switch.Thumb class="block h-4 w-4 rounded-full bg-surface shadow-xs transition-transform data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0.5" />
											</Switch.Root>
										{:else if field.type === 'select' && field.options?.length}
											<Select
												value={String(getFieldValue(item, field.key, field.defaultValue))}
												options={field.options}
												ariaLabel={field.label}
												size="sm"
												disabled={!data.canManage}
												onValueChange={(v) => setFieldValue(item.manifest.id, field.key, v)}
												class="w-full"
											/>
										{:else}
											<input
												id={fid}
												type={field.type === 'number' ? 'number' : field.type === 'url' ? 'url' : 'text'}
												disabled={!data.canManage}
												placeholder={field.placeholder ?? ''}
												value={String(getFieldValue(item, field.key, field.defaultValue))}
												oninput={(e) =>
													setFieldValue(
														item.manifest.id,
														field.key,
														field.type === 'number' ? Number(e.currentTarget.value) : e.currentTarget.value
													)}
												class="w-full rounded-lg border border-border bg-bg px-3 py-1.5 text-xs text-text outline-none focus:border-accent"
											/>
										{/if}
										{#if field.description}
											<p class="text-[11px] text-muted">{field.description}</p>
										{/if}
									</div>
								{/each}
								{#if data.canManage}
									<div class="flex justify-end">
										<button
											type="submit"
											disabled={busyId === item.manifest.id}
											class="cursor-pointer rounded-lg bg-text px-3 py-1.5 text-xs font-medium text-bg hover:opacity-90 disabled:opacity-40"
										>
											Save configuration
										</button>
									</div>
								{/if}
							</form>
						{/if}

						<!-- Encrypted secret vault entries (hidden when custom settings UI already owns the key) -->
						{#if item.manifest.secrets?.length && !item.manifest.hasCustomSettingsUi}
							<div class="rounded-xl border border-border bg-surface p-4">
								<h3 class="flex items-center gap-1.5 text-xs font-semibold text-text">
									<KeyRound size={14} class="text-accent" aria-hidden="true" />
									Encrypted Secret Vault (AES-GCM)
								</h3>
								<div class="mt-3 space-y-3">
									{#each item.manifest.secrets as sec (sec.key)}
										{const bufferKey = $derived(`${item.manifest.id}:${sec.key}`)}
										{const inputId = $derived(`integration-secret-${item.manifest.id}-${sec.key}`)}
										{const isSet = $derived(item.configuredSecrets.includes(sec.key))}
										<form
											class="flex flex-wrap items-end gap-2"
											onsubmit={(e) => {
												e.preventDefault();
												void saveSecret(item.manifest.id, sec.key);
											}}
										>
											<div class="min-w-[12rem] flex-1">
												<label for={inputId} class="block text-xs font-medium text-text">
													{sec.label}
													<span class="ml-1.5 font-mono text-[10px] text-muted">{sec.key}</span>
													{#if isSet}
														<span class="ml-1.5 rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-medium text-accent">
															Configured
														</span>
													{/if}
												</label>
												{#if sec.description}
													<p class="mt-0.5 text-[11px] text-muted">{sec.description}</p>
												{/if}
											</div>
											<input
												id={inputId}
												type="password"
												autocomplete="off"
												disabled={!data.canManage}
												placeholder={isSet ? '•••••••• (replace)' : (sec.placeholder ?? 'Enter secret…')}
												value={secretDrafts[bufferKey] ?? ''}
												oninput={(e) => {
													secretDrafts = {
														...secretDrafts,
														[bufferKey]: e.currentTarget.value
													};
												}}
												class="w-56 rounded-lg border border-border bg-bg px-3 py-1.5 font-mono text-xs text-text outline-none focus:border-accent"
												data-testid="secret-input-{item.manifest.id}-{sec.key}"
											/>
											<button
												type="submit"
												disabled={!data.canManage || busyId === item.manifest.id || !(secretDrafts[bufferKey] ?? '').trim()}
												class="cursor-pointer rounded-lg bg-text px-3 py-1.5 text-xs font-medium text-bg hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-40"
												data-testid="secret-save-{item.manifest.id}-{sec.key}"
											>
												Save
											</button>
											{#if isSet && data.canManage}
												<button
													type="button"
													disabled={busyId === item.manifest.id}
													onclick={() => confirmClearSecret(item.manifest.id, sec.key)}
													class="cursor-pointer rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-red-400 dark:hover:bg-red-950/50"
													data-testid="secret-clear-{item.manifest.id}-{sec.key}"
												>
													Clear
												</button>
											{/if}
										</form>
									{/each}
								</div>
							</div>
						{/if}

						<!-- R2 connection test & .env fallback status -->
						{#if item.manifest.id === 'storage-r2'}
							<div class="rounded-xl border border-border bg-surface p-4 text-xs">
								<div class="flex flex-wrap items-center justify-between gap-2">
									<div>
										<h3 class="font-semibold text-text">Connection Test</h3>
										<p class="mt-0.5 text-[11px] text-muted">
											Tests UI vault API credentials first, then falls back to <code class="font-mono">.env</code> / Worker <code class="font-mono">FILES</code> binding.
										</p>
									</div>
									<button
										type="button"
										disabled={testingR2}
										onclick={() => void testR2Connection()}
										class="cursor-pointer rounded-lg border border-border bg-bg px-3 py-1.5 text-xs font-medium text-text hover:border-accent disabled:opacity-50"
										data-testid="r2-test-connection"
									>
										{testingR2 ? 'Testing…' : 'Test R2 connection'}
									</button>
								</div>
								{#if r2TestResult}
									<p
										role="status"
										class={[
											'mt-2.5 rounded-lg px-3 py-2 text-[11.5px]',
											r2TestResult.ok
												? 'bg-emerald-600/12 text-emerald-700 dark:text-emerald-400'
												: 'bg-red-600/10 text-red-700 dark:text-red-400'
										]}
									>
										{r2TestResult.message}
									</p>
								{/if}
							</div>
						{/if}

						<!-- Recent webhook delivery log -->
						{#if item.manifest.permissions.scopes.includes('webhooks:inbound')}
							<div class="rounded-xl border border-border bg-surface p-4 text-xs">
								<div class="flex items-center justify-between gap-2">
									<span class="inline-flex items-center gap-1.5 font-semibold text-text">
										<Activity size={14} class="text-accent" aria-hidden="true" />
										Recent Webhook Deliveries
									</span>
									<button
										type="button"
										onclick={() => void loadWebhookLogs(item.manifest.id)}
										class="cursor-pointer rounded-md border border-border px-2 py-0.5 text-[11px] font-medium text-muted hover:text-text"
									>
										{loadingLogsId === item.manifest.id ? 'Loading…' : 'Refresh'}
									</button>
								</div>
								{const events = $derived(webhookLogs[item.manifest.id] ?? [])}
								{#if events.length === 0}
									<p class="mt-2 text-muted">No verified webhook deliveries recorded yet.</p>
								{:else}
									<ul class="mt-2 divide-y divide-border">
										{#each events as ev (ev.id)}
											<li class="flex flex-wrap items-center justify-between gap-2 py-1.5">
												<span class="font-mono text-[11px] text-text">{ev.eventType}</span>
												<span class="font-mono text-[10px] text-muted">
													{ev.payloadBytes}B · {new Date(ev.receivedAt).toLocaleString()}
												</span>
											</li>
										{/each}
									</ul>
								{/if}
							</div>
						{/if}

						<!-- Custom built-in settings UI (YouTube pilot) -->
						{#if item.manifest.id === 'youtube'}
							<div class="pt-1">
								<YouTubeSettings
									initial={data.youtube}
									siteUrl={data.siteUrl}
									canManage={data.canManage}
								/>
							</div>
						{/if}

						{#if item.manifest.kind === 'declarative' && data.canManage}
							<div class="flex justify-end">
								<button
									type="button"
									disabled={busyId === item.manifest.id}
									onclick={() => confirmUninstall(item)}
									class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-red-300/70 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
									data-testid="integration-uninstall-{item.manifest.id}"
								>
									<Trash2 size={13} aria-hidden="true" />
									Uninstall integration
								</button>
							</div>
						{/if}
					</div>
				{/if}
			</section>
		{/each}
	</div>
{/if}
</div>

<ConfirmDialog
	bind:open={confirmState.open}
	title={confirmState.title}
	message={confirmState.description}
	confirmLabel={confirmState.confirmLabel}
	danger={true}
	onconfirm={() => {
		const fn = confirmState.action;
		confirmState.open = false;
		if (fn) void fn();
	}}
	oncancel={() => {
		confirmState.open = false;
	}}
/>
