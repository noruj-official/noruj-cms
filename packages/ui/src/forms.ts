import { sanitizeBlockUrl } from './blocks.js';

export type FormStatus = 'draft' | 'published' | 'archived';

export type FormSubmissionStatus = 'new' | 'read' | 'replied' | 'spam' | 'archived';

export type FormFieldType =
	| 'text'
	| 'email'
	| 'tel'
	| 'url'
	| 'textarea'
	| 'number'
	| 'date'
	| 'select'
	| 'radio'
	| 'checkbox'
	| 'checkbox_group'
	| 'switch'
	| 'rating'
	| 'consent'
	| 'hidden'
	| 'heading'
	| 'divider';

export type FormFieldWidth = 'full' | 'half' | 'third';

export type FormPatternPreset = 'none' | 'phone' | 'slug' | 'postal' | 'alphanumeric';

export type FormConditionOp = 'equals' | 'not_equals' | 'contains' | 'checked' | 'not_checked';

export interface FormFieldCondition {
	field: string;
	op: FormConditionOp;
	value?: string;
}

export interface FormFieldOption {
	label: string;
	value: string;
}

export interface FormFieldValidation {
	required?: boolean;
	minLength?: number;
	maxLength?: number;
	min?: number;
	max?: number;
	patternPreset?: FormPatternPreset;
}

export interface FormField {
	id: string;
	name: string;
	type: FormFieldType;
	label: string;
	placeholder?: string;
	helpText?: string;
	defaultValue?: string | number | boolean | string[];
	width?: FormFieldWidth;
	options?: FormFieldOption[];
	validation?: FormFieldValidation;
	showWhen?: FormFieldCondition;
	consentHref?: string;
}

export interface FormSettings {
	submitLabel: string;
	successMessage: string;
	redirectUrl: string;
	closedMessage: string;
	maxSubmissions: number | null;
	honeypotEnabled: boolean;
	turnstileMode: 'inherit' | 'required' | 'off';
	rateLimitPerHour: number;
	minSubmitSeconds: number;
	allowedOrigins: string[];
	retentionDays: number | null;
}

export interface FormActions {
	notifyInApp: boolean;
	notifyEmail: boolean;
	webhookUrl: string;
	syncDatabasePageId: string;
}

export interface FormRecord {
	id: string;
	userId: string;
	slug: string;
	title: string;
	description: string;
	status: FormStatus;
	fields: FormField[];
	settings: FormSettings;
	actions: FormActions;
	submissionCount: number;
	unreadCount: number;
	createdAt: number;
	updatedAt: number;
	publishedAt: number | null;
}

/** Public-safe form definition served to the zero-DB website worker & PageBlocks. */
export interface PublicFormDefinition {
	slug: string;
	title: string;
	description: string;
	fields: FormField[];
	submitLabel: string;
	successMessage: string;
	redirectUrl: string;
	closedMessage: string;
	honeypotEnabled: boolean;
	turnstileSiteKey?: string;
	accepting: boolean;
}

export interface FormSubmissionRecord {
	id: string;
	formId: string;
	userId: string;
	status: FormSubmissionStatus;
	data: Record<string, unknown>;
	notes: string;
	meta: {
		sourcePath?: string;
		referrer?: string;
		userAgent?: string;
		submittedAt?: number;
		origin?: string;
	};
	ipHash: string | null;
	syncedRowId: string | null;
	createdAt: number;
	updatedAt: number;
}

export type FormPresetId =
	| 'contact'
	| 'newsletter'
	| 'waitlist'
	| 'feedback'
	| 'quote'
	| 'event_rsvp'
	| 'blank';

export const MAX_FIELDS_PER_FORM = 40;
export const MAX_OPTIONS_PER_FIELD = 100;

export const FORM_FIELD_TYPES: readonly FormFieldType[] = [
	'text',
	'email',
	'tel',
	'url',
	'textarea',
	'number',
	'date',
	'select',
	'radio',
	'checkbox',
	'checkbox_group',
	'switch',
	'rating',
	'consent',
	'hidden',
	'heading',
	'divider'
] as const;

export const FORM_STATUS_VALUES: readonly FormStatus[] = ['draft', 'published', 'archived'] as const;

