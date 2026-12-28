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
	name: 'Lab Publisher & Contact Inbox',
	version: '1.0.0',
	description: 'Publish articles, builds, and case studies with custom routes, categories, and a Turnstile-protected contact inbox.',
	author: 'Noruj CMS',
	category: 'publishing',
	kind: 'builtin',
	icon: 'globe',
	permissions: {
		scopes: ['db:scoped', 'secrets', 'public:route', 'cms:settings'],
		csp: {
			scriptSrc: ['https://challenges.cloudflare.com'],
			connectSrc: ['https://challenges.cloudflare.com'],
			frameSrc: ['https://challenges.cloudflare.com']
		}
	},
	secrets: [
		{
			key: 'TURNSTILE_SECRET_KEY',
			label: 'Turnstile Secret Key',
			description: 'Server-side secret for contact form spam protection.',
			envFallback: 'TURNSTILE_SECRET_KEY'
		}
	],
	navLinks: [
		{ label: 'Posts', href: '/web/content', area: 'web' },
		{ label: 'Inbox', href: '/web/inbox', area: 'web' }
	],
	publicRoutes: ['/lab'],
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
	version: '1.0.0',
	description: 'Store and serve uploaded images, attachments, and brand assets on Cloudflare R2.',
	author: 'Noruj CMS',
	category: 'storage',
	kind: 'builtin',
	icon: 'hard-drive',
	permissions: {
		scopes: ['db:scoped', 'cms:settings', 'public:route']
	},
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

export const BUILTIN_INTEGRATIONS: readonly IntegrationManifest[] = [
	YOUTUBE_INTEGRATION_MANIFEST,
	AI_RAG_INTEGRATION_MANIFEST,
	MCP_INTEGRATION_MANIFEST,
	LAB_PUBLISHER_INTEGRATION_MANIFEST,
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
