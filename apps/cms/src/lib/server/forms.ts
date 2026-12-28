import { env } from 'cloudflare:workers';
import {
	DEFAULT_FORM_ACTIONS,
	DEFAULT_FORM_SETTINGS,
	DISPLAY_ONLY_FIELD_TYPES,
	FORM_PATTERN_PRESETS,
	csvEscapeCell,
	evaluateFieldCondition,
	getFormPreset,
	isValidFormSlug,
	sanitizeFormActions,
	sanitizeFormFields,
	sanitizeFormSettings,
	slugifyFormTitle,
	type FormActions,
	type FormField,
	type FormPresetId,
	type FormRecord,
	type FormSettings,
	type FormStatus,
	type FormSubmissionRecord,
	type FormSubmissionStatus,
	type PublicFormDefinition
} from '#ui/forms.js';
import { sendResendAlertEmail } from './email.js';
import { getIntegration, getIntegrationSecret } from './integrations/registry.js';
import { validatePublicUrl } from './unfurl.js';

type FormRow = {
	id: string;
	user_id: string;
	slug: string;
	title: string;
	description: string;
	status: FormStatus;
	fields_json: string;
	settings_json: string;
	actions_json: string;
	submission_count?: number;
	unread_count?: number;
	created_at: number;
	updated_at: number;
	published_at: number | null;
};

type SubmissionRow = {
	id: string;
	form_id: string;
	user_id: string;
	status: FormSubmissionStatus;
	data_json: string;
	notes: string;
	meta_json: string;
	ip_hash: string | null;
	synced_row_id: string | null;
	created_at: number;
	updated_at: number;
};

export interface WorkspaceDatabaseSummary {
	id: string;
	title: string;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
	if (!raw) return fallback;
	try {
		return JSON.parse(raw) as T;
	} catch {
		return fallback;
	}
}

function rowToForm(row: FormRow): FormRecord {
	return {
		id: row.id,
		userId: row.user_id,
		slug: row.slug,
		title: row.title,
		description: row.description ?? '',
		status: row.status,
		fields: sanitizeFormFields(safeJsonParse<unknown>(row.fields_json, [])),
		settings: sanitizeFormSettings(safeJsonParse<unknown>(row.settings_json, DEFAULT_FORM_SETTINGS)),
		actions: sanitizeFormActions(safeJsonParse<unknown>(row.actions_json, DEFAULT_FORM_ACTIONS)),
		submissionCount: Number(row.submission_count ?? 0),
		unreadCount: Number(row.unread_count ?? 0),
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		publishedAt: row.published_at
	};
}

function rowToSubmission(row: SubmissionRow): FormSubmissionRecord {
	return {
		id: row.id,
		formId: row.form_id,
		userId: row.user_id,
		status: row.status,
		data: safeJsonParse<Record<string, unknown>>(row.data_json, {}),
		notes: row.notes ?? '',
		meta: safeJsonParse<FormSubmissionRecord['meta']>(row.meta_json, {}),
		ipHash: row.ip_hash,
		syncedRowId: row.synced_row_id,
		createdAt: row.created_at,
		updatedAt: row.updated_at
	};
}

function toPublicForm(form: FormRecord, turnstileSiteKey = ''): PublicFormDefinition {
	const accepting =
		form.status === 'published' &&
		(form.settings.maxSubmissions === null || form.submissionCount < form.settings.maxSubmissions);
	return {
		slug: form.slug,
		title: form.title,
		description: form.description,
		fields: form.fields,
		submitLabel: form.settings.submitLabel,
		successMessage: form.settings.successMessage,
		redirectUrl: form.settings.redirectUrl,
		closedMessage: form.settings.closedMessage,
		honeypotEnabled: form.settings.honeypotEnabled,
		...(form.settings.turnstileMode !== 'off' && turnstileSiteKey ? { turnstileSiteKey } : {}),
		accepting
	};
}

export async function listWorkspaceDatabases(userId: string): Promise<WorkspaceDatabaseSummary[]> {
	const res = await env.DB.prepare(
		`SELECT id, title FROM pages
		 WHERE user_id = ?1 AND kind = 'project' AND trashed_at IS NULL
		 ORDER BY updated_at DESC`
	)
		.bind(userId)
		.all<{ id: string; title: string }>();
	return (res.results ?? []).map((r) => ({ id: r.id, title: r.title || 'Untitled database' }));
}

export async function listForms(userId: string): Promise<FormRecord[]> {
	const res = await env.DB.prepare(
		`SELECT f.*,
		   (SELECT COUNT(*) FROM form_submissions s WHERE s.form_id = f.id AND s.user_id = f.user_id AND s.status != 'spam') AS submission_count,
		   (SELECT COUNT(*) FROM form_submissions s WHERE s.form_id = f.id AND s.user_id = f.user_id AND s.status = 'new') AS unread_count
		 FROM forms f
		 WHERE f.user_id = ?1
		 ORDER BY f.updated_at DESC`
	)
		.bind(userId)
		.all<FormRow>();
	return (res.results ?? []).map(rowToForm);
}