export const FORM_SUBMISSION_STATUSES: readonly FormSubmissionStatus[] = [
	'new',
	'read',
	'replied',
	'spam',
	'archived'
] as const;

export const FORM_PATTERN_PRESETS: Record<FormPatternPreset, { label: string; regex: RegExp | null }> = {
	none: { label: 'None', regex: null },
	phone: { label: 'Phone number', regex: /^[+\d][\d\s().-]{5,24}$/ },
	slug: { label: 'Slug (a-z, 0-9, -)', regex: /^[a-z0-9]+(?:-[a-z0-9]+)*$/ },
	postal: { label: 'Postal / ZIP code', regex: /^[A-Za-z0-9\s-]{3,16}$/ },
	alphanumeric: { label: 'Letters & numbers', regex: /^[A-Za-z0-9\s_-]+$/ }
};

export const DISPLAY_ONLY_FIELD_TYPES = new Set<FormFieldType>(['heading', 'divider']);
export const CHOICE_FIELD_TYPES = new Set<FormFieldType>(['select', 'radio', 'checkbox_group']);

export const DEFAULT_FORM_SETTINGS: FormSettings = {
	submitLabel: 'Submit',
	successMessage: 'Thank you! Your submission has been received.',
	redirectUrl: '',
	closedMessage: 'This form is no longer accepting submissions.',
	maxSubmissions: null,
	honeypotEnabled: true,
	turnstileMode: 'inherit',
	rateLimitPerHour: 10,
	minSubmitSeconds: 1,
	allowedOrigins: [],
	retentionDays: null
};

export const DEFAULT_FORM_ACTIONS: FormActions = {
	notifyInApp: true,
	notifyEmail: false,
	webhookUrl: '',
	syncDatabasePageId: ''
};

export function makeFormId(prefix = 'frm'): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
	}
	return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function slugifyFormTitle(input: string): string {
	return input
		.toLowerCase()
		.trim()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 64);
}

export function sanitizeFieldName(input: string): string {
	const cleaned = input
		.toLowerCase()
		.trim()
		.replace(/[^a-z0-9_]+/g, '_')
		.replace(/^_+|_+$/g, '')
		.slice(0, 48);
	return cleaned && /^[a-z]/.test(cleaned) ? cleaned : cleaned ? `f_${cleaned}` : 'field';
}

export function isValidFormSlug(slug: string): boolean {
	return Boolean(slug && slug.length <= 64 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug));
}

function str(val: unknown, max = 500): string {
	return typeof val === 'string' ? val.slice(0, max) : '';
}

function num(val: unknown): number | undefined {
	return typeof val === 'number' && Number.isFinite(val) ? val : undefined;
}

