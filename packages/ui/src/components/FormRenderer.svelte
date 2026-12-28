<script lang="ts">
	import { Check, Loader2, Send, Star } from '@lucide/svelte';
	import { sanitizeBlockUrl } from '../blocks.js';
	import {
		DISPLAY_ONLY_FIELD_TYPES,
		evaluateFieldCondition,
		type FormField,
		type PublicFormDefinition
	} from '../forms.js';

	interface Props {
		form?: PublicFormDefinition | null;
		formSlug?: string;
		heading?: string;
		subheading?: string;
		layout?: 'card' | 'stacked' | 'split';
		submitLabelOverride?: string;
		previewMode?: boolean;
		endpointBase?: string;
	}

	let {
		form = null,
		formSlug = '',
		heading = '',
		subheading = '',
		layout = 'card',
		submitLabelOverride = '',
		previewMode = false,
		endpointBase = '/api/forms'
	}: Props = $props();

	let loadedForm = $state<PublicFormDefinition | null>(null);
	let fetchedSlug = '';
	let loading = $state(false);
	let loadError = $state('');

	const activeForm = $derived(form ?? loadedForm);
	const resolvedSlug = $derived((form?.slug || formSlug || '').trim());

	let values = $state<Record<string, unknown>>({});
	let honeypot = $state('');
	let startedAt = $state(Date.now());
	let turnstileToken = $state('');
	let submitting = $state(false);
	let sent = $state(false);
	let errorMsg = $state('');
	let fieldErrors = $state<Record<string, string>>({});

	function buildInitialValues(fields: FormField[]): Record<string, unknown> {
		const init: Record<string, unknown> = {};
		for (const f of fields) {
			if (DISPLAY_ONLY_FIELD_TYPES.has(f.type)) continue;
			if (f.defaultValue !== undefined) {
				init[f.name] = f.type === 'checkbox_group' && Array.isArray(f.defaultValue)
					? [...f.defaultValue]
					: f.defaultValue;
			} else if (f.type === 'checkbox' || f.type === 'switch' || f.type === 'consent') {
				init[f.name] = false;
			} else if (f.type === 'checkbox_group') {
				init[f.name] = [];
			} else if (f.type === 'rating') {
				init[f.name] = 0;
			} else {
				init[f.name] = '';
			}
		}
		return init;
	}

	$effect(() => {
		if (activeForm) {
			values = buildInitialValues(activeForm.fields);
			startedAt = Date.now();
		}
	});

	$effect(() => {
		if (form || !formSlug || previewMode) {
			loading = false;
			return;
		}
		if (fetchedSlug === formSlug) {
			loading = false;
			return;
		}
		fetchedSlug = formSlug;
		let cancelled = false;
		loading = true;
		loadError = '';
		fetch(`${endpointBase}/${encodeURIComponent(formSlug)}`)
			.then(async (res) => {
				if (!res.ok) throw new Error('Form not available.');
				const data = (await res.json()) as { form?: PublicFormDefinition };
				if (!cancelled && data.form) {
					loadedForm = data.form;
					loading = false;
				}
			})
			.catch(() => {
				if (!cancelled) {
					fetchedSlug = '';
					loadError = 'This form is currently unavailable.';
					loading = false;
				}
			});
		return () => {
			cancelled = true;
		};
	});

	const visibleFields = $derived(
		activeForm ? activeForm.fields.filter((f) => evaluateFieldCondition(f, values)) : []
	);

	function toggleGroupValue(fieldName: string, optionValue: string) {
		const current = Array.isArray(values[fieldName]) ? (values[fieldName] as string[]) : [];
		if (current.includes(optionValue)) {
			values[fieldName] = current.filter((v) => v !== optionValue);
		} else {
			values[fieldName] = [...current, optionValue];
		}
	}

	function attachTurnstileCallbacks(_node: HTMLElement) {
		if (typeof window === 'undefined') return;
		const w = window as typeof window & {
			onNorujTurnstileSuccess?: (token: string) => void;
			onNorujTurnstileExpired?: () => void;
		};
		const prevSuccess = w.onNorujTurnstileSuccess;
		const prevExpired = w.onNorujTurnstileExpired;
		w.onNorujTurnstileSuccess = (token: string) => {
			turnstileToken = token;
		};
		w.onNorujTurnstileExpired = () => {
			turnstileToken = '';
		};
		return () => {
			if (prevSuccess !== undefined) w.onNorujTurnstileSuccess = prevSuccess;
			else delete w.onNorujTurnstileSuccess;
			if (prevExpired !== undefined) w.onNorujTurnstileExpired = prevExpired;
			else delete w.onNorujTurnstileExpired;
		};
	}

	async function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		if (submitting || !activeForm) return;
		errorMsg = '';
		fieldErrors = {};
		sent = false;

		if (previewMode) {
			sent = true;
			return;
		}

		submitting = true;
		try {
			const formEl = e.currentTarget as HTMLFormElement | null;
			let resolvedToken = turnstileToken;
			if (!resolvedToken && formEl) {
				const input = formEl.querySelector<HTMLInputElement>('input[name="cf-turnstile-response"]');
				if (input?.value) resolvedToken = input.value;
			}

			const payload: Record<string, unknown> = {
				data: values,
				_honeypot: honeypot,
				_startedAt: startedAt,
				turnstileToken: resolvedToken,
				sourcePath: typeof window !== 'undefined' ? window.location.pathname : ''
			};

			const res = await fetch(`${endpointBase}/${encodeURIComponent(resolvedSlug)}`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(payload)
			});

			const body = (await res.json().catch(() => null)) as {
				ok?: boolean;
				message?: string;
				redirectUrl?: string;
				fieldErrors?: Record<string, string>;
			} | null;

			if (!res.ok) {
				if (body?.fieldErrors) fieldErrors = body.fieldErrors;
				errorMsg = body?.message || 'Could not submit form. Please check your entries and try again.';
				return;
			}

			const safeRedirect = sanitizeBlockUrl(body?.redirectUrl || activeForm.redirectUrl);
			if (safeRedirect && typeof window !== 'undefined') {
				window.location.assign(safeRedirect);
				return;
			}

			sent = true;
			values = buildInitialValues(activeForm.fields);
			honeypot = '';
			turnstileToken = '';
			startedAt = Date.now();
		} catch {
			errorMsg = 'Network error while submitting. Please try again.';
		} finally {
			submitting = false;
		}
	}

	const displayHeading = $derived(heading || activeForm?.title || '');
	const displaySubheading = $derived(subheading || activeForm?.description || '');
	const submitText = $derived(submitLabelOverride || activeForm?.submitLabel || 'Submit');

	function fieldSpanStyle(width?: FormField['width']): string {
		if (width === 'half') return 'grid-column: span 3 / span 3;';
		if (width === 'third') return 'grid-column: span 2 / span 2;';
		return 'grid-column: span 6 / span 6;';
	}
