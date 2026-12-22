<script lang="ts">
	import { onMount } from 'svelte';
	import { authClient } from '#lib/auth-client.js';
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

<main class="grid min-h-screen place-items-center bg-neutral-50 p-6 dark:bg-neutral-950">
	<div class="w-full max-w-sm rounded-2xl border border-neutral-200 bg-white p-8 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
		<h1 class="text-2xl font-semibold tracking-tight">{data.appName}</h1>
		<p class="mt-1 text-sm text-neutral-500 dark:text-neutral-400">Your personal workspace. Sign in to continue.</p>

		{#if errorText}
			<p role="alert" class="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{errorText}</p>
		{/if}

		<button
			type="button"
			onclick={google}
			disabled={busy || !ready}
			data-testid="google-signin"
			class="mt-6 flex w-full items-center justify-center gap-3 rounded-lg border border-neutral-300 bg-white px-4 py-2.5 text-sm font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-60 dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700"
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
			<section class="mt-6 rounded-lg border border-dashed border-amber-500/60 p-4" data-testid="dev-login">
				<p class="text-xs font-semibold tracking-wide text-amber-700 uppercase dark:text-amber-400">Local development only</p>
				<p class="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
					Local password: <code class="rounded bg-neutral-100 px-1 py-0.5 text-neutral-900 dark:bg-neutral-800 dark:text-neutral-100" data-testid="dev-password">{dev.password}</code>
				</p>

				<div class="mt-3 space-y-2" data-testid="dev-accounts">
					{#each dev.emails as address (address)}
						<button
							type="button"
							disabled={busy || !ready}
							onclick={() => devSignIn(address, dev.password)}
							class="w-full rounded-md border border-neutral-300 px-3 py-2 text-left text-sm hover:bg-neutral-100 disabled:opacity-60 dark:border-neutral-600 dark:hover:bg-neutral-800"
							data-testid="dev-as"
						>
							Sign in as <span class="font-medium">{address}</span>
						</button>
					{/each}
				</div>

				<form method="post" onsubmit={submit} class="mt-4 space-y-2 border-t border-neutral-200 pt-4 dark:border-neutral-700">
					<input name="email" type="email" autocomplete="username" aria-label="Email" bind:value={email} placeholder="email" required class="w-full rounded-md" />
					<input name="password" type="password" autocomplete="current-password" aria-label="Password" bind:value={password} placeholder="password (12+ chars)" required minlength="12" class="w-full rounded-md" />
					<button type="submit" disabled={busy || !ready} class="w-full rounded-md bg-neutral-900 px-3 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-60 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200">Dev sign in</button>
				</form>
				{#if message}<p role="alert" class="mt-3 text-sm text-red-600 dark:text-red-400">{message}</p>{/if}
			</section>
		{/if}
	</div>
</main>