export async function getFormById(userId: string, id: string): Promise<FormRecord | null> {
	const row = await env.DB.prepare(
		`SELECT f.*,
		   (SELECT COUNT(*) FROM form_submissions s WHERE s.form_id = f.id AND s.user_id = f.user_id AND s.status != 'spam') AS submission_count,
		   (SELECT COUNT(*) FROM form_submissions s WHERE s.form_id = f.id AND s.user_id = f.user_id AND s.status = 'new') AS unread_count
		 FROM forms f
		 WHERE f.user_id = ?1 AND f.id = ?2
		 LIMIT 1`
	)
		.bind(userId, id)
		.first<FormRow>();
	return row ? rowToForm(row) : null;
}

export async function getFormBySlug(userId: string, slug: string): Promise<FormRecord | null> {
	const row = await env.DB.prepare(
		`SELECT f.*,
		   (SELECT COUNT(*) FROM form_submissions s WHERE s.form_id = f.id AND s.user_id = f.user_id AND s.status != 'spam') AS submission_count,
		   (SELECT COUNT(*) FROM form_submissions s WHERE s.form_id = f.id AND s.user_id = f.user_id AND s.status = 'new') AS unread_count
		 FROM forms f
		 WHERE f.user_id = ?1 AND f.slug = ?2
		 LIMIT 1`
	)
		.bind(userId, slug.toLowerCase().trim())
		.first<FormRow>();
	return row ? rowToForm(row) : null;
}

async function resolveTurnstileSiteKey(userId: string): Promise<string> {
	try {
		const integration = await getIntegration(userId, 'forms');
		if (integration && typeof integration.config.turnstileSiteKey === 'string') {
			return integration.config.turnstileSiteKey.trim();
		}
	} catch {
		// Fall back to empty site key if integration lookup is unavailable in minimal test envs.
	}
	return '';
}

export async function listPublicForms(ownerUserId: string): Promise<PublicFormDefinition[]> {
	const siteKey = await resolveTurnstileSiteKey(ownerUserId);
	const res = await env.DB.prepare(
		`SELECT f.*,
		   (SELECT COUNT(*) FROM form_submissions s WHERE s.form_id = f.id AND s.user_id = f.user_id AND s.status != 'spam') AS submission_count,
		   0 AS unread_count
		 FROM forms f
		 WHERE f.user_id = ?1 AND f.status = 'published'
		 ORDER BY f.updated_at DESC`
	)
		.bind(ownerUserId)
		.all<FormRow>();
	return (res.results ?? []).map((r) => toPublicForm(rowToForm(r), siteKey));
}

export async function getPublicFormBySlug(
	ownerUserId: string,
	slug: string
): Promise<{ form: FormRecord; publicDef: PublicFormDefinition } | null> {
	const form = await getFormBySlug(ownerUserId, slug);
	if (!form || form.status !== 'published') return null;
	const siteKey = await resolveTurnstileSiteKey(ownerUserId);
	return { form, publicDef: toPublicForm(form, siteKey) };
}

async function ensureUniqueSlug(userId: string, base: string, excludeId?: string): Promise<string> {
	const cleaned = slugifyFormTitle(base) || 'form';
	let candidate = cleaned;
	let suffix = 2;
	for (let i = 0; i < 50; i++) {
		const existing = await env.DB.prepare(
			excludeId
				? 'SELECT id FROM forms WHERE user_id = ?1 AND slug = ?2 AND id != ?3 LIMIT 1'
				: 'SELECT id FROM forms WHERE user_id = ?1 AND slug = ?2 LIMIT 1'
		)
			.bind(...(excludeId ? [userId, candidate, excludeId] : [userId, candidate]))
			.first<{ id: string }>();
		if (!existing) return candidate;
		candidate = `${cleaned.slice(0, 58)}-${suffix++}`;
	}
	return `${cleaned.slice(0, 52)}-${Date.now().toString(36).slice(-6)}`;
}

export interface CreateFormInput {
	title?: string;
	slug?: string;
	description?: string;
	status?: FormStatus;
	preset?: FormPresetId;
	fields?: FormField[];
	settings?: Partial<FormSettings>;
	actions?: Partial<FormActions>;
}