export function sanitizeFormField(raw: unknown, idx = 0): FormField | null {
	if (!raw || typeof raw !== 'object') return null;
	const obj = raw as Record<string, unknown>;
	const type = obj.type as FormFieldType;
	if (!FORM_FIELD_TYPES.includes(type)) return null;

	const id = str(obj.id, 64).trim() || makeFormId('fld');
	const label = str(obj.label, 160).trim() || (type === 'divider' ? 'Divider' : `Field ${idx + 1}`);
	const name = DISPLAY_ONLY_FIELD_TYPES.has(type)
		? sanitizeFieldName(str(obj.name, 48) || id)
		: sanitizeFieldName(str(obj.name, 48) || label || id);
	const width: FormFieldWidth =
		obj.width === 'half' || obj.width === 'third' ? obj.width : 'full';

	const field: FormField = {
		id,
		name,
		type,
		label,
		width
	};

	const placeholder = str(obj.placeholder, 160);
	if (placeholder) field.placeholder = placeholder;
	const helpText = str(obj.helpText, 320);
	if (helpText) field.helpText = helpText;

	if (obj.defaultValue !== undefined) {
		if (typeof obj.defaultValue === 'string') field.defaultValue = obj.defaultValue.slice(0, 500);
		else if (typeof obj.defaultValue === 'number' && Number.isFinite(obj.defaultValue)) field.defaultValue = obj.defaultValue;
		else if (typeof obj.defaultValue === 'boolean') field.defaultValue = obj.defaultValue;
		else if (Array.isArray(obj.defaultValue)) {
			field.defaultValue = obj.defaultValue
				.filter((v): v is string => typeof v === 'string')
				.map((v) => v.slice(0, 120))
				.slice(0, 20);
		}
	}

	if (CHOICE_FIELD_TYPES.has(type)) {
		const rawOpts = Array.isArray(obj.options) ? obj.options.slice(0, MAX_OPTIONS_PER_FIELD) : [];
		const seen = new Set<string>();
		field.options = rawOpts
			.map((opt) => {
				if (typeof opt === 'string') {
					const val = opt.trim().slice(0, 120);
					return val ? { label: val, value: val } : null;
				}
				if (!opt || typeof opt !== 'object') return null;
				const o = opt as Record<string, unknown>;
				const optLabel = str(o.label, 120).trim();
				const optValue = str(o.value, 120).trim() || optLabel;
				if (!optLabel && !optValue) return null;
				return { label: optLabel || optValue, value: optValue };
			})
			.filter((o): o is FormFieldOption => {
				if (!o || seen.has(o.value)) return false;
				seen.add(o.value);
				return true;
			});
	}

	if (type === 'consent') {
		const href = sanitizeBlockUrl(obj.consentHref);
		if (href) field.consentHref = href;
	}

	if (!DISPLAY_ONLY_FIELD_TYPES.has(type) && obj.validation && typeof obj.validation === 'object') {
		const v = obj.validation as Record<string, unknown>;
		const validation: FormFieldValidation = {};
		if (v.required === true) validation.required = true;
		const minLength = num(v.minLength);
		if (minLength !== undefined && minLength >= 0) validation.minLength = Math.min(10000, Math.floor(minLength));
		const maxLength = num(v.maxLength);
		if (maxLength !== undefined && maxLength >= 1) validation.maxLength = Math.min(20000, Math.floor(maxLength));
		const min = num(v.min);
		if (min !== undefined) validation.min = min;
		const max = num(v.max);
		if (max !== undefined) validation.max = max;
		if (typeof v.patternPreset === 'string' && v.patternPreset in FORM_PATTERN_PRESETS) {
			validation.patternPreset = v.patternPreset as FormPatternPreset;
		}
		if (Object.keys(validation).length > 0) field.validation = validation;
	}

	if (obj.showWhen && typeof obj.showWhen === 'object') {
		const sw = obj.showWhen as Record<string, unknown>;
		const target = sanitizeFieldName(str(sw.field, 48));
		const validOps: FormConditionOp[] = ['equals', 'not_equals', 'contains', 'checked', 'not_checked'];
		if (sw.field && target && validOps.includes(sw.op as FormConditionOp)) {
			field.showWhen = {
				field: target,
				op: sw.op as FormConditionOp,
				...(typeof sw.value === 'string' ? { value: sw.value.slice(0, 160) } : {})
			};
		}
	}

	return field;
}

export function sanitizeFormFields(raw: unknown): FormField[] {
	if (!Array.isArray(raw)) return [];
	const usedNames = new Set<string>();
	const out: FormField[] = [];
	for (let i = 0; i < Math.min(raw.length, MAX_FIELDS_PER_FORM); i++) {
		const f = sanitizeFormField(raw[i], i);
		if (!f) continue;
		if (!DISPLAY_ONLY_FIELD_TYPES.has(f.type)) {
			let candidate = f.name;
			let suffix = 2;
			while (usedNames.has(candidate)) {
				candidate = `${f.name.slice(0, 42)}_${suffix++}`;
			}
			f.name = candidate;
			usedNames.add(candidate);
		}
		out.push(f);
	}
	return out;
}

