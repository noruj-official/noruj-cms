<script lang="ts">
	import { Sparkles } from '@lucide/svelte';
	import { api } from '#lib/api.js';
	import Switch from '#lib/components/ui/Switch.svelte';
	import { untrack } from 'svelte';
	import type { PageData } from './$types';

	let { ai, aiCaps }: { ai: PageData['ai']; aiCaps: PageData['aiCaps'] } = $props();

	const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

	let aiProvider = $state(untrack(() => ai.provider));
	let aiModel = $state(untrack(() => ai.model));
	let aiBaseUrl = $state(untrack(() => ai.baseUrl));
	let aiApiKey = $state('');
	let aiHasApiKey = $state(untrack(() => ai.hasApiKey));
	let aiClearApiKey = $state(false);
	let aiSystemPrompt = $state(untrack(() => ai.systemPrompt));
	let aiTemperature = $state(untrack(() => ai.temperature));
	let aiRagEnabled = $state(untrack(() => ai.ragEnabled));
	let aiRagTopK = $state(untrack(() => ai.ragTopK));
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
</script>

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
					{#if aiCaps.devMockAvailable}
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
						Server fallback (<code class="font-mono">OPENROUTER_API_KEY</code>): {aiCaps.openrouterConfigured ? 'configured' : 'not set'}. Saved UI keys are never returned in plaintext.
					</p>
				{/if}
			</div>
		{/if}

		{#if aiProvider === 'workers_ai'}
			<p class="text-xs text-muted">
				Workers AI binding: {aiCaps.workersAiConfigured ? 'configured' : 'not bound (configure AI binding in cloudflare.config.ts)'}.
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