export async function createForm(userId: string, input: CreateFormInput): Promise<FormRecord> {
	const preset = input.preset ? getFormPreset(input.preset) : null;
	const title = (input.title?.trim() || preset?.title || 'Untitled Form').slice(0, 160);
	const rawSlug = input.slug?.trim() || preset?.slug || slugifyFormTitle(title) || 'form';
	const slug = await ensureUniqueSlug(userId, rawSlug);
	const description = (input.description ?? '').slice(0, 500);
	const status: FormStatus =
		input.status === 'published' || input.status === 'archived' ? input.status : 'draft';
	const fields = sanitizeFormFields(input.fields ?? (preset ? preset.fields() : []));
	const settings = sanitizeFormSettings({
		...DEFAULT_FORM_SETTINGS,
		...(preset?.settings ?? {}),
		...(input.settings ?? {})
	});
	const actions = sanitizeFormActions({
		...DEFAULT_FORM_ACTIONS,
		...(input.actions ?? {})
	});
	const id = `frm_${crypto.randomUUID().slice(0, 12)}`;
	const now = Date.now();
	const publishedAt = status === 'published' ? now : null;

	await env.DB.prepare(
		`INSERT INTO forms (id, user_id, slug, title, description, status, fields_json, settings_json, actions_json, created_at, updated_at, published_at)
		 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)`
	)
		.bind(
			id,
			userId,
			slug,
			title,
			description,
			status,
			JSON.stringify(fields),
			JSON.stringify(settings),
			JSON.stringify(actions),
			now,
			now,
			publishedAt
		)
		.run();

	return (await getFormById(userId, id))!;
}

export interface UpdateFormInput {
	title?: string;
	slug?: string;
	description?: string;
	status?: FormStatus;
	fields?: FormField[];
	settings?: Partial<FormSettings>;
	actions?: Partial<FormActions>;
}

export async function updateForm(
	userId: string,
	id: string,
	input: UpdateFormInput
): Promise<FormRecord | null> {
	const current = await getFormById(userId, id);
	if (!current) return null;

	const title = input.title !== undefined ? input.title.trim().slice(0, 160) || current.title : current.title;
	let slug = current.slug;
	if (input.slug !== undefined) {
		const candidate = slugifyFormTitle(input.slug);
		if (!isValidFormSlug(candidate)) {
			throw new Error('Invalid form slug. Use lowercase letters, numbers, and hyphens.');
		}
		slug = await ensureUniqueSlug(userId, candidate, id);
	}
	const description =
		input.description !== undefined ? input.description.slice(0, 500) : current.description;
	const status: FormStatus =
		input.status === 'draft' || input.status === 'published' || input.status === 'archived'
			? input.status
			: current.status;
	const fields = input.fields !== undefined ? sanitizeFormFields(input.fields) : current.fields;
	const settings =
		input.settings !== undefined
			? sanitizeFormSettings({ ...current.settings, ...input.settings })
			: current.settings;
	const actions =
		input.actions !== undefined
			? sanitizeFormActions({ ...current.actions, ...input.actions })
			: current.actions;
	const now = Date.now();
	const publishedAt =
		status === 'published' ? (current.publishedAt ?? now) : current.publishedAt;

	await env.DB.prepare(
		`UPDATE forms
		 SET slug = ?1, title = ?2, description = ?3, status = ?4, fields_json = ?5,
		     settings_json = ?6, actions_json = ?7, updated_at = ?8, published_at = ?9
		 WHERE id = ?10 AND user_id = ?11`
	)
		.bind(
			slug,
			title,
			description,
			status,
			JSON.stringify(fields),
			JSON.stringify(settings),
			JSON.stringify(actions),
			now,
			publishedAt,
			id,
			userId
		)
		.run();

	return getFormById(userId, id);
}

export async function duplicateForm(userId: string, id: string): Promise<FormRecord | null> {
	const current = await getFormById(userId, id);
	if (!current) return null;
	return createForm(userId, {
		title: `${current.title} (Copy)`,
		slug: `${current.slug}-copy`,
		description: current.description,
		status: 'draft',
		fields: current.fields,
		settings: current.settings,
		actions: current.actions
	});
}

export async function deleteForm(userId: string, id: string): Promise<boolean> {
	const res = await env.DB.prepare('DELETE FROM forms WHERE id = ?1 AND user_id = ?2')
		.bind(id, userId)
		.run();
	return Boolean((res.meta?.changes ?? 0) > 0);
}

export interface ValidationResult {
	ok: boolean;
	data: Record<string, unknown>;
	fieldErrors: Record<string, string>;
	message?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateSubmissionData(
	fields: FormField[],
	rawInput: unknown
): ValidationResult {
	const input =
		rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput)
			? (rawInput as Record<string, unknown>)
			: {};
	const data: Record<string, unknown> = {};
	const fieldErrors: Record<string, string> = {};

