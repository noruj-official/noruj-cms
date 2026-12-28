<script lang="ts">
	import Check from "@lucide/svelte/icons/check";
	import Loader2 from "@lucide/svelte/icons/loader-2";
	import Send from "@lucide/svelte/icons/send";

	let { author = "us", turnstileSiteKey = "" }: { author?: string; turnstileSiteKey?: string } = $props();

	let name = $state("");
	let email = $state("");
	let topic = $state<"general" | "collaboration" | "project" | "youtube">("general");
	let message = $state("");
	let website = $state(""); // honeypot
	let turnstileToken = $state("");
	let submitting = $state(false);
	let sent = $state(false);
	let errorMsg = $state("");

	function attachTurnstileCallbacks(_node: HTMLElement) {
		if (typeof window === "undefined") return;
		const w = window as typeof window & {
			onTurnstileSuccess?: (token: string) => void;
			onTurnstileExpired?: () => void;
		};
		const prevSuccess = w.onTurnstileSuccess;
		const prevExpired = w.onTurnstileExpired;
		w.onTurnstileSuccess = (token: string) => {
			turnstileToken = token;
		};
		w.onTurnstileExpired = () => {
			turnstileToken = "";
		};
		return () => {
			if (prevSuccess !== undefined) w.onTurnstileSuccess = prevSuccess;
			else delete w.onTurnstileSuccess;
			if (prevExpired !== undefined) w.onTurnstileExpired = prevExpired;
			else delete w.onTurnstileExpired;
		};
	}

	async function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		if (submitting) return;
		errorMsg = "";
		sent = false;
		submitting = true;
		try {
			const form = e.currentTarget as HTMLFormElement | null;
			let resolvedTurnstileToken = turnstileToken;
			if (!resolvedTurnstileToken && form) {
				const input = form.querySelector<HTMLInputElement>('input[name="cf-turnstile-response"]');
				if (input?.value) resolvedTurnstileToken = input.value;
			}
			const res = await fetch("/api/contact", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					name,
					email,
					topic,
					message,
					website,
					turnstileToken: resolvedTurnstileToken,
				}),
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => null)) as { message?: string } | null;
				errorMsg = data?.message || "Could not send your message. Please try again.";
				return;
			}
			sent = true;
			name = "";
			email = "";
			topic = "general";
			message = "";
			website = "";
			turnstileToken = "";
		} catch {
			errorMsg = "Network error while sending message. Please try again.";
		} finally {
			submitting = false;
		}
	}
</script>

<form class="contact-card contact-form" onsubmit={handleSubmit}>
	<div style="display: grid; gap: 0.25rem;">
		<h3 style="margin: 0;">Send a message to {author}</h3>
		<p style="margin: 0; font-size: 0.875rem; color: var(--muted);">
			Messages go straight into the inbox.
		</p>
	</div>

	{#if sent}
		<div class="contact-status" role="status">
			<Check size={16} aria-hidden="true" />
			<span>Thanks! Your message has been sent.</span>
		</div>
	{/if}

	{#if errorMsg}
		<div class="contact-error" role="alert">
			{errorMsg}
		</div>
	{/if}

	<!-- Honeypot field for bots -->
	<div style="position: absolute; left: -9999px; width: 1px; height: 1px; overflow: hidden;" aria-hidden="true">
		<label for="contact-website">Website</label>
		<input id="contact-website" type="text" tabindex="-1" autocomplete="off" bind:value={website} />
	</div>

	<div class="contact-grid">
		<label class="contact-field">
			<span>Name</span>
			<input type="text" required maxlength="120" bind:value={name} placeholder="Your name" />
		</label>
		<label class="contact-field">
			<span>Email</span>
			<input type="email" required maxlength="200" bind:value={email} placeholder="you@example.com" />
		</label>
	</div>

	<label class="contact-field">
		<span>Topic</span>
		<select bind:value={topic}>
			<option value="general">General inquiry</option>
			<option value="collaboration">Collaboration</option>
			<option value="project">Project question</option>
			<option value="youtube">Video / channel</option>
		</select>
	</label>

	<label class="contact-field">
		<span>Message</span>
		<textarea
			rows="4"
			required
			minlength="10"
			maxlength="3000"
			bind:value={message}
			placeholder="Write your message (at least 10 characters)…"
		></textarea>
	</label>

	{#if turnstileSiteKey}
		<div
			class="cf-turnstile"
			data-sitekey={turnstileSiteKey}
			data-callback="onTurnstileSuccess"
			data-expired-callback="onTurnstileExpired"
			{@attach attachTurnstileCallbacks}
		></div>
	{/if}

	<div>
		<button type="submit" class="btn btn-primary" disabled={submitting}>
			{#if submitting}
				<Loader2 size={15} class="spin" aria-hidden="true" />
				Sending…
			{:else}
				Send message <Send size={14} aria-hidden="true" />
			{/if}
		</button>
	</div>
</form>

<style>
	.contact-form {
		display: grid;
		gap: 0.9rem;
		position: relative;
	}
	.contact-grid {
		display: grid;
		gap: 0.85rem;
		grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
	}
	.contact-field {
		display: grid;
		gap: 0.35rem;
		font-size: 0.82rem;
		font-weight: 500;
		color: var(--muted);
	}
	.contact-field input,
	.contact-field select,
	.contact-field textarea {
		width: 100%;
		border: 1px solid var(--border);
		border-radius: 0.6rem;
		background: var(--surface, var(--bg));
		color: var(--text);
		padding: 0.6rem 0.75rem;
		font: inherit;
		font-size: 0.9rem;
		font-weight: 400;
	}
	.contact-field input:focus,
	.contact-field select:focus,
	.contact-field textarea:focus {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
	.contact-status {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		border-radius: 0.6rem;
		padding: 0.6rem 0.8rem;
		font-size: 0.875rem;
		background: color-mix(in srgb, #16a34a 14%, transparent);
		color: #15803d;
	}
	.contact-error {
		border-radius: 0.6rem;
		padding: 0.6rem 0.8rem;
		font-size: 0.875rem;
		background: color-mix(in srgb, #dc2626 14%, transparent);
		color: #b91c1c;
	}
	:global(.spin) {
		animation: contact-spin 1s linear infinite;
	}
	@keyframes contact-spin {
		to {
			transform: rotate(360deg);
		}
	}
</style>