</script>

<div class={['noruj-form-wrap', `noruj-form--${layout}`]}>
	{#if layout === 'split' && (displayHeading || displaySubheading)}
		<div class="noruj-form-aside">
			{#if displayHeading}
				<h2 class="noruj-form-heading">{displayHeading}</h2>
			{/if}
			{#if displaySubheading}
				<p class="noruj-form-subheading">{displaySubheading}</p>
			{/if}
		</div>
	{/if}

	<div class="noruj-form-surface">
		{#if layout !== 'split' && (displayHeading || displaySubheading)}
			<div class="noruj-form-header">
				{#if displayHeading}
					<h3 class="noruj-form-heading">{displayHeading}</h3>
				{/if}
				{#if displaySubheading}
					<p class="noruj-form-subheading">{displaySubheading}</p>
				{/if}
			</div>
		{/if}

		{#if loading}
			<p class="noruj-form-muted">Loading form…</p>
		{:else if loadError || !activeForm}
			<p class="noruj-form-muted">
				{loadError || (previewMode ? `Select or create a form with slug "${resolvedSlug || 'contact'}".` : 'Form not found.')}
			</p>
		{:else if !activeForm.accepting && !previewMode}
			<div class="noruj-form-closed" role="status">
				{activeForm.closedMessage}
			</div>
		{:else}
			<form class="noruj-form-body" onsubmit={handleSubmit} novalidate>
				{#if sent}
					<div class="noruj-form-status" role="status">
						<Check size={16} aria-hidden="true" />
						<span>{previewMode ? 'Preview submitted (no data saved).' : activeForm.successMessage}</span>
					</div>
				{/if}

				{#if errorMsg}
					<div class="noruj-form-error" role="alert">{errorMsg}</div>
				{/if}

				{#if activeForm.honeypotEnabled}
					<div class="noruj-hp" aria-hidden="true">
						<label for="nf-hp-{resolvedSlug}">Leave this empty</label>
						<input
							id="nf-hp-{resolvedSlug}"
							type="text"
							tabindex="-1"
							autocomplete="off"
							bind:value={honeypot}
						/>
					</div>
				{/if}

				<div class="noruj-form-grid">
					{#each visibleFields as field (field.id)}
						{const err = $derived(fieldErrors[field.name])}
						{const fieldId = $derived(`nf-${resolvedSlug}-${field.name}`)}

						{#if field.type === 'hidden'}
							<input type="hidden" name={field.name} value={String(values[field.name] ?? '')} />
						{:else if field.type === 'heading'}
							<div class="noruj-form-section-head" style="grid-column: span 6 / span 6;">
								<h4>{field.label}</h4>
								{#if field.helpText}<p>{field.helpText}</p>{/if}
							</div>
						{:else if field.type === 'divider'}
							<hr class="noruj-form-divider" style="grid-column: span 6 / span 6;" />
						{:else}
							<div class="noruj-field-cell" style={fieldSpanStyle(field.width)}>
								{#if field.type === 'checkbox' || field.type === 'switch' || field.type === 'consent'}
									<label class="noruj-check-row" for={fieldId}>
										<input
											id={fieldId}
											name={field.name}
											type="checkbox"
											checked={Boolean(values[field.name])}
											onchange={(e) => (values[field.name] = (e.currentTarget as HTMLInputElement).checked)}
											required={field.validation?.required}
											aria-invalid={err ? 'true' : undefined}
										/>
										<span>
											{field.label}
											{#if field.type === 'consent' && field.consentHref}
												<a href={sanitizeBlockUrl(field.consentHref)} target="_blank" rel="noopener noreferrer" class="noruj-inline-link">Learn more</a>
											{/if}
											{#if field.validation?.required}<span class="noruj-req" aria-hidden="true">*</span>{/if}
										</span>
									</label>
								{:else}
									<label class="noruj-label" for={fieldId}>
										{field.label}
										{#if field.validation?.required}<span class="noruj-req" aria-hidden="true">*</span>{/if}
									</label>

									{#if field.type === 'textarea'}
										<textarea
											id={fieldId}
											name={field.name}
											rows="4"
											placeholder={field.placeholder ?? ''}
											value={String(values[field.name] ?? '')}
											oninput={(e) => (values[field.name] = (e.currentTarget as HTMLTextAreaElement).value)}
											required={field.validation?.required}
											minlength={field.validation?.minLength}
											maxlength={field.validation?.maxLength}
											aria-invalid={err ? 'true' : undefined}
										></textarea>
									{:else if field.type === 'select'}
										<select
											id={fieldId}
											name={field.name}
											value={String(values[field.name] ?? '')}
											onchange={(e) => (values[field.name] = (e.currentTarget as HTMLSelectElement).value)}
											required={field.validation?.required}
											aria-invalid={err ? 'true' : undefined}
										>
											<option value="">{field.placeholder || 'Select an option…'}</option>
											{#each field.options ?? [] as opt (opt.value)}
												<option value={opt.value}>{opt.label}</option>
											{/each}
										</select>
									{:else if field.type === 'radio'}
										<div class="noruj-choice-list" role="radiogroup" aria-label={field.label}>
											{#each field.options ?? [] as opt (opt.value)}
												<label class="noruj-check-row">
													<input
														type="radio"
														name={field.name}
														value={opt.value}
														checked={String(values[field.name] ?? '') === opt.value}
														onchange={() => (values[field.name] = opt.value)}
													/>
													<span>{opt.label}</span>
												</label>
											{/each}
										</div>
									{:else if field.type === 'checkbox_group'}
										<div class="noruj-choice-list">
											{#each field.options ?? [] as opt (opt.value)}
												{const checked = $derived(Array.isArray(values[field.name]) && (values[field.name] as string[]).includes(opt.value))}
												<label class="noruj-check-row">
													<input
														type="checkbox"
														name="{field.name}[]"
														value={opt.value}
														{checked}
														onchange={() => toggleGroupValue(field.name, opt.value)}
													/>
													<span>{opt.label}</span>
												</label>
											{/each}
										</div>
									{:else if field.type === 'rating'}
										{const currentRating = $derived(Number(values[field.name] ?? 0))}
										<div class="noruj-rating-row" role="radiogroup" aria-label={field.label}>
											{#each [1, 2, 3, 4, 5] as star (star)}
												<button
													type="button"
													class={['noruj-star-btn', { active: currentRating >= star }]}
													aria-label="{star} star{star > 1 ? 's' : ''}"
													aria-pressed={currentRating === star}
													onclick={() => (values[field.name] = star)}
												>
													<Star size={18} fill={currentRating >= star ? 'currentColor' : 'none'} aria-hidden="true" />
												</button>
											{/each}
										</div>
									{:else}
										<input
											id={fieldId}
											name={field.name}
											type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : field.type === 'email' ? 'email' : field.type === 'tel' ? 'tel' : field.type === 'url' ? 'url' : 'text'}
											placeholder={field.placeholder ?? ''}
											value={values[field.name] === null || values[field.name] === undefined ? '' : String(values[field.name])}
											oninput={(e) => {
												const raw = (e.currentTarget as HTMLInputElement).value;
												values[field.name] = field.type === 'number' ? (raw === '' ? '' : Number(raw)) : raw;
											}}
											required={field.validation?.required}
											min={field.validation?.min}
											max={field.validation?.max}
											minlength={field.validation?.minLength}
											maxlength={field.validation?.maxLength}
											aria-invalid={err ? 'true' : undefined}
										/>
									{/if}
								{/if}

								{#if field.helpText}
									<p class="noruj-help">{field.helpText}</p>
								{/if}
								{#if err}
									<p class="noruj-field-err" role="alert">{err}</p>
								{/if}
							</div>
						{/if}
					{/each}
				</div>

				{#if activeForm.turnstileSiteKey && !previewMode}
					<div
						class="cf-turnstile"
						data-sitekey={activeForm.turnstileSiteKey}
						data-callback="onNorujTurnstileSuccess"
						data-expired-callback="onNorujTurnstileExpired"
						{@attach attachTurnstileCallbacks}
					></div>
				{/if}

				<div class="noruj-form-actions">
					<button type="submit" class="noruj-submit-btn" disabled={submitting}>
						{#if submitting}
							<Loader2 size={15} class="noruj-spin" aria-hidden="true" />
							Submitting…
						{:else}
							{submitText}
							<Send size={14} aria-hidden="true" />
						{/if}
					</button>
				</div>
			</form>
		{/if}
	</div>
</div>

<style>
	.noruj-form-wrap {
		width: 100%;
		max-width: 48rem;
		margin: 0 auto;
	}
	.noruj-form--split {
		max-width: 68rem;
		display: grid;
		gap: 2rem;
		grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
		align-items: start;
	}
	.noruj-form--card .noruj-form-surface {
		border: 1px solid var(--border);
		border-radius: 1rem;
		background: var(--surface, var(--bg));
		padding: 1.5rem;
	}
	.noruj-form--stacked .noruj-form-surface {
		padding: 0;
	}
	.noruj-form-header {
		margin-bottom: 1.25rem;
		display: grid;
		gap: 0.3rem;
	}
	.noruj-form-aside {
		display: grid;
		gap: 0.5rem;
	}
	.noruj-form-heading {
		margin: 0;
		font-size: 1.35rem;
		font-weight: 600;
		color: var(--text);
		letter-spacing: -0.02em;
	}
	.noruj-form-subheading {
		margin: 0;
		font-size: 0.92rem;
		color: var(--muted);
		line-height: 1.5;
	}
	.noruj-form-body {
		display: grid;
		gap: 1rem;
		position: relative;
	}
	.noruj-form-grid {
		display: grid;
		grid-template-columns: repeat(6, minmax(0, 1fr));
		gap: 0.9rem;
	}
	@media (max-width: 640px) {
		.noruj-field-cell {
			grid-column: span 6 / span 6 !important;
		}
	}
	.noruj-field-cell {
		display: grid;
		gap: 0.35rem;
		align-content: start;
	}
	.noruj-label {
		font-size: 0.82rem;
		font-weight: 500;
		color: var(--text);
	}
	.noruj-req {
		color: #dc2626;
		margin-left: 0.15rem;
	}
	.noruj-field-cell input[type='text'],
	.noruj-field-cell input[type='email'],
	.noruj-field-cell input[type='tel'],
	.noruj-field-cell input[type='url'],
	.noruj-field-cell input[type='number'],
	.noruj-field-cell input[type='date'],
	.noruj-field-cell select,
	.noruj-field-cell textarea {
		width: 100%;
		border: 1px solid var(--border);
		border-radius: 0.6rem;
		background: var(--bg);
		color: var(--text);
		padding: 0.6rem 0.75rem;
		font: inherit;
		font-size: 0.9rem;
	}
	.noruj-field-cell input:focus,
	.noruj-field-cell select:focus,
	.noruj-field-cell textarea:focus {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
	.noruj-check-row {
		display: inline-flex;
		align-items: flex-start;
		gap: 0.5rem;
		font-size: 0.88rem;
		color: var(--text);
		cursor: pointer;
	}
	.noruj-choice-list {
		display: grid;
		gap: 0.45rem;
		padding-top: 0.15rem;
	}
	.noruj-rating-row {
		display: inline-flex;
		gap: 0.25rem;
	}
	.noruj-star-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border: 1px solid var(--border);
		border-radius: 0.5rem;
		padding: 0.35rem;
		background: transparent;
		color: var(--muted);
		cursor: pointer;
	}
	.noruj-star-btn.active {
		color: #d97706;
		border-color: color-mix(in srgb, #d97706 45%, var(--border));
	}
	.noruj-form-section-head h4 {
		margin: 0.35rem 0 0;
		font-size: 1rem;
		font-weight: 600;
		color: var(--text);
	}
	.noruj-form-section-head p,
	.noruj-help,
	.noruj-form-muted {
		margin: 0;
		font-size: 0.8rem;
		color: var(--muted);
	}
	.noruj-form-divider {
		border: 0;
		border-top: 1px solid var(--border);
		margin: 0.25rem 0;
	}
	.noruj-field-err {
		margin: 0;
		font-size: 0.78rem;
		color: #dc2626;
	}
	.noruj-inline-link {
		color: var(--accent);
		text-decoration: underline;
		margin-left: 0.25rem;
	}
	.noruj-form-status {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		border-radius: 0.6rem;
		padding: 0.65rem 0.85rem;
		font-size: 0.88rem;
		background: color-mix(in srgb, #16a34a 14%, transparent);
		color: #15803d;
	}
	.noruj-form-error {
		border-radius: 0.6rem;
		padding: 0.65rem 0.85rem;
		font-size: 0.88rem;
		background: color-mix(in srgb, #dc2626 14%, transparent);
		color: #b91c1c;
	}
	.noruj-form-closed {
		border-radius: 0.6rem;
		padding: 0.85rem 1rem;
		font-size: 0.9rem;
		background: var(--surface-2, var(--bg));
		color: var(--muted);
		border: 1px solid var(--border);
	}
	.noruj-hp {
		position: absolute;
		left: -9999px;
		width: 1px;
		height: 1px;
		overflow: hidden;
	}
	.noruj-submit-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		border: 0;
		border-radius: 0.6rem;
		padding: 0.65rem 1.15rem;
		font: inherit;
		font-size: 0.9rem;
		font-weight: 500;
		background: var(--accent);
		color: var(--accent-contrast, #fff);
		cursor: pointer;
	}
	.noruj-submit-btn:disabled {
		opacity: 0.6;
		cursor: not-allowed;
	}
	:global(.noruj-spin) {
		animation: noruj-form-spin 1s linear infinite;
	}
	@keyframes noruj-form-spin {
		to {
			transform: rotate(360deg);
		}
	}
</style>