	const allowedNames = new Set(
		fields.filter((f) => !DISPLAY_ONLY_FIELD_TYPES.has(f.type)).map((f) => f.name)
	);
	for (const key of Object.keys(input)) {
		if (!allowedNames.has(key)) {
			// Ignore unexpected extra keys safely rather than storing arbitrary unvalidated blobs.
			continue;
		}
	}

	// Pass 1: normalize values so conditional evaluation sees normalized input.
	const normalizedForCond: Record<string, unknown> = {};
	for (const field of fields) {
		if (DISPLAY_ONLY_FIELD_TYPES.has(field.type)) continue;
		normalizedForCond[field.name] = input[field.name];
	}

	// Pass 2: validate visible fields.
	for (const field of fields) {
		if (DISPLAY_ONLY_FIELD_TYPES.has(field.type)) continue;
		const visible = evaluateFieldCondition(field, normalizedForCond);
		if (!visible) continue;

		const raw = input[field.name];
		const v = field.validation ?? {};

		if (field.type === 'checkbox' || field.type === 'switch' || field.type === 'consent') {
			const boolVal = raw === true || raw === 'true' || raw === 'on' || raw === 1;
			if (v.required && !boolVal) {
				fieldErrors[field.name] = `${field.label} is required.`;
			} else {
				data[field.name] = boolVal;
			}
			continue;
		}

		if (field.type === 'checkbox_group') {
			const arr = Array.isArray(raw)
				? raw.map((item) => String(item).trim()).filter(Boolean)
				: [];
			const allowedOpts = new Set((field.options ?? []).map((o) => o.value));
			const filtered = allowedOpts.size > 0 ? arr.filter((val) => allowedOpts.has(val)) : arr;
			if (v.required && filtered.length === 0) {
				fieldErrors[field.name] = `Select at least one option for ${field.label}.`;
			} else {
				data[field.name] = filtered;
			}
			continue;
		}

		if (field.type === 'number' || field.type === 'rating') {
			const isEmpty = raw === undefined || raw === null || raw === '';
			if (isEmpty) {
				if (v.required) {
					fieldErrors[field.name] = `${field.label} is required.`;
				}
				continue;
			}
			const parsed = Number(raw);
			if (!Number.isFinite(parsed)) {
				fieldErrors[field.name] = `${field.label} must be a valid number.`;
				continue;
			}
			const min = field.type === 'rating' ? (v.min ?? 1) : v.min;
			const max = field.type === 'rating' ? (v.max ?? 5) : v.max;
			if (field.type === 'rating' && parsed === 0 && v.required) {
				fieldErrors[field.name] = `${field.label} is required.`;
				continue;
			}
			if (min !== undefined && parsed < min) {
				fieldErrors[field.name] = `${field.label} must be at least ${min}.`;
				continue;
			}
			if (max !== undefined && parsed > max) {
				fieldErrors[field.name] = `${field.label} must be at most ${max}.`;
				continue;
			}
			data[field.name] = parsed;
			continue;
		}

		const text = typeof raw === 'string' ? raw.trim() : raw === undefined || raw === null ? '' : String(raw).trim();
		if (!text) {
			if (v.required) {
				fieldErrors[field.name] = `${field.label} is required.`;
			}
			continue;
		}

		const maxLen = v.maxLength ?? (field.type === 'textarea' ? 5000 : 500);
		if (v.minLength !== undefined && text.length < v.minLength) {
			fieldErrors[field.name] = `${field.label} must be at least ${v.minLength} characters.`;
			continue;
		}
		if (text.length > maxLen) {
			fieldErrors[field.name] = `${field.label} must be at most ${maxLen} characters.`;
			continue;
		}

		if (field.type === 'email' && !EMAIL_RE.test(text)) {
			fieldErrors[field.name] = 'Please enter a valid email address.';
			continue;
		}
		if (field.type === 'url') {
			try {
				const u = new URL(text);
				if (u.protocol !== 'https:' && u.protocol !== 'http:') {
					throw new Error('bad protocol');
				}
			} catch {
				fieldErrors[field.name] = 'Please enter a valid http(s) URL.';
				continue;
			}
		}
		if (field.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(text)) {
			fieldErrors[field.name] = 'Please enter a valid date (YYYY-MM-DD).';
			continue;
		}
		if ((field.type === 'select' || field.type === 'radio') && (field.options?.length ?? 0) > 0) {
			const validValues = new Set(field.options!.map((o) => o.value));
			if (!validValues.has(text)) {
				fieldErrors[field.name] = `Please choose a valid option for ${field.label}.`;
				continue;
			}
		}
		if (v.patternPreset && v.patternPreset !== 'none') {
			const preset = FORM_PATTERN_PRESETS[v.patternPreset];
			if (preset?.regex && !preset.regex.test(text)) {
				fieldErrors[field.name] = `${field.label} format is invalid (${preset.label}).`;
				continue;
			}
		}

		data[field.name] = field.type === 'email' ? text.toLowerCase() : text;
	}

