import type { IntegrationManifest } from '#ui/integrations.js';

/**
 * First-party built-in integration manifests.
 * Every major optional subsystem of Noruj CMS is declared here with its exact
 * security scopes, outbound hosts, CSP origins, and secret vault slots.
 */
export const YOUTUBE_INTEGRATION_MANIFEST: IntegrationManifest = {
	id: 'youtube',
	name: 'YouTube Channel',
	version: '1.0.0',
	description: 'Sync videos, Shorts, playlists, and channel stats to your public site with privacy-enhanced embeds.',
	author: 'Noruj CMS',
	category: 'media',
	kind: 'builtin',
	icon: 'video',
	permissions: {
		scopes: ['db:scoped', 'secrets', 'network:outbound', 'cms:settings', 'public:route'],
		outboundHosts: ['www.googleapis.com'],
		csp: {
			frameSrc: ['https://www.youtube-nocookie.com'],
			imgSrc: ['https://i.ytimg.com']
		}
	},
	secrets: [
		{
			key: 'YOUTUBE_API_KEY',
			label: 'YouTube Data API Key',
			description: 'Optional per-user override for channel stats & playlist syncing.',
			placeholder: 'AIza…',
			envFallback: 'YOUTUBE_API_KEY'
		}
	],
	publicRoutes: ['/videos'],
	hasCustomSettingsUi: true,
	defaultEnabled: true
};

export const AI_RAG_INTEGRATION_MANIFEST: IntegrationManifest = {
	id: 'ai-rag',
	name: 'AI & RAG Assistant',
	version: '1.0.0',
	description: 'Workspace AI writing assistant with OpenRouter, OpenAI-compatible APIs, or Workers AI plus RAG search.',
	author: 'Noruj CMS',
	category: 'ai',
	kind: 'builtin',
	icon: 'sparkles',
	permissions: {
		scopes: ['db:scoped', 'secrets', 'network:outbound', 'cms:settings'],
		outboundHosts: ['openrouter.ai', 'api.openai.com']
	},
	secrets: [
		{
			key: 'OPENROUTER_API_KEY',
			label: 'OpenRouter API Key',
			description: 'Optional key for OpenRouter models (stored encrypted in vault).',
			placeholder: 'sk-or-…',
			envFallback: 'OPENROUTER_API_KEY'
		}
	],
	navLinks: [{ label: 'AI & RAG', href: '/settings#ai', area: 'settings' }],
	defaultEnabled: true
};

export const MCP_INTEGRATION_MANIFEST: IntegrationManifest = {
	id: 'mcp',
	name: 'MCP Server (OAuth 2.1)',
	version: '1.0.0',
	description: 'Expose workspace docs, projects, and Site Builder tools securely to AI agents over MCP with OAuth 2.1 + PKCE.',
	author: 'Noruj CMS',
	category: 'developer',
	kind: 'builtin',
	icon: 'plug',
	permissions: {
		scopes: ['db:scoped', 'mcp:tools', 'cms:settings']
	},
	navLinks: [{ label: 'MCP', href: '/settings#mcp', area: 'settings' }],
	defaultEnabled: true
};

export const LAB_PUBLISHER_INTEGRATION_MANIFEST: IntegrationManifest = {
	id: 'lab-publisher',
	name: 'Studio Publisher',
	version: '1.0.0',
	description: 'Publish articles, builds, and case studies with custom routes and categories on /studio.',
	author: 'Noruj CMS',
	category: 'publishing',
	kind: 'builtin',
	icon: 'globe',
	permissions: {
		scopes: ['db:scoped', 'public:route', 'cms:settings']
	},
	navLinks: [
		{ label: 'Posts', href: '/web/content', area: 'web' }
	],
	publicRoutes: ['/studio'],
	defaultEnabled: true
};

export const PROJECTS_INTEGRATION_MANIFEST: IntegrationManifest = {
	id: 'projects',
	name: 'Projects & Issue Tracker',
	version: '1.0.0',
	description: 'Jira-lite project databases with keys, sprints, Kanban boards, filters, and doc-to-issue linking.',
	author: 'Noruj CMS',
	category: 'productivity',
	kind: 'builtin',
	icon: 'kanban',
	permissions: {
		scopes: ['db:scoped', 'cms:settings']
	},
	defaultEnabled: true
};

