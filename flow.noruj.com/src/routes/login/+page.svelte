<script lang="ts">
	import { AlertCircle, Terminal } from '@lucide/svelte';
	import { onMount } from 'svelte';
	import { authClient } from '#lib/auth-client.js';
	import BrandMark from '#lib/components/BrandMark.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let email = $state('');
	let password = $state('');
	let busy = $state(false);
	// Buttons stay disabled until the page is interactive, so an early click can't silently do nothing.
	let ready = $state(false);
	onMount(() => (ready = true));
	let message = $state<string | null>(null);

	const dev = $derived(data.dev);
	const errorText = $derived(data.error ? 'That Google account is not allowed to use this workspace.' : null);

	async function google() {
		busy = true;
		await authClient.signIn.social({ provider: 'google', callbackURL: '/', errorCallbackURL: '/login?error=denied' });
		busy = false;
	}

	// Local development only (the server sends `dev` only when DEV_AUTH is on and the URL is localhost).
	// Signs in; if there is no such account yet, creates it (allow-listed addresses only) and signs in.
	async function devSignIn(address: string, pass: string) {
		busy = true;
		message = null;
		const signedIn = await authClient.signIn.email({ email: address, password: pass });
		if (!signedIn.error) return void (window.location.href = '/');
		const signedUp = await authClient.signUp.email({ email: address, password: pass, name: address.split('@')[0] ?? 'dev' });
		if (!signedUp.error) return void (window.location.href = '/');
		busy = false;
		message = /already exists/i.test(signedUp.error.message ?? '')
			? 'That account already exists with a different password. Use the local password shown above.'
			: (signedUp.error.message ?? 'Sign-in failed');
	}
	const submit = (e: SubmitEvent) => {
		e.preventDefault();
		void devSignIn(email, password);
	};
</script>

<svelte:head><title>Sign in · {data.appName}</title></svelte:head>

<main class="studio-dot-grid grid min-h-screen place-items-center bg-bg p-6 text-text">
	<div class="studio-popover w-full max-w-sm rounded-2xl border border-border p-8">
		<div class="flex items-center gap-3">
			<BrandMark size={38} class="rounded-[10px] shadow-xs" />
			<div class="min-w-0">
				<h1 class="truncate text-xl font-semibold tracking-tight text-text">{data.appName}</h1>
				<p class="text-xs text-muted">Your personal workspace</p>
			</div>
		</div>
		<p class="mt-4 text-sm text-muted">Sign in to continue to your docs, boards, and databases.</p>

		{#if errorText}
			<p role="alert" class="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/60 dark:text-red-300">
				<AlertCircle size={16} class="mt-0.5 shrink-0" aria-hidden="true" />
				<span>{errorText}</span>
			</p>
		{/if}

		<button
			type="button"
			onclick={google}
			disabled={busy || !ready}
			data-testid="google-signin"
			class="mt-6 flex w-full cursor-pointer items-center justify-center gap-3 rounded-lg border border-border bg-surface px-4 py-2.5 text-sm font-medium text-text shadow-xs transition-colors hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-60"
		>
			<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
				<path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
				<path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z" />
				<path fill="#FBBC05" d="M3.97 10.72A5.41 5.41 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.82.96 4.05l3.01-2.33z" />
				<path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
			</svg>
			Continue with Google
		</button>

		{#if dev}
			<section class="mt-6 rounded-xl border border-dashed border-amber-500/60 bg-surface-alt/60 p-4" data-testid="dev-login">
				<p class="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-amber-700 uppercase dark:text-amber-400">
					<Terminal size={13} aria-hidden="true" />
					Local development only
				</p>
				<p class="mt-1.5 text-xs text-muted">
					Local password: <code class="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-text" data-testid="dev-password">{dev.password}</code>
				</p>

				<div class="mt-3 space-y-2" data-testid="dev-accounts">
					{#each dev.emails as address (address)}
						<button
							type="button"
							disabled={busy || !ready}
							onclick={() => devSignIn(address, dev.password)}
							class="w-full cursor-pointer rounded-md border border-border bg-surface px-3 py-2 text-left text-sm text-text transition-colors hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-60"
							data-testid="dev-as"
						>
							Sign in as <span class="font-medium">{address}</span>
						</button>
					{/each}
				</div>

				<form method="post" onsubmit={submit} class="mt-4 space-y-2 border-t border-border pt-4">
					<input name="email" type="email" autocomplete="username" aria-label="Email" bind:value={email} placeholder="email" required class="w-full rounded-lg border-border bg-surface text-text focus:border-border-strong focus:ring-2 focus:ring-accent/20" />
					<input name="password" type="password" autocomplete="current-password" aria-label="Password" bind:value={password} placeholder="password (12+ chars)" required minlength="12" class="w-full rounded-lg border-border bg-surface text-text focus:border-border-strong focus:ring-2 focus:ring-accent/20" />
					<button type="submit" disabled={busy || !ready} class="w-full cursor-pointer rounded-lg bg-text px-3 py-2 text-sm font-medium text-bg transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-60">Dev sign in</button>
				</form>
				{#if message}<p role="alert" class="mt-3 flex items-start gap-2 text-sm text-red-700 dark:text-red-400"><AlertCircle size={15} class="mt-0.5 shrink-0" aria-hidden="true" /><span>{message}</span></p>{/if}
			</section>
		{/if}
	</div>
</main>