	const hasErrors = Object.keys(fieldErrors).length > 0;
	return {
		ok: !hasErrors,
		data,
		fieldErrors,
		...(hasErrors ? { message: Object.values(fieldErrors)[0] } : {})
	};
}

export async function hashValue(input: string, salt?: string): Promise<string> {
	const resolvedSalt =
		salt ?? (env as { BETTER_AUTH_SECRET?: string }).BETTER_AUTH_SECRET ?? 'noruj-forms-salt';
	const digest = await crypto.subtle.digest(
		'SHA-256',
		new TextEncoder().encode(`${resolvedSalt}:${input}`)
	);
	return Array.from(new Uint8Array(digest).slice(0, 16))
		.map((b) => b.toString(16).padStart(2, '0'))
		.join('');
}

export async function checkAndIncrementRateLimit(
	formId: string,
	bucketKey: string,
	maxPerHour: number,
	now = Date.now()
): Promise<boolean> {
	const windowStart = Math.floor(now / 3_600_000) * 3_600_000;
	const existing = await env.DB.prepare(
		'SELECT count FROM form_rate_limits WHERE form_id = ?1 AND bucket_key = ?2 AND window_start = ?3'
	)
		.bind(formId, bucketKey, windowStart)
		.first<{ count: number }>();
	if ((existing?.count ?? 0) >= maxPerHour) {
		return false;
	}
	await env.DB.prepare(
		`INSERT INTO form_rate_limits (form_id, bucket_key, window_start, count)
		 VALUES (?1, ?2, ?3, 1)
		 ON CONFLICT(form_id, bucket_key, window_start)
		 DO UPDATE SET count = count + 1`
	)
		.bind(formId, bucketKey, windowStart)
		.run();
	return true;
}

export async function verifyFormTurnstile(
	ownerUserId: string,
	mode: FormSettings['turnstileMode'],
	token: string,
	remoteIp: string
): Promise<boolean> {
	if (mode === 'off') return true;
	const configuredEnv = (env as { TURNSTILE_SECRET_KEY?: string }).TURNSTILE_SECRET_KEY?.trim();
	let secret = '';
	try {
		secret =
			(await getIntegrationSecret(ownerUserId, 'forms', 'TURNSTILE_SECRET_KEY')) ||
			(await getIntegrationSecret(ownerUserId, 'lab-publisher', 'TURNSTILE_SECRET_KEY')) ||
			(configuredEnv && !configuredEnv.startsWith('REPLACE_') ? configuredEnv : '');
	} catch {
		secret = configuredEnv && !configuredEnv.startsWith('REPLACE_') ? configuredEnv : '';
	}
	if (!secret) {
		return mode !== 'required';
	}
	if (!token) return false;

	const body = new URLSearchParams({ secret, response: token });
	if (remoteIp) body.set('remoteip', remoteIp);
	const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
		method: 'POST',
		body,
		signal: AbortSignal.timeout(5000)
	});
	if (!res.ok) return false;
	const result = (await res.json()) as { success?: boolean };
	return Boolean(result.success);
}

/**
 * Optional Workspace Database sync (Option C):
 * Safely creates a db_rows entry in the owner's chosen Workspace Database,
 * matching form field names/labels to database property names/IDs.
 */