export const REMINDERS_INTEGRATION_MANIFEST: IntegrationManifest = {
	id: 'reminders',
	name: 'Personal Reminders',
	version: '1.0.0',
	description: 'Schedule personal nudges attached to workspace pages with optional browser notifications.',
	author: 'Noruj CMS',
	category: 'productivity',
	kind: 'builtin',
	icon: 'bell',
	permissions: {
		scopes: ['db:scoped', 'cms:settings']
	},
	navLinks: [{ label: 'Reminders', href: '/settings#reminders', area: 'settings' }],
	defaultEnabled: true
};

export const STORAGE_R2_INTEGRATION_MANIFEST: IntegrationManifest = {
	id: 'storage-r2',
	name: 'Media Library (R2)',
	version: '1.1.0',
	description: 'Store and serve uploaded images, attachments, and brand assets on Cloudflare R2. Supports API credentials configured in UI with automatic fallback to .env / Worker FILES binding.',
	author: 'Noruj CMS',
	category: 'storage',
	kind: 'builtin',
	icon: 'hard-drive',
	permissions: {
		scopes: ['db:scoped', 'secrets', 'network:outbound', 'cms:settings', 'public:route'],
		outboundHosts: ['api.cloudflare.com']
	},
	fields: [
		{
			key: 'accountId',
			label: 'Cloudflare Account ID',
			type: 'text',
			placeholder: '32-char account ID',
			description: 'Optional override for R2 API testing. Falls back to CLOUDFLARE_ACCOUNT_ID in .env or Worker FILES binding.'
		},
		{
			key: 'bucketName',
			label: 'R2 Bucket Name',
			type: 'text',
			placeholder: 'my-media-bucket',
			description: 'Optional R2 bucket name. Falls back to R2_BUCKET_NAME in .env or Worker FILES binding.'
		},
		{
			key: 'publicBaseUrl',
			label: 'Public Media Base URL',
			type: 'url',
			placeholder: 'https://media.yourdomain.com',
			description: 'Optional custom domain for publicly served assets.'
		}
	],
	secrets: [
		{
			key: 'R2_API_TOKEN',
			label: 'R2 API Token',
			placeholder: 'cf_…',
			description: 'Cloudflare API Token with R2 Read/Write permission (stored encrypted in vault). Falls back to R2_API_TOKEN / CLOUDFLARE_API_TOKEN in .env.',
			envFallback: 'R2_API_TOKEN'
		}
	],
	navLinks: [{ label: 'Media', href: '/web/media', area: 'web' }],
	defaultEnabled: true
};

export const RESEND_INTEGRATION_MANIFEST: IntegrationManifest = {
	id: 'resend',
	name: 'Resend Email Alerts',
	version: '1.0.0',
	description: 'Send email alerts via Resend for scheduled reminders, due project tasks, and published posts.',
	author: 'Noruj CMS',
	category: 'productivity',
	kind: 'builtin',
	icon: 'bell',
	permissions: {
		scopes: ['secrets', 'network:outbound', 'cms:settings'],
		outboundHosts: ['api.resend.com']
	},
	fields: [
		{
			key: 'fromEmail',
			label: 'From email',
			type: 'text',
			placeholder: 'alerts@yourdomain.com',
			description: 'Verified sender address in your Resend account.'
		},
		{
			key: 'recipientEmail',
			label: 'Recipient email',
			type: 'text',
			placeholder: 'you@yourdomain.com',
			description: 'Where reminder and schedule alert emails will be sent.'
		}
	],
	secrets: [
		{
			key: 'RESEND_API_KEY',
			label: 'Resend API Key',
			placeholder: 're_…',
			description: 'Encrypted in the AES-GCM secret vault and never exposed to the browser.'
		}
	],
	defaultEnabled: false
};

