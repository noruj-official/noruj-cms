<script lang="ts">
	import { Bell, Check, CheckCheck, RefreshCw } from '@lucide/svelte';
	import { Popover } from 'bits-ui';
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	import { focusRing } from './styles.js';

	type NotificationItem = {
		id: string;
		page_id: string | null;
		row_id: string | null;
		kind: string;
		title: string;
		body: string;
		due_at: number | null;
		read_at: number | null;
		emailed_at: number | null;
		created_at: number;
	};

	let {
		isRail = false,
		railUtil = '',
		onOpenChange
	}: {
		isRail?: boolean;
		railUtil?: string;
		onOpenChange?: (open: boolean) => void;
	} = $props();

	let open = $state(false);
	let items = $state<NotificationItem[]>([]);
	let loading = $state(false);
	let errorMsg = $state('');

	$effect(() => {
		onOpenChange?.(open);
	});

	const unreadCount = $derived(items.filter((n) => !n.read_at).length);

	async function refresh() {
		loading = true;
		errorMsg = '';
		try {
			const res = await api<{ notifications: NotificationItem[] }>('/api/notifications');
			items = res.notifications ?? [];
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Could not load notifications';
		} finally {
			loading = false;
		}
	}

	async function markRead(id: string) {
		try {
			const res = await api<{ notifications: NotificationItem[] }>('/api/notifications', {
				method: 'PATCH',
				json: { id }
			});
			items = res.notifications ?? [];
		} catch {
			// keep UI stable on failure
		}
	}

	async function markAllRead() {
		try {
			const res = await api<{ notifications: NotificationItem[] }>('/api/notifications', {
				method: 'PATCH',
				json: { all: true }
			});
			items = res.notifications ?? [];
		} catch {
			// keep UI stable on failure
		}
	}

	function hrefFor(n: NotificationItem): string | null {
		if (!n.page_id) return null;
		return n.row_id ? `/p/${n.page_id}?row=${n.row_id}` : `/p/${n.page_id}`;
	}

	onMount(() => {
		void refresh();
	});
</script>

<Popover.Root
	bind:open
	onOpenChange={(next) => {
		if (next) void refresh();
	}}
>
	<Popover.Trigger
		aria-label="Notifications"
		class={[
			'relative',
			isRail
				? railUtil
				: `grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted transition-colors hover:bg-surface-alt hover:text-text ${focusRing}`
		]}
		data-testid="notifications-open"
	>
		<Bell size={16} aria-hidden="true" />
		{#if unreadCount > 0}
			<span
				class="absolute top-1 right-1 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-accent px-1 text-[9px] font-bold leading-none text-white"
				aria-label="{unreadCount} unread"
			>
				{unreadCount > 9 ? '9+' : unreadCount}
			</span>
		{/if}
	</Popover.Trigger>

	<Popover.Portal>
		<Popover.Content
			side={isRail ? 'right' : 'top'}
			align="start"
			sideOffset={10}
			collisionPadding={12}
			class="z-90 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-border bg-surface text-text shadow-xl outline-none"
		>
			<div class="flex items-center justify-between border-b border-border px-3.5 py-2.5">
				<span class="text-xs font-semibold text-text">Notifications</span>
				<div class="flex items-center gap-1">
					{#if unreadCount > 0}
						<button
							type="button"
							onclick={() => void markAllRead()}
							class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-muted hover:bg-surface-alt hover:text-text"
						>
							<CheckCheck size={12} aria-hidden="true" />
							Mark all read
						</button>
					{/if}
					<button
						type="button"
						disabled={loading}
						aria-label="Refresh notifications"
						onclick={() => void refresh()}
						class="grid h-6 w-6 cursor-pointer place-items-center rounded-md text-muted hover:bg-surface-alt hover:text-text disabled:opacity-50"
					>
						<RefreshCw size={12} class={loading ? 'animate-spin' : ''} aria-hidden="true" />
					</button>
				</div>
			</div>

			{#if errorMsg}
				<p role="alert" class="px-3.5 py-3 text-xs text-red-700 dark:text-red-400">{errorMsg}</p>
			{:else if items.length === 0}
				<p class="px-3.5 py-6 text-center text-xs text-muted">
					No notifications yet. Due reminders and published posts appear here.
				</p>
			{:else}
				<ul class="max-h-72 divide-y divide-border overflow-y-auto">
					{#each items as n (n.id)}
						{const href = $derived(hrefFor(n))}
						<li class={['flex items-start gap-2.5 px-3.5 py-2.5', !n.read_at && 'bg-accent-soft/25']}>
							<div class="min-w-0 flex-1">
								{#if href}
									<a
										{href}
										onclick={() => {
											if (!n.read_at) void markRead(n.id);
											open = false;
										}}
										class="block truncate text-xs font-medium text-text hover:text-accent hover:underline"
									>
										{n.title}
									</a>
								{:else}
									<p class="truncate text-xs font-medium text-text">{n.title}</p>
								{/if}
								{#if n.body}
									<p class="mt-0.5 line-clamp-2 text-[11px] text-muted">{n.body}</p>
								{/if}
								<p class="mt-1 font-mono text-[10px] text-muted">
									{new Date(n.created_at).toLocaleString()}
									{#if n.emailed_at}
										· Emailed
									{/if}
								</p>
							</div>
							{#if !n.read_at}
								<button
									type="button"
									aria-label="Mark read"
									onclick={() => void markRead(n.id)}
									class="mt-0.5 grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-md text-muted hover:bg-surface-alt hover:text-text"
								>
									<Check size={12} aria-hidden="true" />
								</button>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}

			<div class="border-t border-border bg-bg/40 px-3.5 py-2 text-[11px] text-muted">
				Email alerts via <a href="/web/integrations" onclick={() => (open = false)} class="font-medium text-accent hover:underline">Resend Integration</a>
			</div>
		</Popover.Content>
	</Popover.Portal>
</Popover.Root>