export async function syncSubmissionToDatabase(
	form: FormRecord,
	submission: FormSubmissionRecord
): Promise<string | null> {
	const targetPageId = form.actions.syncDatabasePageId;
	if (!targetPageId) return null;

	const page = await env.DB.prepare(
		`SELECT id, schema FROM pages WHERE id = ?1 AND user_id = ?2 AND kind = 'project' AND trashed_at IS NULL LIMIT 1`
	)
		.bind(targetPageId, form.userId)
		.first<{ id: string; schema: string | null }>();
	if (!page) return null;

	const schema = safeJsonParse<{ properties?: Array<{ id: string; name: string; type?: string }> }>(
		page.schema,
		{}
	);
	const propsDef = Array.isArray(schema.properties) ? schema.properties : [];
	const rowProps: Record<string, unknown> = {};

	const fieldLookup = new Map<string, FormField>();
	for (const f of form.fields) {
		fieldLookup.set(f.name.toLowerCase(), f);
		fieldLookup.set(f.label.toLowerCase(), f);
	}

	let mappedTitle = false;
	for (const prop of propsDef) {
		const propKey = prop.name.toLowerCase().trim();
		const matchedField = fieldLookup.get(propKey);
		if (matchedField && submission.data[matchedField.name] !== undefined) {
			rowProps[prop.id] = submission.data[matchedField.name];
			if (prop.type === 'title') mappedTitle = true;
		} else if (!mappedTitle && prop.type === 'title') {
			const fallbackTitle =
				String(
					submission.data.name ??
						submission.data.email ??
						submission.data.full_name ??
						`${form.title} submission`
				).slice(0, 120);
			rowProps[prop.id] = fallbackTitle;
			mappedTitle = true;
		}
	}

	const rowId = `row_${crypto.randomUUID().slice(0, 12)}`;
	const now = Date.now();
	const summaryLines = form.fields
		.filter((f) => !DISPLAY_ONLY_FIELD_TYPES.has(f.type) && submission.data[f.name] !== undefined)
		.map((f) => `- **${f.label}:** ${Array.isArray(submission.data[f.name]) ? (submission.data[f.name] as string[]).join(', ') : String(submission.data[f.name])}`);

	const docContent = {
		type: 'doc',
		content: [
			{
				type: 'paragraph',
				content: [{ type: 'text', text: `Synced from form "${form.title}" (${submission.id})` }]
			},
			...summaryLines.map((line) => ({
				type: 'paragraph',
				content: [{ type: 'text', text: line }]
			}))
		]
	};

	await env.DB.prepare(
		`INSERT INTO db_rows (id, user_id, page_id, props, content, position, created_at, updated_at)
		 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`
	)
		.bind(
			rowId,
			form.userId,
			targetPageId,
			JSON.stringify(rowProps),
			JSON.stringify(docContent),
			now,
			now,
			now
		)
		.run();

	await env.DB.prepare(
		'UPDATE form_submissions SET synced_row_id = ?1, updated_at = ?2 WHERE id = ?3 AND user_id = ?4'
	)
		.bind(rowId, now, submission.id, form.userId)
		.run();

	return rowId;
}

async function signWebhookPayload(secret: string, body: string): Promise<string> {
	const key = await crypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
	return Array.from(new Uint8Array(sig))
		.map((b) => b.toString(16).padStart(2, '0'))
		.join('');
}

async function runPostSubmitActions(form: FormRecord, submission: FormSubmissionRecord): Promise<void> {
	// 1. Optional Workspace Database sync
	if (form.actions.syncDatabasePageId) {
		try {
			await syncSubmissionToDatabase(form, submission);
		} catch (err) {
			console.error('Form DB sync failed:', err);
		}
	}

	// 2. In-app notification
	if (form.actions.notifyInApp) {
		try {
			const preview = String(
				submission.data.name ??
					submission.data.email ??
					submission.data.subject ??
					'New submission received'
			).slice(0, 140);
			await env.DB.prepare(
				`INSERT OR IGNORE INTO notifications (id, user_id, source_key, kind, title, body, created_at)
				 VALUES (?1, ?2, ?3, 'form_submission', ?4, ?5, ?6)`
			)
				.bind(
					`ntf_${crypto.randomUUID().slice(0, 12)}`,
					form.userId,
					`form:${submission.id}`,
					`New submission: ${form.title}`,
					preview,
					submission.createdAt
				)
				.run();
		} catch (err) {
			console.error('Form in-app notification failed:', err);
		}
	}

	// 3. Optional Resend email alert
	if (form.actions.notifyEmail) {
		try {
			const lines = form.fields
				.filter((f) => !DISPLAY_ONLY_FIELD_TYPES.has(f.type) && submission.data[f.name] !== undefined)
				.map((f) => `${f.label}: ${Array.isArray(submission.data[f.name]) ? (submission.data[f.name] as string[]).join(', ') : String(submission.data[f.name])}`);
			await sendResendAlertEmail(form.userId, {
				subject: `[Form] ${form.title} — new submission`,
				text: lines.join('\n') || 'New form submission received.'
			});
		} catch (err) {
			console.error('Form email alert failed:', err);
		}
	}

	// 4. Optional signed outbound webhook (SSRF-guarded)
	if (form.actions.webhookUrl) {
		try {
			const safeUrl = await validatePublicUrl(form.actions.webhookUrl);
			const payload = JSON.stringify({
				event: 'form.submission.created',
				formId: form.id,
				formSlug: form.slug,
				formTitle: form.title,
				submissionId: submission.id,
				submittedAt: submission.createdAt,
				data: submission.data
			});
			const headers: Record<string, string> = {
				'content-type': 'application/json',
				'x-noruj-event': 'form.submission.created'
			};
			try {
				const secret = await getIntegrationSecret(form.userId, 'forms', 'WEBHOOK_SIGNING_SECRET');
				if (secret) {
					headers['x-noruj-signature'] = await signWebhookPayload(secret, payload);
				}
			} catch {
				// Proceed unsigned if secret lookup unavailable.
			}
			await fetch(safeUrl, {
				method: 'POST',
				headers,
				body: payload,
				signal: AbortSignal.timeout(5000)
			});
		} catch (err) {
			console.error('Form webhook failed:', err);
		}
	}
}