export const FORMS_INTEGRATION_MANIFEST: IntegrationManifest = {
	id: 'forms',
	name: 'Forms & Data Collection',
	version: '1.0.0',
	description: 'Build custom forms (contact, waitlist, quote, newsletter, surveys), embed them in any page, manage submissions with full CRUD, and optionally sync rows to a Project.',
	author: 'Noruj CMS',
	category: 'publishing',
	kind: 'builtin',
	icon: 'inbox',
	permissions: {
		scopes: ['db:scoped', 'secrets', 'mcp:tools', 'web:blocks', 'cms:settings', 'public:route', 'network:outbound'],
		csp: {
			scriptSrc: ['https://challenges.cloudflare.com'],
			connectSrc: ['https://challenges.cloudflare.com'],
			frameSrc: ['https://challenges.cloudflare.com']
		}
	},
	fields: [
		{
			key: 'turnstileSiteKey',
			label: 'Turnstile Site Key',
			type: 'text',
			placeholder: '0x4AAA…',
			description: 'Optional public Cloudflare Turnstile site key rendered on forms.'
		},
		{
			key: 'defaultRateLimitPerHour',
			label: 'Default rate limit / hour',
			type: 'number',
			defaultValue: 10,
			description: 'Default max submissions per IP/email per hour for new forms.'
		},
		{
			key: 'defaultRetentionDays',
			label: 'Default retention (days)',
			type: 'number',
			defaultValue: 365,
			description: 'Optional retention window before old submissions can be purged.'
		}
	],
	secrets: [
		{
			key: 'TURNSTILE_SECRET_KEY',
			label: 'Turnstile Secret Key',
			description: 'Server-side secret for verifying Cloudflare Turnstile tokens on form submissions.',
			envFallback: 'TURNSTILE_SECRET_KEY'
		},
		{
			key: 'WEBHOOK_SIGNING_SECRET',
			label: 'Webhook Signing Secret',
			description: 'Optional HMAC-SHA256 secret used to sign outbound form submission webhooks.'
		}
	],
	navLinks: [{ label: 'Forms', href: '/web/forms', area: 'web' }],
	defaultEnabled: true
};

export const BUILTIN_INTEGRATIONS: readonly IntegrationManifest[] = [
	YOUTUBE_INTEGRATION_MANIFEST,
	AI_RAG_INTEGRATION_MANIFEST,
	MCP_INTEGRATION_MANIFEST,
	LAB_PUBLISHER_INTEGRATION_MANIFEST,
	FORMS_INTEGRATION_MANIFEST,
	PROJECTS_INTEGRATION_MANIFEST,
	REMINDERS_INTEGRATION_MANIFEST,
	RESEND_INTEGRATION_MANIFEST,
	STORAGE_R2_INTEGRATION_MANIFEST
];

/** Reference declarative integrations users can install later directly from /web/integrations. */
export const STRIPE_PAYMENTS_REFERENCE_MANIFEST: IntegrationManifest = {
	id: 'payments-stripe',
	name: 'Stripe Payments',
	version: '1.0.0',
	description: 'Accept one-time payments and subscriptions via Stripe Checkout with signed inbound webhooks.',
	author: 'Noruj CMS (Reference)',
	category: 'payments',
	kind: 'declarative',
	icon: 'credit-card',
	permissions: {
		scopes: ['secrets', 'network:outbound', 'webhooks:inbound', 'web:blocks'],
		outboundHosts: ['api.stripe.com'],
		csp: {
			scriptSrc: ['https://js.stripe.com'],
			connectSrc: ['https://api.stripe.com'],
			frameSrc: ['https://js.stripe.com']
		},
		permissionsPolicy: ['payment=(self)'],
		csrfExemptPaths: ['/api/public/integrations/payments-stripe/webhook']
	},
	secrets: [
		{
			key: 'STRIPE_SECRET_KEY',
			label: 'Stripe Secret Key',
			description: 'Restricted or secret API key stored encrypted in the vault.',
			placeholder: 'sk_live_…'
		},
		{
			key: 'WEBHOOK_SECRET',
			label: 'Webhook Signing Secret',
			description: 'Used to verify HMAC-SHA256 signatures on /api/public/integrations/payments-stripe/webhook.',
			placeholder: 'whsec_…'
		}
	],
	defaultEnabled: false
};

export function getBuiltinIntegration(id: string): IntegrationManifest | undefined {
	return BUILTIN_INTEGRATIONS.find((item) => item.id === id);
}