export function sanitizeFormSettings(raw: unknown): FormSettings {
	const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
	const maxRaw = num(obj.maxSubmissions);
	const retentionRaw = num(obj.retentionDays);
	const rateRaw = num(obj.rateLimitPerHour);
	const minSecRaw = num(obj.minSubmitSeconds);
	const allowedOrigins = Array.isArray(obj.allowedOrigins)
		? obj.allowedOrigins
				.filter((o): o is string => typeof o === 'string')
				.map((o) => o.trim())
				.filter((o) => {
					try {
						const u = new URL(o);
						return u.protocol === 'https:' || u.protocol === 'http:';
					} catch {
						return false;
					}
				})
				.map((o) => new URL(o).origin)
				.slice(0, 20)
		: [];

	return {
		submitLabel: str(obj.submitLabel, 60).trim() || DEFAULT_FORM_SETTINGS.submitLabel,
		successMessage: str(obj.successMessage, 500).trim() || DEFAULT_FORM_SETTINGS.successMessage,
		redirectUrl: sanitizeBlockUrl(obj.redirectUrl),
		closedMessage: str(obj.closedMessage, 320).trim() || DEFAULT_FORM_SETTINGS.closedMessage,
		maxSubmissions: maxRaw !== undefined && maxRaw > 0 ? Math.min(1_000_000, Math.floor(maxRaw)) : null,
		honeypotEnabled: obj.honeypotEnabled !== false,
		turnstileMode:
			obj.turnstileMode === 'required' || obj.turnstileMode === 'off' ? obj.turnstileMode : 'inherit',
		rateLimitPerHour:
			rateRaw !== undefined && rateRaw > 0
				? Math.min(1000, Math.floor(rateRaw))
				: DEFAULT_FORM_SETTINGS.rateLimitPerHour,
		minSubmitSeconds:
			minSecRaw !== undefined && minSecRaw >= 0
				? Math.min(60, Math.floor(minSecRaw))
				: DEFAULT_FORM_SETTINGS.minSubmitSeconds,
		allowedOrigins: Array.from(new Set(allowedOrigins)),
		retentionDays:
			retentionRaw !== undefined && retentionRaw >= 1
				? Math.min(3650, Math.floor(retentionRaw))
				: null
	};
}

export function sanitizeFormActions(raw: unknown): FormActions {
	const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
	const webhookRaw = str(obj.webhookUrl, 500).trim();
	let webhookUrl = '';
	if (webhookRaw) {
		try {
			const u = new URL(webhookRaw);
			if (u.protocol === 'https:' || u.protocol === 'http:') {
				webhookUrl = u.toString();
			}
		} catch {
			webhookUrl = '';
		}
	}
	return {
		notifyInApp: obj.notifyInApp !== false,
		notifyEmail: obj.notifyEmail === true,
		webhookUrl,
		syncDatabasePageId: str(obj.syncDatabasePageId, 128).trim()
	};
}

export function evaluateFieldCondition(
	field: FormField,
	values: Record<string, unknown>
): boolean {
	if (!field.showWhen) return true;
	const { field: target, op, value } = field.showWhen;
	const current = values[target];
	switch (op) {
		case 'checked':
			return current === true || current === 'true' || current === 'on';
		case 'not_checked':
			return !(current === true || current === 'true' || current === 'on');
		case 'equals':
			return String(current ?? '') === String(value ?? '');
		case 'not_equals':
			return String(current ?? '') !== String(value ?? '');
		case 'contains':
			if (Array.isArray(current)) {
				return current.map(String).includes(String(value ?? ''));
			}
			return String(current ?? '').toLowerCase().includes(String(value ?? '').toLowerCase());
		default:
			return true;
	}
}

/**
 * Escapes a CSV cell and neutralizes spreadsheet formula injection (=, +, -, @, \t, \r).
 */