export interface ListSubmissionsOptions {
	status?: FormSubmissionStatus;
	q?: string;
	limit?: number;
	offset?: number;
}

export async function listAllFormSubmissions(
	userId: string,
	opts: { formId?: string; status?: FormSubmissionStatus; q?: string; limit?: number } = {}
): Promise<Array<FormSubmissionRecord & { formTitle: string; formSlug: string }>> {
	const limit = Math.min(200, Math.max(1, opts.limit ?? 100));
	const conditions = ['s.user_id = ?1'];
	const params: unknown[] = [userId];

	if (opts.formId) {
		params.push(opts.formId);
		conditions.push(`s.form_id = ?${params.length}`);
	}
	if (opts.status) {
		params.push(opts.status);
		conditions.push(`s.status = ?${params.length}`);
	}
	if (opts.q?.trim()) {
		params.push(`%${opts.q.trim()}%`);
		conditions.push(`(s.data_json LIKE ?${params.length} OR s.notes LIKE ?${params.length} OR f.title LIKE ?${params.length})`);
	}

	params.push(limit);
	const rows = await env.DB.prepare(
		`SELECT s.*, f.title AS form_title, f.slug AS form_slug
		 FROM form_submissions s
		 INNER JOIN forms f ON f.id = s.form_id AND f.user_id = s.user_id
		 WHERE ${conditions.join(' AND ')}
		 ORDER BY s.created_at DESC
		 LIMIT ?${params.length}`
	)
		.bind(...params)
		.all<SubmissionRow & { form_title: string; form_slug: string }>();

	return (rows.results ?? []).map((r) => ({
		...rowToSubmission(r),
		formTitle: r.form_title,
		formSlug: r.form_slug
	}));
}

export async function listFormSubmissions(
	userId: string,
	formId: string,
	opts: ListSubmissionsOptions = {}
): Promise<{ submissions: FormSubmissionRecord[]; total: number }> {
	const limit = Math.min(200, Math.max(1, opts.limit ?? 50));
	const offset = Math.max(0, opts.offset ?? 0);
	const conditions = ['user_id = ?1', 'form_id = ?2'];
	const params: unknown[] = [userId, formId];

	if (opts.status) {
		params.push(opts.status);
		conditions.push(`status = ?${params.length}`);
	}
	if (opts.q?.trim()) {
		params.push(`%${opts.q.trim()}%`);
		conditions.push(`(data_json LIKE ?${params.length} OR notes LIKE ?${params.length})`);
	}

	const where = conditions.join(' AND ');
	const countRow = await env.DB.prepare(`SELECT COUNT(*) AS count FROM form_submissions WHERE ${where}`)
		.bind(...params)
		.first<{ count: number }>();

	params.push(limit, offset);
	const rows = await env.DB.prepare(
		`SELECT * FROM form_submissions WHERE ${where}
		 ORDER BY created_at DESC
		 LIMIT ?${params.length - 1} OFFSET ?${params.length}`
	)
		.bind(...params)
		.all<SubmissionRow>();

	return {
		submissions: (rows.results ?? []).map(rowToSubmission),
		total: Number(countRow?.count ?? 0)
	};
}

export async function getFormSubmission(
	userId: string,
	formId: string,
	submissionId: string
): Promise<FormSubmissionRecord | null> {
	const row = await env.DB.prepare(
		`SELECT * FROM form_submissions WHERE user_id = ?1 AND form_id = ?2 AND id = ?3 LIMIT 1`
	)
		.bind(userId, formId, submissionId)
		.first<SubmissionRow>();
	return row ? rowToSubmission(row) : null;
}

export async function createFormSubmission(
	form: FormRecord,
	data: Record<string, unknown>,
	opts: {
		status?: FormSubmissionStatus;
		notes?: string;
		meta?: FormSubmissionRecord['meta'];
		ipHash?: string | null;
		runActions?: boolean;
	} = {}
): Promise<FormSubmissionRecord> {
	const id = `sub_${crypto.randomUUID().slice(0, 12)}`;
	const now = Date.now();
	const status: FormSubmissionStatus = opts.status ?? 'new';
	const notes = (opts.notes ?? '').slice(0, 4000);
	const meta = opts.meta ?? { submittedAt: now };

	await env.DB.prepare(
		`INSERT INTO form_submissions (id, form_id, user_id, status, data_json, notes, meta_json, ip_hash, synced_row_id, created_at, updated_at)
		 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULL, ?9, ?10)`
	)
		.bind(
			id,
			form.id,
			form.userId,
			status,
			JSON.stringify(data),
			notes,
			JSON.stringify(meta),
			opts.ipHash ?? null,
			now,
			now
		)
		.run();

	const created = (await getFormSubmission(form.userId, form.id, id))!;
	if (opts.runActions !== false) {
		await runPostSubmitActions(form, created);
		return (await getFormSubmission(form.userId, form.id, id)) ?? created;
	}
	return created;
}

