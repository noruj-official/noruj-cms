<script lang="ts">
	import { ExternalLink, Video } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { api } from '#lib/api.js';
	import Switch from '#lib/components/ui/Switch.svelte';
	import type { YouTubeSettingsView } from '#lib/server/site-settings.js';
	import { inputClass, labelClass, monoInputClass } from './content-editor/styles.js';

	let { initial, siteUrl, canManage, onSaved, dirty = $bindable(false), busy = $bindable(false) }: {
		initial: YouTubeSettingsView;
		siteUrl: string;
		canManage: boolean;
		onSaved?: (settings: YouTubeSettingsView) => void;
		dirty?: boolean;
		busy?: boolean;
	} = $props();

	let saved = $state(untrack(() => initial));
	let enabled = $state(untrack(() => initial.enabled));
	let handle = $state(untrack(() => initial.channelHandle));
	let slug = $state(untrack(() => initial.routeSlug));
	let key = $state('');
	let removeKey = $state(false);
	let testing = $state(false);
	let failure = $state('');
	let notice = $state('');
	const hasKey = $derived(Boolean(key.trim() || (saved.hasApiKey && !removeKey) || saved.hasDeploymentKey));
	const source = $derived(key.trim() ? 'Replacement key' : saved.hasApiKey && !removeKey ? 'Saved in CMS' : saved.hasDeploymentKey ? 'Deployment key' : 'No key configured');
	const live = $derived(saved.enabled && saved.channelHandle);
	const secondary = 'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-surface-alt disabled:cursor-default disabled:opacity-50';

	function changed() {
		failure = notice = '';
		dirty = enabled !== saved.enabled || handle !== saved.channelHandle || slug !== saved.routeSlug || Boolean(key.trim()) || removeKey;
	}

	beforeNavigate(({ cancel }) => {
		if (busy || (dirty && !confirm('Discard unsaved YouTube changes?'))) cancel();
	});

	async function submit(test: boolean) {
		if (!canManage || busy) return;
		busy = true;
		testing = test;
		failure = notice = '';
		const json = {
			enabled, channelHandle: handle.trim(), routeSlug: slug.trim(), clearApiKey: removeKey,
			...(key.trim() ? { apiKey: key.trim() } : {})
		};
		try {
			if (test) {
				const result = await api<{ title: string; videos: number }>('/api/site/youtube', { method: 'POST', json });
				notice = `Verified ${result.title} · ${result.videos.toLocaleString()} public videos.`;
			} else {
				saved = await api<YouTubeSettingsView>('/api/site/youtube', { method: 'PUT', json });
				handle = saved.channelHandle;
				slug = saved.routeSlug;
				enabled = saved.enabled;
				key = '';
				dirty = removeKey = false;
				onSaved?.(saved);
				notice = enabled ? 'YouTube settings saved. Refresh the public site to see your changes.' : 'YouTube disabled. Channel settings retained.';
			}
		} catch (err) {
			failure = err instanceof Error ? err.message : 'Could not reach the CMS. Please try again.';
		} finally {
			busy = testing = false;
		}
	}
</script>

<section class="rounded-xl border border-border bg-surface text-text" aria-labelledby="youtube-config-title">
	<div class="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4 sm:p-5">
		<div class="flex min-w-0 items-center gap-3">
			<Video size={20} class="shrink-0 text-accent" aria-hidden="true" />
			<div class="min-w-0">
				<h2 id="youtube-config-title" class="text-base font-semibold">YouTube</h2>
				<p class="text-xs wrap-anywhere text-muted">{!saved.enabled ? 'Disabled' : saved.channelHandle || 'Set up your channel'}</p>
			</div>
		</div>
		{#if live && canManage}
			<a href={siteUrl.replace(/\/+$/, '') + '/' + saved.routeSlug} target="_blank" rel="noopener noreferrer" class={secondary}>
				View /{saved.routeSlug} <ExternalLink size={13} aria-hidden="true" />
			</a>
		{/if}
	</div>
	{#if !canManage}
		<p class="p-5 text-sm text-muted">Sign in as the configured site publisher to manage the public channel.</p>
	{:else}
		<form onsubmit={(event) => { event.preventDefault(); void submit(false); }}>
			<fieldset disabled={busy} class="min-w-0 space-y-5 p-4 sm:p-5">
				<div class="flex items-center justify-between gap-4">
					<div>
						<h3 class="text-sm font-medium">Show videos on the site</h3>
						<p class="mt-1 text-xs text-muted">Controls the Videos navigation link and the standard homepage feed.</p>
					</div>
					<Switch id="yt-enabled" disabled={busy} ariaLabel="Enable YouTube integration" bind:checked={() => enabled, (value) => { enabled = value; changed(); }} />
				</div>
				<div class="grid gap-4 sm:grid-cols-2">
					<div class="space-y-1.5">
						<label class={labelClass} for="yt-handle">Channel handle or YouTube URL</label>
						<input id="yt-handle" class={inputClass} required={enabled} maxlength="120" placeholder="@handle" bind:value={() => handle, (v) => { handle = v; changed(); }} />
					</div>
					<div class="space-y-1.5">
						<label class={labelClass} for="yt-route-slug">Videos page path</label>
						<div class="flex items-center rounded-lg border border-border px-3 focus-within:border-accent">
							<span class="text-sm text-muted">/</span>
							<input id="yt-route-slug" class="min-w-0 flex-1 bg-transparent py-2 pl-1 text-sm outline-none" required maxlength="50" placeholder="videos" bind:value={() => slug, (v) => { slug = v; changed(); }} />
						</div>
					</div>
				</div>
				<div class="space-y-2">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<label class={labelClass} for="yt-api-key">YouTube Data API v3 key</label>
						<span class="text-xs text-muted">{source}</span>
					</div>
					<input id="yt-api-key" type="password" autocomplete="off" class={monoInputClass} maxlength="300" disabled={removeKey}
						placeholder={removeKey ? 'Key will be removed on save' : hasKey ? 'Leave blank to keep the current key' : 'Enter API key'}
						bind:value={() => key, (v) => { key = v; changed(); }} />
					{#if saved.hasApiKey}
						<button type="button" class="cursor-pointer text-xs font-medium underline underline-offset-4" onclick={() => { removeKey = !removeKey; key = ''; changed(); }}>
							{removeKey ? 'Undo removal' : 'Remove saved key on save'}
						</button>
					{/if}
					<p class="text-xs leading-relaxed text-muted">A key is required to load videos. The CMS key takes priority over the deployment key. Testing checks the channel without saving changes.</p>
				</div>
				{#if failure}<p role="alert" class="text-sm text-red-600 dark:text-red-400">{failure}</p>{/if}
				{#if notice}<p role="status" class="text-sm text-text">{notice}</p>{/if}
			</fieldset>
			<div class="flex flex-wrap items-center justify-end gap-2 border-t border-border p-4">
				{#if dirty}<span class="mr-auto text-xs text-muted">Unsaved changes</span>{/if}
				<button type="button" class={secondary} disabled={busy || !handle.trim() || !hasKey} onclick={() => void submit(true)}>{testing ? 'Testing…' : 'Test connection'}</button>
				<button type="submit" class="cursor-pointer rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-white disabled:cursor-default disabled:opacity-50" disabled={busy || !dirty}>
					{busy && !testing ? 'Saving…' : 'Save YouTube settings'}
				</button>
			</div>
		</form>
	{/if}
</section>