export function csvEscapeCell(raw: unknown): string {
	let text =
		raw === null || raw === undefined
			? ''
			: Array.isArray(raw)
				? raw.map(String).join(', ')
				: typeof raw === 'object'
					? JSON.stringify(raw)
					: String(raw);
	if (/^[=+\-@\t\r]/.test(text)) {
		text = `'${text}`;
	}
	if (/[",\n\r]/.test(text)) {
		return `"${text.replace(/"/g, '""')}"`;
	}
	return text;
}

export interface FormPresetSpec {
	id: FormPresetId;
	label: string;
	description: string;
	title: string;
	slug: string;
	fields: () => FormField[];
	settings?: Partial<FormSettings>;
}

export const FORM_PRESETS: FormPresetSpec[] = [
	{
		id: 'contact',
		label: 'Contact Form',
		description: 'Name, email, topic selector, and message.',
		title: 'Contact Us',
		slug: 'contact',
		fields: () => [
			{ id: makeFormId('fld'), name: 'name', type: 'text', label: 'Name', placeholder: 'Your name', width: 'half', validation: { required: true, maxLength: 120 } },
			{ id: makeFormId('fld'), name: 'email', type: 'email', label: 'Email', placeholder: 'you@example.com', width: 'half', validation: { required: true, maxLength: 200 } },
			{
				id: makeFormId('fld'),
				name: 'topic',
				type: 'select',
				label: 'Topic',
				width: 'full',
				defaultValue: 'general',
				options: [
					{ label: 'General inquiry', value: 'general' },
					{ label: 'Collaboration', value: 'collaboration' },
					{ label: 'Project question', value: 'project' },
					{ label: 'Support', value: 'support' }
				]
			},
			{ id: makeFormId('fld'), name: 'message', type: 'textarea', label: 'Message', placeholder: 'How can we help?', width: 'full', validation: { required: true, minLength: 10, maxLength: 3000 } }
		],
		settings: {
			submitLabel: 'Send message',
			successMessage: 'Thanks for reaching out! Your message has been sent.'
		}
	},
	{
		id: 'newsletter',
		label: 'Newsletter Signup',
		description: 'Simple email capture with optional first name & consent.',
		title: 'Newsletter',
		slug: 'newsletter',
		fields: () => [
			{ id: makeFormId('fld'), name: 'email', type: 'email', label: 'Email address', placeholder: 'you@example.com', width: 'full', validation: { required: true, maxLength: 200 } },
			{ id: makeFormId('fld'), name: 'first_name', type: 'text', label: 'First name', placeholder: 'Optional', width: 'full', validation: { maxLength: 80 } },
			{ id: makeFormId('fld'), name: 'consent', type: 'consent', label: 'I agree to receive occasional email updates.', width: 'full', validation: { required: true } }
		],
		settings: {
			submitLabel: 'Subscribe',
			successMessage: 'You are subscribed! Watch your inbox for the next update.'
		}
	},
	{
		id: 'waitlist',
		label: 'Waitlist',
		description: 'Capture early access interest with role & use case.',
		title: 'Join the Waitlist',
		slug: 'waitlist',
		fields: () => [
			{ id: makeFormId('fld'), name: 'name', type: 'text', label: 'Full name', width: 'half', validation: { required: true, maxLength: 120 } },
			{ id: makeFormId('fld'), name: 'email', type: 'email', label: 'Work email', width: 'half', validation: { required: true, maxLength: 200 } },
			{
				id: makeFormId('fld'),
				name: 'role',
				type: 'select',
				label: 'Role',
				width: 'full',
				options: [
					{ label: 'Founder / Exec', value: 'founder' },
					{ label: 'Engineer', value: 'engineer' },
					{ label: 'Designer', value: 'designer' },
					{ label: 'Creator / Writer', value: 'creator' },
					{ label: 'Other', value: 'other' }
				]
			},
			{ id: makeFormId('fld'), name: 'use_case', type: 'textarea', label: 'What are you hoping to build?', width: 'full', validation: { maxLength: 1000 } }
		],
		settings: {
			submitLabel: 'Request early access',
			successMessage: 'You are on the waitlist! We will reach out as spots open.'
		}
	},
	{
		id: 'feedback',
		label: 'Feedback Survey',
		description: 'Star rating, category, and open feedback comments.',
		title: 'Share Feedback',
		slug: 'feedback',
		fields: () => [
			{ id: makeFormId('fld'), name: 'rating', type: 'rating', label: 'Overall experience', width: 'full', validation: { required: true, min: 1, max: 5 } },
			{
				id: makeFormId('fld'),
				name: 'area',
				type: 'radio',
				label: 'What is your feedback about?',
				width: 'full',
				options: [
					{ label: 'Content', value: 'content' },
					{ label: 'Design', value: 'design' },
					{ label: 'Feature request', value: 'feature' },
					{ label: 'Bug report', value: 'bug' }
				]
			},
			{ id: makeFormId('fld'), name: 'comments', type: 'textarea', label: 'Comments', placeholder: 'Tell us what worked well or what we can improve…', width: 'full', validation: { required: true, maxLength: 2000 } },
			{ id: makeFormId('fld'), name: 'email', type: 'email', label: 'Email (optional for follow-up)', width: 'full', validation: { maxLength: 200 } }
		],
		settings: {
			submitLabel: 'Send feedback',
			successMessage: 'Thanks for your feedback! It helps us improve.'
		}
	},
	{
		id: 'quote',
		label: 'Quote / Project Inquiry',
		description: 'Lead capture with company, budget range, and timeline.',
		title: 'Request a Quote',
		slug: 'request-quote',
		fields: () => [
			{ id: makeFormId('fld'), name: 'name', type: 'text', label: 'Name', width: 'half', validation: { required: true, maxLength: 120 } },
			{ id: makeFormId('fld'), name: 'email', type: 'email', label: 'Email', width: 'half', validation: { required: true, maxLength: 200 } },
			{ id: makeFormId('fld'), name: 'company', type: 'text', label: 'Company / Organization', width: 'half', validation: { maxLength: 120 } },
			{ id: makeFormId('fld'), name: 'website', type: 'url', label: 'Website', placeholder: 'https://', width: 'half' },
			{
				id: makeFormId('fld'),
				name: 'budget',
				type: 'select',
				label: 'Estimated budget',
				width: 'half',
				options: [
					{ label: 'Under $2,000', value: 'under_2k' },
					{ label: '$2,000 – $5,000', value: '2k_5k' },
					{ label: '$5,000 – $15,000', value: '5k_15k' },
					{ label: '$15,000+', value: '15k_plus' }
				]
			},
			{ id: makeFormId('fld'), name: 'target_date', type: 'date', label: 'Target launch date', width: 'half' },
			{ id: makeFormId('fld'), name: 'details', type: 'textarea', label: 'Project details', width: 'full', validation: { required: true, minLength: 15, maxLength: 4000 } }
		],
		settings: {
			submitLabel: 'Request quote',
			successMessage: 'Request received! We will review your details and reply shortly.'
		}
	},
	{
		id: 'event_rsvp',
		label: 'Event RSVP',
		description: 'Attendance confirmation with guest count and notes.',
		title: 'Event RSVP',
		slug: 'event-rsvp',
		fields: () => [
			{ id: makeFormId('fld'), name: 'name', type: 'text', label: 'Full name', width: 'half', validation: { required: true, maxLength: 120 } },
			{ id: makeFormId('fld'), name: 'email', type: 'email', label: 'Email', width: 'half', validation: { required: true, maxLength: 200 } },
			{
				id: makeFormId('fld'),
				name: 'attending',
				type: 'radio',
				label: 'Will you attend?',
				width: 'full',
				defaultValue: 'yes',
				validation: { required: true },
				options: [
					{ label: 'Yes, I will be there', value: 'yes' },
					{ label: 'Maybe', value: 'maybe' },
					{ label: 'Sorry, cannot make it', value: 'no' }
				]
			},
			{
				id: makeFormId('fld'),
				name: 'guests',
				type: 'number',
				label: 'Additional guests',
				width: 'half',
				defaultValue: 0,
				validation: { min: 0, max: 10 },
				showWhen: { field: 'attending', op: 'equals', value: 'yes' }
			},
			{ id: makeFormId('fld'), name: 'notes', type: 'textarea', label: 'Notes / dietary preferences', width: 'full', validation: { maxLength: 500 } }
		],
		settings: {
			submitLabel: 'Confirm RSVP',
			successMessage: 'Thanks for responding! Your RSVP is saved.'
		}
	},
	{
		id: 'blank',
		label: 'Blank Form',
		description: 'Start from scratch with your own custom fields.',
		title: 'Untitled Form',
		slug: 'custom-form',
		fields: () => [
			{ id: makeFormId('fld'), name: 'email', type: 'email', label: 'Email', placeholder: 'you@example.com', width: 'full', validation: { required: true, maxLength: 200 } }
		]
	}
];

export function getFormPreset(id: string): FormPresetSpec {
	return FORM_PRESETS.find((p) => p.id === id) ?? FORM_PRESETS[0];
}