export async function updateFormSubmission(
	userId: string,
	formId: string,
	submissionId: string,
	input: {
		status?: FormSubmissionStatus;
		notes?: string;
		data?: Record<string, unknown>;
	}
): Promise<FormSubmissionRecord | null> {
	const current = await getFormSubmission(userId, formId, submissionId);
	if (!current) return null;
	const status = input.status ?? current.status;
	const notes = input.notes !== undefined ? input.notes.slice(0, 4000) : current.notes;
	const data = input.data !== undefined ? input.data : current.data;
	const now = Date.now();

	await env.DB.prepare(
		`UPDATE form_submissions
		 SET status = ?1, notes = ?2, data_json = ?3, updated_at = ?4
		 WHERE id = ?5 AND form_id = ?6 AND user_id = ?7`
	)
		.bind(status, notes, JSON.stringify(data), now, submissionId, formId, userId)
		.run();

	return getFormSubmission(userId, formId, submissionId);
}

export async function bulkUpdateSubmissionStatus(
	userId: string,
	formId: string,
	ids: string[],
	status: FormSubmissionStatus
): Promise<number> {
	if (ids.length === 0) return 0;
	const safeIds = ids.slice(0, 200);
	const placeholders = safeIds.map((_, i) => `?${i + 4}`).join(',');
	const res = await env.DB.prepare(
		`UPDATE form_submissions SET status = ?1, updated_at = ?2
		 WHERE user_id = ?3 AND form_id = ?${safeIds.length + 4} AND id IN (${placeholders})`
	)
		.bind(status, Date.now(), userId, ...safeIds, formId)
		.run();
	return Number(res.meta?.changes ?? 0);
}

export async function deleteFormSubmissions(
	userId: string,
	formId: string,
	ids: string[]
): Promise<number> {
	if (ids.length === 0) return 0;
	const safeIds = ids.slice(0, 200);
	const placeholders = safeIds.map((_, i) => `?${i + 3}`).join(',');
	const res = await env.DB.prepare(
		`DELETE FROM form_submissions
		 WHERE user_id = ?1 AND form_id = ?2 AND id IN (${placeholders})`
	)
		.bind(userId, formId, ...safeIds)
		.run();
	return Number(res.meta?.changes ?? 0);
}

export async function exportFormSubmissionsCsv(
	userId: string,
	formId: string,
	opts: { status?: FormSubmissionStatus } = {}
): Promise<string> {
	const form = await getFormById(userId, formId);
	if (!form) return '';
	const { submissions } = await listFormSubmissions(userId, formId, {
		status: opts.status,
		limit: 200
	});
	const dataFields = form.fields.filter((f) => !DISPLAY_ONLY_FIELD_TYPES.has(f.type));
	const headers = ['id', 'status', 'created_at', ...dataFields.map((f) => f.name), 'notes'];
	const lines = [headers.map(csvEscapeCell).join(',')];
	for (const sub of submissions) {
		const row = [
			sub.id,
			sub.status,
			new Date(sub.createdAt).toISOString(),
			...dataFields.map((f) => sub.data[f.name]),
			sub.notes
		];
		lines.push(row.map(csvEscapeCell).join(','));
	}
	return lines.join('\r\n');
}

export async function purgeExpiredSubmissions(now = Date.now()): Promise<number> {
	// Clean old rate-limit buckets (> 2 hours)
	await env.DB.prepare('DELETE FROM form_rate_limits WHERE window_start < ?1')
		.bind(now - 2 * 3_600_000)
		.run();

	const formsRes = await env.DB.prepare('SELECT id, user_id, settings_json FROM forms').all<{
		id: string;
		user_id: string;
		settings_json: string;
	}>();
	let deleted = 0;
	for (const row of formsRes.results ?? []) {
		const settings = sanitizeFormSettings(safeJsonParse<unknown>(row.settings_json, {}));
		if (!settings.retentionDays) continue;
		const cutoff = now - settings.retentionDays * 86_400_000;
		const res = await env.DB.prepare(
			'DELETE FROM form_submissions WHERE user_id = ?1 AND form_id = ?2 AND created_at < ?3'
		)
			.bind(row.user_id, row.id, cutoff)
			.run();
		deleted += Number(res.meta?.changes ?? 0);
	}
	return deleted;
}
