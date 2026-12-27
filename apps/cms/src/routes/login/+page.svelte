<script lang="ts">
	import { AlertCircle, Database, FileText, Globe, Sparkles, Terminal } from '@lucide/svelte';
	import { onMount } from 'svelte';
	import { authClient } from '#lib/auth-client.js';
	import BrandMark from '#lib/components/BrandMark.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let email = $state('');
	let password = $state('');
	let busy = $state(false);
	let ready = $state(false);
	onMount(() => (ready = true));
	let message = $state<string | null>(null);

	const dev = $derived(data.dev);
	const errorText = $derived(data.error ? 'That Google account is not allowed to use this workspace.' : null);

	function safeNextUrl(): string {
		if (typeof window === 'undefined') return '/';
		const next = new URLSearchParams(window.location.search).get('next') ?? '';
		return next.startsWith('/') && !next.startsWith('//') ? next : '/';
	}

	async function google() {
		busy = true;
		await authClient.signIn.social({
			provider: 'google',
			callbackURL: safeNextUrl(),
			errorCallbackURL: '/login?error=denied'
		});
		busy = false;
	}

	async function devSignIn(address: string, pass: string) {
		busy = true;
		message = null;
		const next = safeNextUrl();
		const signedIn = await authClient.signIn.email({ email: address, password: pass });
		if (!signedIn.error) return void (window.location.href = next);
		const signedUp = await authClient.signUp.email({ email: address, password: pass, name: address.split('@')[0] ?? 'dev' });
		if (!signedUp.error) return void (window.location.href = next);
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

<main class="grid min-h-screen bg-bg p-3 text-text lg:grid-cols-2 lg:gap-4 lg:p-4">
	<!-- Left editorial showcase panel (inspired by clean studio split-screen auth) -->
	<section
		class="studio-dot-grid relative hidden flex-col justify-between overflow-hidden rounded-3xl border border-white/10 bg-[#111112] p-10 text-[#f3f2ee] lg:flex"
		aria-hidden="true"
	>
		<div class="flex items-center gap-2.5">
			<BrandMark size={28} variant="f" tone="accent" class="rounded-[8px]" />
			<span class="text-sm font-semibold tracking-tight text-white">{data.appName}</span>
		</div>

		<!-- Stylized workspace capability cards -->
		<div class="relative mx-auto my-auto w-full max-w-md space-y-4">
			<div class="rounded-2xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur-sm">
				<div class="flex items-center justify-between">
					<span class="inline-flex items-center gap-2 text-xs font-medium text-white/80">
						<FileText size={14} class="text-[var(--accent)]" />
						Docs &amp; Build Logs
					</span>
					<span class="rounded-full bg-[var(--accent)]/18 px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">Live CMS</span>
				</div>
				<p class="mt-2 font-serif text-xl tracking-tight text-white">Write once, publish everywhere.</p>
				<div class="mt-3 space-y-1.5">
					<div class="h-1.5 w-4/5 rounded-full bg-white/12"></div>
					<div class="h-1.5 w-3/5 rounded-full bg-white/8"></div>
				</div>
			</div>

			<div class="ml-8 rounded-2xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur-sm">
				<div class="flex items-center gap-2 text-xs font-medium text-white/80">
					<Database size={14} class="text-[var(--accent)]" />
					Projects &amp; Roadmaps
				</div>
				<div class="mt-3 grid grid-cols-3 gap-2">
					<div class="rounded-lg border border-white/8 bg-white/[0.04] px-2.5 py-2 text-[10px] text-white/70">Backlog</div>
					<div class="rounded-lg border border-[var(--accent)]/35 bg-[var(--accent)]/10 px-2.5 py-2 text-[10px] font-medium text-white">In Progress</div>
					<div class="rounded-lg border border-white/8 bg-white/[0.04] px-2.5 py-2 text-[10px] text-white/70">Shipped</div>
				</div>
			</div>

			<div class="mr-8 flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 backdrop-blur-sm">
				<span class="inline-flex items-center gap-2 text-xs font-medium text-white/85">
					<Globe size={14} class="text-[var(--accent)]" />
					Custom Dual-Domain Ready
				</span>
				<Sparkles size={14} class="text-white/40" />
			</div>
		</div>

		<div>
			<h2 class="font-serif text-3xl leading-tight tracking-tight text-white">Think, build, publish — faster.</h2>
			<p class="mt-2 max-w-sm text-sm leading-relaxed text-white/60">
				One fast, Cloudflare-native workspace for your docs, boards, media, and public website.
			</p>
			<div class="mt-6 flex items-center gap-5 border-t border-white/10 pt-4 font-mono text-[10px] tracking-[0.12em] text-white/45 uppercase">
				<span class="text-white">Docs</span>
				<span>Projects</span>
				<span>Web</span>
				<span>AI &amp; RAG</span>
			</div>
		</div>
	</section>

	<!-- Right centered authentication column -->
	<section class="flex flex-col items-center justify-center rounded-3xl px-6 py-10">
		<div class="w-full max-w-sm">
			<div class="flex flex-col items-center text-center">
				<BrandMark size={40} variant="f" tone="dark" class="rounded-[12px] shadow-xs" />
				<h1 class="mt-5 text-2xl font-semibold tracking-tight text-text">Welcome to {data.appName}</h1>
				<p class="mt-1.5 text-sm text-muted">Sign in to continue to your docs, projects, and publishing studio.</p>
			</div>

			{#if errorText}
				<p role="alert" class="mt-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/60 dark:text-red-300">
					<AlertCircle size={16} class="mt-0.5 shrink-0" aria-hidden="true" />
					<span>{errorText}</span>
				</p>
			{/if}

			<button
				type="button"
				onclick={google}
				disabled={busy || !ready}
				data-testid="google-signin"
				class="mt-7 flex w-full cursor-pointer items-center justify-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm font-medium text-text shadow-xs transition-all duration-150 hover:border-border-strong hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none active:scale-[0.99] disabled:opacity-60"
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
				<section class="mt-7 rounded-2xl border border-dashed border-amber-500/60 bg-surface-alt/60 p-4" data-testid="dev-login">
					<p class="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-amber-700 uppercase dark:text-amber-400">
						<Terminal size={13} aria-hidden="true" />
						Local development only
					</p>
					<p class="mt-1.5 text-xs text-muted">
						Local password: <code class="rounded-md border border-border bg-surface px-1.5 py-0.5 font-mono text-text" data-testid="dev-password">{dev.password}</code>
					</p>

					<div class="mt-3 space-y-2" data-testid="dev-accounts">
						{#each dev.emails as address (address)}
							<button
								type="button"
								disabled={busy || !ready}
								onclick={() => devSignIn(address, dev.password)}
								class="w-full cursor-pointer rounded-xl border border-border bg-surface px-3 py-2 text-left text-sm text-text transition-colors hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-60"
								data-testid="dev-as"
							>
								Sign in as <span class="font-medium">{address}</span>
							</button>
						{/each}
					</div>

					<form method="post" onsubmit={submit} class="mt-4 space-y-2 border-t border-border pt-4">
						<input name="email" type="email" autocomplete="username" aria-label="Email" bind:value={email} placeholder="email" required class="w-full rounded-xl border-border bg-surface text-text focus:border-border-strong focus:ring-2 focus:ring-accent/20" />
						<input name="password" type="password" autocomplete="current-password" aria-label="Password" bind:value={password} placeholder="password (12+ chars)" required minlength="12" class="w-full rounded-xl border-border bg-surface text-text focus:border-border-strong focus:ring-2 focus:ring-accent/20" />
						<button type="submit" disabled={busy || !ready} class="w-full cursor-pointer rounded-xl bg-text px-3 py-2.5 text-sm font-medium text-bg transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-60">Dev sign in</button>
					</form>
					{#if message}<p role="alert" class="mt-3 flex items-start gap-2 text-sm text-red-700 dark:text-red-400"><AlertCircle size={15} class="mt-0.5 shrink-0" aria-hidden="true" /><span>{message}</span></p>{/if}
				</section>
			{/if}
		</div>
	</section>
</main>
