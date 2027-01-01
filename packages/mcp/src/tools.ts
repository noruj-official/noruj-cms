import { previewPath } from '#ui/preview-path.js';
import { inspectLayout, layoutGuide, prepareLayout } from './layout.js';
import { BLOCK_ARRAY_SCHEMA, BLOCK_ONEOF_SCHEMA, BLOCK_PATCH_SCHEMA } from './block-schemas.js';
import { env } from 'cloudflare:workers';
import {
	BLOCK_PRESETS
} from '#ui/blocks.js';
import {
	validateCustomNodes
} from '#ui/custom-blocks.js';
import { categoryInputSchema, labPublishInputSchema, siteRouteInputSchema } from '#lib/lab.js';
import { createPageSchema, createRowSchema, movePageSchema, updatePageSchema, updateRowSchema } from '#lib/schemas.js';
import {
	compareLabEntryWithLive,
	deleteContactMessage,
	deleteLabCategory,
	deleteLabEntry,
	deleteSiteRoute,
	discardLabEntryDraft,
	listContactMessages,
	listLabCategories,
	listLabEntryRevisions,
	getEditorialLabEntry,
	listLabEntries,
	listSiteRoutes,
	publishLabEntry,
	restoreLabEntryRevision,
	setLabEntryStatus,
	upsertLabCategory,
	upsertSiteRoute
} from '#lib/server/lab.js';
import {
	FORM_STATUS_VALUES,
	FORM_SUBMISSION_STATUSES,
	type FormField,
	type FormPresetId,
	type FormStatus,
	type FormSubmissionStatus
} from '#ui/forms.js';
import {
	createForm,
	createFormSubmission,
	deleteForm,
	deleteFormSubmissions,
	exportFormSubmissionsCsv,
	getFormById,
	getFormBySlug,
	getFormSubmission,
	listFormSubmissions,
	listForms,
	updateForm,
	updateFormSubmission,
	validateSubmissionData
} from '#lib/server/forms.js';
import {
	listIntegrations,
	listWebhookEvents,
	setIntegrationEnabled,
	updateIntegrationConfig
} from '#lib/server/integrations/registry.js';
import { signPreviewToken } from '#lib/server/preview-token.js';
import {
	createSprint,
	enableProjectKey,
	linkDocAndIssue,
	listLinkedDocsForProject,
	listLinkedIssuesForDoc,
	listSprints,
	setSprintStatus,
	unlinkDocAndIssue
} from '#lib/server/projects.js';
import { createReminder, deleteReminder, listReminders, updateReminder } from '#lib/server/reminders.js';
import { createRow, deleteRow, getRow, listRows, updateRow } from '#lib/server/rows.js';
import { searchWorkspace } from '#lib/server/search.js';
import { enableShareForPage, getShareForPage, revokeShareForPage } from '#lib/server/sharing.js';
import { getSiteContent, saveSiteContent } from '#lib/server/site-content.js';
import {
	createSitePage,
	createSitePageSchema,
	deleteSitePage,
	getSitePageById,
	listPageRevisions,
	restorePageRevision,
	listSitePages,
	updateSitePage,
	updateSitePageSchema
} from '#lib/server/site-pages.js';
import {
	createSiteRedirect,
	deleteSiteRedirect,
	listSiteRedirects,
	redirectCreateSchema,
	redirectUpdateSchema,
	updateSiteRedirect
} from '#lib/server/site-redirects.js';
import {
	getTaxonomyLabels,
	getYouTubeSettings,
	saveTaxonomyLabels,
	saveYouTubeSettings
} from '#lib/server/site-settings.js';
import { getSiteTheme, saveSiteTheme, siteThemeSchema } from '#lib/server/site-theme.js';
import { listUserTemplates, useTemplate } from '#lib/server/templates.js';
import { listTrashDetailed, restoreAll } from '#lib/server/trash.js';
import { createManualVersion, listVersions, restoreVersion } from '#lib/server/versions.js';
import {
	createPage,
	duplicatePage,
	getPage,
	listPages,
	movePage,
	restorePage,
	trashPage,
	updatePage
} from '#lib/server/workspace.js';
import { scopeAllowsWrite, type McpUser } from './oauth.js';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';

function requireSiteOwner(user: McpUser, area: string): void {
	if (user.email.toLowerCase() !== publicSiteOwnerEmail()) {
		throw new Error(`Only the site owner can manage ${area}.`);
	}
}

export interface McpToolAnnotations {
	readOnlyHint?: boolean;
	destructiveHint?: boolean;
	idempotentHint?: boolean;
	openWorldHint?: boolean;
}

export interface McpToolDef {
	name: string;
	description: string;
	inputSchema: Record<string, unknown>;
	annotations?: McpToolAnnotations;
	write?: boolean;
	handler: (args: Record<string, unknown>, user: McpUser) => Promise<unknown>;
}

const asString = (v: unknown): string => (typeof v === 'string' ? v : '');
const asOptString = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
const asBool = (v: unknown): boolean | undefined => (typeof v === 'boolean' ? v : undefined);
const asNumber = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

function collectBlockWarnings(rawBlocks: unknown): string[] {
	if (!Array.isArray(rawBlocks)) return [];
	const warnings: string[] = [];
	for (let i = 0; i < rawBlocks.length; i++) {
		const b = rawBlocks[i];
		if (!b || typeof b !== 'object') {
			warnings.push(`Block at index ${i} is not an object and was skipped.`);
			continue;
		}
		const obj = b as Record<string, unknown>;
		if (obj.type === 'custom') {
			const res = validateCustomNodes(obj.nodes);
			for (const w of res.warnings) {
				warnings.push(`Block[${i}] (${typeof obj.label === 'string' && obj.label ? obj.label : 'custom'}): ${w}`);
			}
		}
	}
	return warnings;
}

function requireDeleteConfirmation(
	args: Record<string, unknown>,
	action: string,
	target: string
): Record<string, unknown> | null {
	if (args.confirm === true) return null;
	return {
		deleted: false,
		requiresConfirmation: true,
		action,
		target,
		message: `Confirmation required before deleting ${target}. Ask the owner for explicit approval, then re-call ${action} with confirm: true.`
	};
}

function deepMerge(target: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
	const out: Record<string, unknown> = { ...target };
	for (const [key, val] of Object.entries(patch)) {
		if (
			val !== null &&
			typeof val === 'object' &&
			!Array.isArray(val) &&
			out[key] !== null &&
			typeof out[key] === 'object' &&
			!Array.isArray(out[key])
		) {
			out[key] = deepMerge(out[key] as Record<string, unknown>, val as Record<string, unknown>);
		} else {
			out[key] = val;
		}
	}
	return out;
}

const getPublicSiteUrl = (): string =>
	((env as unknown as Record<string, string | undefined>).SITE_URL ?? '').replace(/\/+$/, '');

const BLOCK_PRESET_IDS = BLOCK_PRESETS.map((p) => p.id);

async function saveBlocks(userId: string, page: { id: string; updatedAt: number }, blocks: { id: string }[]) {
	if (new Set(blocks.map(b => b.id)).size !== blocks.length) throw new Error('Duplicate block ID.');
	const input = updateSitePageSchema.parse({ blocks, expectedUpdatedAt: page.updatedAt });
	const result = await updateSitePage(userId, page.id, input);
	if (!result.ok) throw new Error(result.error);
	return result;
}

function protectLivePage(page: { status: string }, approved: boolean, field = 'status: published') {
	if (page.status === 'published' && approved !== true) {
		throw new Error(`Live page. Obtain approval and pass ${field} or edit a separate draft.`);
	}
}

const liveApproval = { type: 'boolean', description: 'Required on live pages. Set true only with explicit approval.' };

export const MCP_TOOLS: McpToolDef[] = [
	{
		name: 'site_layout_guide',
		description: 'Get native block examples and responsive spacing guidance before designing a page.',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		annotations: { readOnlyHint: true },
		handler: async () => layoutGuide()
	},
	{
		name: 'site_page_review',
		description: 'Dry-run a proposed page. Check spacing, visibility, anchors, links and image descriptions without saving.',
		inputSchema: {
			type: 'object', required: ['blocks'], additionalProperties: false,
			properties: { blocks: BLOCK_ARRAY_SCHEMA, chrome: { type: 'boolean', description: 'Use zero outer spacing for header or footer.' } }
		},
		annotations: { readOnlyHint: true },
		handler: async (args) => ({ ...inspectLayout(args.blocks, args.chrome === true), warnings: collectBlockWarnings(args.blocks) })
	},
	// ========================================================================= Overview & Search
	{
		name: 'cms_get_overview',
		description:
			'Get a complete overview of the Noruj CMS instance: owner identity, live site URL, theme (template/accent/mode), brand config, site pages, routes, redirects, Lab categories & entry counts, workspace docs/projects counts, and available design presets.',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		annotations: { readOnlyHint: true, idempotentHint: true },
		handler: async (_args, user) => {
			const [theme, content, sitePages, routes, redirects, categories, labels, youtube, labEntries, pages] =
				await Promise.all([
					getSiteTheme(user.id),
					getSiteContent(user.id),
					listSitePages(user.id),
					listSiteRoutes(env.DB),
					listSiteRedirects(user.id),
					listLabCategories(env.DB),
					getTaxonomyLabels(user.id),
					getYouTubeSettings(user.id),
					listLabEntries(env.DB, user.id),
					listPages(user.id)
				]);
			return {
				owner: { id: user.id, email: user.email, name: user.name },
				urls: { cms: env.BETTER_AUTH_URL, publicSite: getPublicSiteUrl() },
				theme,
				brand: content.brand,
				seo: content.seo,
				taxonomyLabels: labels,
				youtube,
				counts: {
					sitePages: sitePages.length,
					publishedSitePages: sitePages.filter((p) => p.liveSlug || p.status === 'published').length,
					routes: routes.length,
					redirects: redirects.length,
					categories: categories.length,
					labEntries: labEntries.length,
					publishedLabEntries: labEntries.filter((e) => e.liveSlug || e.status === 'published').length,
					workspaceDocs: pages.filter((p) => p.kind === 'doc').length,
					workspaceProjects: pages.filter((p) => p.kind === 'project').length
				},
				sitePages,
				routes,
				availableTemplates: [
					'editorial-lab',
					'studio-float',
					'swiss-minimal',
					'tech-terminal',
					'magazine-serif',
					'bold-creator'
				],
				availableAccents: ['terracotta', 'blue', 'emerald', 'violet', 'amber', 'rose'],
				availableModes: ['system', 'light', 'dark'],
				availableBlockPresets: BLOCK_PRESET_IDS
			};
		}
	},
	{
		name: 'cms_search',
		description: 'Full-text search across workspace docs, projects, and project issue rows.',
		inputSchema: {
			type: 'object',
			properties: {
				query: { type: 'string', description: 'Search query text' },
				limit: { type: 'number', description: 'Max results (default 20, max 50)' }
			},
			required: ['query'],
			additionalProperties: false
		},
		annotations: { readOnlyHint: true, idempotentHint: true },
		handler: async (args, user) => {
			const limit = Math.min(50, Math.max(1, Math.trunc(asNumber(args.limit) ?? 20)));
			return { hits: await searchWorkspace(user.id, asString(args.query), limit) };
		}
	},

	// ========================================================================= Site Design, Theme & Content
	{
		name: 'site_get_config',
		description:
			'Read the full public site configuration: theme (template, accent, defaultMode), complete site_content JSON (brand, seo, social, header, footer, home, about, videos, lab), taxonomy labels, and YouTube settings.',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		annotations: { readOnlyHint: true, idempotentHint: true },
		handler: async (_args, user) => {
			const [theme, content, taxonomyLabels, youtube] = await Promise.all([
				getSiteTheme(user.id),
				getSiteContent(user.id),
				getTaxonomyLabels(user.id),
				getYouTubeSettings(user.id)
			]);
			return { theme, content, taxonomyLabels, youtube };
		}
	},
	{
		name: 'site_update_theme',
		description:
			'Push a visual theme change live to the public site. Controls template (editorial-lab, studio-float, swiss-minimal, tech-terminal, magazine-serif, bold-creator), accent (terracotta, blue, emerald, violet, amber, rose), defaultMode (system, light, dark), and optional CSP-safe designTokens (hex colors, radius, fontPreset).',
		inputSchema: {
			type: 'object',
			properties: {
				template: {
					type: 'string',
					enum: ['editorial-lab', 'studio-float', 'swiss-minimal', 'tech-terminal', 'magazine-serif', 'bold-creator']
				},
				accent: {
					type: 'string',
					enum: ['terracotta', 'blue', 'emerald', 'violet', 'amber', 'rose']
				},
				defaultMode: {
					type: 'string',
					enum: ['system', 'light', 'dark']
				},
				designTokens: {
					type: 'object',
					description: 'Optional CSP-safe CSS custom property overrides',
					properties: {
						accentColor: { type: 'string', description: 'Hex color e.g. #e11d48' },
						bgColor: { type: 'string', description: 'Hex background color' },
						surfaceColor: { type: 'string', description: 'Hex surface color' },
						textColor: { type: 'string', description: 'Hex text color' },
						radius: { type: 'string', enum: ['none', 'sm', 'md', 'lg', 'xl'] },
						fontPreset: { type: 'string', enum: ['default', 'sans', 'serif', 'mono'] }
					},
					additionalProperties: false
				}
			},
			required: ['accent', 'defaultMode'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false, idempotentHint: true },
		write: true,
		handler: async (args, user) => {
			const current = await getSiteTheme(user.id);
			const parsed = siteThemeSchema.parse({
				accent: args.accent ?? current.accent,
				defaultMode: args.defaultMode ?? current.defaultMode,
				template: args.template ?? current.template,
				...(args.designTokens !== undefined ? { designTokens: args.designTokens } : {})
			});
			return { theme: await saveSiteTheme(user.id, parsed) };
		}
	},
	{
		name: 'site_update_content',
		description:
			'Update structured public site copy/config (brand, seo, social, header, footer, home, about, videos, lab). By default deep-merges your partial patch into the existing site_content object so omitted fields are preserved. Set replace=true to overwrite.',
		inputSchema: {
			type: 'object',
			properties: {
				content: { type: 'object', description: 'Partial or full site_content object' },
				replace: { type: 'boolean', description: 'If true, replaces instead of deep-merging (default false)' }
			},
			required: ['content'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false, idempotentHint: true },
		write: true,
		handler: async (args, user) => {
			const patch = (args.content && typeof args.content === 'object' ? args.content : {}) as Record<string, unknown>;
			const nextInput = args.replace
				? patch
				: deepMerge((await getSiteContent(user.id)) as unknown as Record<string, unknown>, patch);
			return { content: await saveSiteContent(user.id, nextInput) };
		}
	},
	{
		name: 'site_update_taxonomy_labels',
		description: 'Customize singular/plural taxonomy labels used across the public site (e.g. "Category"/"Categories" or "Topic"/"Topics").',
		inputSchema: {
			type: 'object',
			properties: {
				singular: { type: 'string' },
				plural: { type: 'string' }
			},
			required: ['singular', 'plural'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false, idempotentHint: true },
		write: true,
		handler: async (args, user) => {
			const singular = asString(args.singular).trim();
			const plural = asString(args.plural).trim();
			if (!singular || !plural) throw new Error('Both singular and plural labels are required.');
			return { taxonomyLabels: await saveTaxonomyLabels(user.id, { singular, plural }) };
		}
	},
	{
		name: 'site_update_youtube_settings',
		description: 'Configure the optional YouTube channel showcase integration (enable/disable, handle, custom route slug).',
		inputSchema: {
			type: 'object',
			properties: {
				enabled: { type: 'boolean' },
				channelHandle: { type: 'string' },
				routeSlug: { type: 'string' },
				clearApiKey: { type: 'boolean' }
			},
			required: ['channelHandle'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false, idempotentHint: true },
		write: true,
		handler: async (args, user) => {
			return {
				youtube: await saveYouTubeSettings(user.id, {
					enabled: asBool(args.enabled),
					channelHandle: asString(args.channelHandle),
					routeSlug: asOptString(args.routeSlug),
					clearApiKey: asBool(args.clearApiKey)
				})
			};
		}
	},

	// ========================================================================= Site Builder Pages
	{
		name: 'site_pages_list',
		description: 'List all Site Builder pages (including system pages like `home` and `about`, plus custom pages) with status, nav visibility, sortOrder, blockCount, and SEO summary.',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		annotations: { readOnlyHint: true, idempotentHint: true },
		handler: async (_args, user) => ({ pages: await listSitePages(user.id) })
	},
	{
		name: 'site_pages_get',
		description: 'Fetch a Site Builder page with its complete blocks array and SEO config by id or slug.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string', description: 'Page ID' },
				slug: { type: 'string', description: 'Page slug (e.g. home, about, _header, _footer, _videos, _blog, or custom slug)' }
			},
			additionalProperties: false
		},
		annotations: { readOnlyHint: true, idempotentHint: true },
		handler: async (args, user) => {
			const id = asOptString(args.id)?.trim();
			const slug = asOptString(args.slug)?.trim().toLowerCase();
			if (!id && !slug) throw new Error('Provide either id or slug.');
			if (id) {
				const page = await getSitePageById(user.id, id);
				if (!page) throw new Error('Site page not found.');
				return { page };
			}
			const match = (await listSitePages(user.id)).find((p) => p.slug === slug);
			if (!match) throw new Error(`Site page with slug "${slug}" not found.`);
			const page = await getSitePageById(user.id, match.id);
			if (!page) throw new Error('Site page not found.');
			return { page };
		}
	},
	{
		name: 'site_pages_create',
		description: 'Create a new custom Site Builder page with structured blocks (including `type: "custom"` declarative layout trees with live video/blog feeds). Read `noruj://guide/builder-blocks` or call site_layout_guide for all 18 examples. Prefer native blocks and compact spacing. Returns `warnings` if any custom block nodes, props, styles, or URLs were stripped.',
		inputSchema: {
			type: 'object',
			properties: {
				title: { type: 'string' },
				slug: { type: 'string' },
				description: { type: 'string' },
				status: { type: 'string', enum: ['draft', 'published'] },
				showInNav: { type: 'boolean' },
				sortOrder: { type: 'number' },
				seo: { type: 'object' },
				blocks: BLOCK_ARRAY_SCHEMA
			},
			required: ['title'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false },
		write: true,
		handler: async (args, user) => {
			const warnings = collectBlockWarnings(args.blocks);
			const parsed = createSitePageSchema.parse(args);
			parsed.blocks = prepareLayout(parsed.blocks, parsed.slug === '_header' || parsed.slug === '_footer');
			const res = await createSitePage(user.id, parsed);
			if (!res.ok) throw new Error(res.error);
			return { page: res.page, ...(warnings.length > 0 ? { warnings } : {}) };
		}
	},
	{
		name: 'site_pages_update',
		description: 'Set status to draft for private changes, including on live pages. Publish only after approval using status published and expectedUpdatedAt from site_pages_get. Update a Site Builder page (title, slug, description, status, showInNav, sortOrder, seo, or blocks). System page slugs (`home`, `about`) cannot be renamed. Chrome slots (`_header`, `_footer`, `_videos`, `_blog`) preserve their leading underscore. Returns `warnings` if any custom block nodes, props, styles, or URLs were stripped.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string' },
				expectedUpdatedAt: { type: 'integer', description: 'Timestamp returned by site_pages_get to detect stale changes.' },
				title: { type: 'string' },
				slug: { type: 'string' },
				description: { type: 'string' },
				status: { type: 'string', enum: ['draft', 'published'] },
				showInNav: { type: 'boolean' },
				sortOrder: { type: 'number' },
				seo: { type: 'object' },
				blocks: BLOCK_ARRAY_SCHEMA
			},
			required: ['id'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false, idempotentHint: true },
		write: true,
		handler: async (args, user) => {
			const { id, ...rest } = args;
			const warnings = collectBlockWarnings(rest.blocks);
			const parsed = updateSitePageSchema.omit({ unpublish: true }).parse(rest);
			const page = await getSitePageById(user.id, asString(id));
			if (!page) throw new Error('Site page not found.');
			if (!parsed.status) protectLivePage(page, false, 'status: draft or status: published');
			if (parsed.blocks) parsed.blocks = prepareLayout(parsed.blocks, page.slug === '_header' || page.slug === '_footer');
			parsed.expectedUpdatedAt ??= page.updatedAt;
			const res = await updateSitePage(user.id, page.id, parsed);
			if (!res.ok) throw new Error(res.error);
			return { page: res.page, ...(warnings.length > 0 ? { warnings } : {}) };
		}
	},
	{
		name: 'site_pages_history',
		description: 'List the live version and up to 30 prior published versions for a page or slot.',
		inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false },
		annotations: { readOnlyHint: true },
		handler: async (args, user) => ({ revisions: await listPageRevisions(user.id, asString(args.id)) })
	},
	{
		name: 'site_pages_restore_draft',
		description: 'Replace the current working draft with a published revision after confirmation. The live page is unchanged.',
		inputSchema: {
			type: 'object', additionalProperties: false, required: ['id', 'revision', 'expectedUpdatedAt', 'confirm'],
			properties: { id: { type: 'string' }, revision: { type: 'integer' }, expectedUpdatedAt: { type: 'integer' }, confirm: { type: 'boolean' } }
		},
		annotations: { destructiveHint: true },
		write: true,
		handler: async (args, user) => {
			const revision = asNumber(args.revision);
			const expected = asNumber(args.expectedUpdatedAt);
			if (args.confirm !== true || revision === undefined || expected === undefined) {
				throw new Error('Confirm replacement of the draft and provide revision and expectedUpdatedAt.');
			}
			const result = await restorePageRevision(user.id, asString(args.id), revision, expected);
			if (!result.ok) throw new Error(result.error);
			return { page: result.page };
		}
	},
	{
		name: 'site_pages_delete',
		description: 'Delete a non-system custom Site Builder page. Requires `confirm: true` after obtaining explicit user approval.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string' },
				confirm: { type: 'boolean', description: 'Set to true only after explicit user confirmation to delete.' }
			},
			required: ['id'],
			additionalProperties: false
		},
		annotations: { destructiveHint: true },
		write: true,
		handler: async (args, user) => {
			const id = asString(args.id);
			const gate = requireDeleteConfirmation(args, 'site_pages_delete', `site page "${id}"`);
			if (gate) return gate;
			const res = await deleteSitePage(user.id, id);
			if (!res.ok) throw new Error(res.error);
			return { deleted: true, id };
		}
	},
	{
		name: 'site_block_add',
		description: 'Insert a single block into a Site Builder page at an optional index (defaults to appending at the end) without sending the full blocks array.',
		inputSchema: {
			type: 'object',
			properties: {
				pageId: { type: 'string' },
				publish: liveApproval,
				block: BLOCK_ONEOF_SCHEMA,
				index: { type: 'number', description: 'Optional 0-based insertion index. Omit to append.' }
			},
			required: ['pageId', 'block'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false },
		write: true,
		handler: async (args, user) => {
			const page = await getSitePageById(user.id, asString(args.pageId));
			if (!page) throw new Error('Site page not found.');
			protectLivePage(page, args.publish === true, 'publish: true');
			const rawBlock = args.block;
			const warnings = collectBlockWarnings([rawBlock]);
			const sanitizedNew = prepareLayout([rawBlock], page.slug === '_header' || page.slug === '_footer');
			if (sanitizedNew.length === 0) {
				throw new Error('Block is invalid or has an unknown type.');
			}
			const nextBlocks = [...page.blocks];
			const idx = asNumber(args.index);
			if (idx !== undefined && idx >= 0 && idx <= nextBlocks.length) {
				nextBlocks.splice(Math.trunc(idx), 0, sanitizedNew[0]);
			} else {
				nextBlocks.push(sanitizedNew[0]);
			}
			const res = await saveBlocks(user.id, page, nextBlocks);
			return { page: res.page, blockId: sanitizedNew[0].id, ...(warnings.length > 0 ? { warnings } : {}) };
		}
	},
	{
		name: 'site_block_update',
		description: 'Patch or replace a single block by blockId on a Site Builder page without re-sending the entire blocks array.',
		inputSchema: {
			type: 'object',
			properties: {
				pageId: { type: 'string' },
				publish: liveApproval,
				blockId: { type: 'string' },
				block: { ...BLOCK_PATCH_SCHEMA, description: 'Fields to merge/replace on the target block.' }
			},
			required: ['pageId', 'blockId', 'block'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false, idempotentHint: true },
		write: true,
		handler: async (args, user) => {
			const page = await getSitePageById(user.id, asString(args.pageId));
			if (!page) throw new Error('Site page not found.');
			protectLivePage(page, args.publish === true, 'publish: true');
			const blockId = asString(args.blockId);
			const idx = page.blocks.findIndex((b) => b.id === blockId);
			if (idx === -1) throw new Error(`Block "${blockId}" not found on page.`);
			const current = page.blocks[idx] as unknown as Record<string, unknown>;
			const patch = args.block && typeof args.block === 'object' ? (args.block as Record<string, unknown>) : {};
			const merged = { ...current, ...patch, id: blockId };
			const warnings = collectBlockWarnings([merged]);
			const sanitizedOne = prepareLayout([merged]);
			if (sanitizedOne.length === 0) throw new Error('Updated block is invalid.');
			const nextBlocks = [...page.blocks];
			nextBlocks[idx] = sanitizedOne[0];
			const res = await saveBlocks(user.id, page, nextBlocks);
			return { page: res.page, blockId, ...(warnings.length > 0 ? { warnings } : {}) };
		}
	},
	{
		name: 'site_block_move',
		description: 'Reorder a block within a Site Builder page by moving blockId to a new 0-based index.',
		inputSchema: {
			type: 'object',
			properties: {
				pageId: { type: 'string' },
				publish: liveApproval,
				blockId: { type: 'string' },
				toIndex: { type: 'number' }
			},
			required: ['pageId', 'blockId', 'toIndex'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false, idempotentHint: true },
		write: true,
		handler: async (args, user) => {
			const page = await getSitePageById(user.id, asString(args.pageId));
			if (!page) throw new Error('Site page not found.');
			protectLivePage(page, args.publish === true, 'publish: true');
			const blockId = asString(args.blockId);
			const fromIdx = page.blocks.findIndex((b) => b.id === blockId);
			if (fromIdx === -1) throw new Error(`Block "${blockId}" not found on page.`);
			const nextBlocks = [...page.blocks];
			const [item] = nextBlocks.splice(fromIdx, 1);
			const target = Math.max(0, Math.min(nextBlocks.length, Math.trunc(asNumber(args.toIndex) ?? 0)));
			nextBlocks.splice(target, 0, item);
			const res = await saveBlocks(user.id, page, nextBlocks);
			return { page: res.page, blockId, toIndex: target };
		}
	},
	{
		name: 'site_block_remove',
		description: 'Remove a single block from a Site Builder page by blockId. Requires `confirm: true` after obtaining explicit user approval.',
		inputSchema: {
			type: 'object',
			properties: {
				pageId: { type: 'string' },
				publish: liveApproval,
				blockId: { type: 'string' },
				confirm: { type: 'boolean', description: 'Set to true only after explicit user confirmation to remove the block.' }
			},
			required: ['pageId', 'blockId'],
			additionalProperties: false
		},
		annotations: { destructiveHint: true },
		write: true,
		handler: async (args, user) => {
			const pageId = asString(args.pageId);
			const blockId = asString(args.blockId);
			const gate = requireDeleteConfirmation(args, 'site_block_remove', `block "${blockId}" on page "${pageId}"`);
			if (gate) return gate;
			const page = await getSitePageById(user.id, pageId);
			if (!page) throw new Error('Site page not found.');
			protectLivePage(page, args.publish === true, 'publish: true');
			const nextBlocks = page.blocks.filter((b) => b.id !== blockId);
			if (nextBlocks.length === page.blocks.length) throw new Error(`Block "${blockId}" not found on page.`);
			const res = await saveBlocks(user.id, page, nextBlocks);
			return { deleted: true, pageId, blockId, page: res.page };
		}
	},
	{
		name: 'site_pages_apply_preset',
		description: `Append or replace a Site Builder page's blocks using a curated preset: ${BLOCK_PRESET_IDS.join(', ')}.`,
		inputSchema: {
			type: 'object',
			properties: {
				pageId: { type: 'string' },
				publish: liveApproval,
				presetId: { type: 'string', enum: BLOCK_PRESET_IDS },
				mode: { type: 'string', enum: ['append', 'replace'], description: 'Default: append' }
			},
			required: ['pageId', 'presetId'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false },
		write: true,
		handler: async (args, user) => {
			const page = await getSitePageById(user.id, asString(args.pageId));
			if (!page) throw new Error('Site page not found.');
			protectLivePage(page, args.publish === true, 'publish: true');
			const preset = BLOCK_PRESETS.find((p) => p.id === asString(args.presetId));
			if (!preset) throw new Error(`Unknown preset: ${asString(args.presetId)}`);
			const freshBlocks = preset.build();
			const nextBlocks =
				args.mode === 'replace'
					? freshBlocks
					: [...page.blocks, ...freshBlocks];
			const res = await saveBlocks(user.id, page, nextBlocks);
			return { page: res.page, presetApplied: preset.id };
		}
	},
	{
		name: 'site_block_validate',
		description: 'Dry-run validate a `custom` block node tree (checks node types, depth, count, URLs, and live data bindings) before saving.',
		inputSchema: {
			type: 'object',
			properties: {
				nodes: { type: 'array', items: { type: 'object' } }
			},
			required: ['nodes'],
			additionalProperties: false
		},
		annotations: { readOnlyHint: true, idempotentHint: true },
		handler: async (args) => {
			const validation = validateCustomNodes(args.nodes);
			return {
				valid: validation.warnings.length === 0,
				nodeCount: validation.nodeCount,
				maxDepth: validation.maxDepth,
				usesVideos: validation.usesVideos,
				usesEntries: validation.usesEntries,
				warnings: validation.warnings,
				sanitizedNodes: validation.nodes
			};
		}
	},
	{
		name: 'site_chrome_set',
		description: 'Create, update, publish, or reset a global site chrome/page slot (`_header`, `_footer`, `_videos`, or `_blog`) using structured or `custom` blocks. Read `noruj://guide/builder-blocks` for chrome and live feed primitives.',
		inputSchema: {
			type: 'object',
			properties: {
				slot: { type: 'string', enum: ['_header', '_footer', '_videos', '_blog'] },
				confirm: { type: 'boolean', description: 'Required for reset after owner approval.' },
				mode: { type: 'string', enum: ['set', 'reset'], description: 'Default: set. Reset removes custom blocks by setting draft with empty blocks so built-in UI is used.' },
				status: { type: 'string', enum: ['draft', 'published'], description: 'Defaults to draft, preserving any live version. Set published only with approval.' },
				blocks: BLOCK_ARRAY_SCHEMA
			},
			required: ['slot'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false, idempotentHint: true },
		write: true,
		handler: async (args, user) => {
			const slot = asString(args.slot);
			if (!['_header', '_footer', '_videos', '_blog'].includes(slot)) {
				throw new Error('slot must be one of: _header, _footer, _videos, _blog');
			}
			const titleMap: Record<string, string> = {
				_header: 'Site Header',
				_footer: 'Site Footer',
				_videos: 'Videos Page',
				_blog: 'Blog Page'
			};
			const existing = (await listSitePages(user.id)).find((p) => p.slug === slot);
			if (args.mode === 'reset') {
				if (args.confirm !== true) throw new Error('Reset clears this slot. Confirm with the owner and pass confirm: true.');
				if (!existing) return { slot, reset: true, page: null };
				const res = await updateSitePage(user.id, existing.id, { status: 'draft', blocks: [], expectedUpdatedAt: existing.updatedAt, unpublish: true });
				if (!res.ok) throw new Error(res.error);
				return { slot, reset: true, page: res.page };
			}
			if (args.status !== undefined && !['draft', 'published'].includes(asString(args.status))) throw new Error('Invalid status.');
			const status = args.status === 'published' ? 'published' : 'draft';
			const rawBlocks = Array.isArray(args.blocks) ? args.blocks : [];
			if (!rawBlocks.length) throw new Error('Provide blocks or use mode reset explicitly.');
			const warnings = collectBlockWarnings(rawBlocks);
			const sanitized = prepareLayout(rawBlocks, slot === '_header' || slot === '_footer');
			if (existing) {
				const res = await updateSitePage(user.id, existing.id, { status, blocks: sanitized, expectedUpdatedAt: existing.updatedAt });
				if (!res.ok) throw new Error(res.error);
				return { slot, page: res.page, ...(warnings.length > 0 ? { warnings } : {}) };
			}
			const res = await createSitePage(user.id, {
				title: titleMap[slot],
				slug: slot,
				description: `Custom ${titleMap[slot]} managed via Builder or MCP.`,
				status,
				showInNav: false,
				sortOrder: 999,
				seo: {},
				blocks: sanitized
			});
			if (!res.ok) throw new Error(res.error);
			return { slot, page: res.page, ...(warnings.length > 0 ? { warnings } : {}) };
		}
	},

	// ========================================================================= Site Routes & Redirects
	{
		name: 'site_routes_list',
		description: 'List all top-level public navigation/collection routes (e.g. lab, videos, about, custom collections).',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		annotations: { readOnlyHint: true, idempotentHint: true },
		handler: async (_, user) => {
			requireSiteOwner(user, 'site routes');
			return { routes: await listSiteRoutes(env.DB) };
		}
	},
	{
		name: 'site_routes_upsert',
		description: 'Create or update a top-level site route (collection, page, or builtin), including listing layout, category filter visibility, and previous slug aliases.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string' },
				slug: { type: 'string' },
				label: { type: 'string' },
				description: { type: 'string' },
				kind: { type: 'string', enum: ['collection', 'page', 'builtin'] },
				icon: { type: 'string' },
				sortOrder: { type: 'number' },
				visibleInNav: { type: 'boolean' },
				layout: { type: 'string', enum: ['grid', 'list'] },
				showCategoryFilters: { type: 'boolean' },
				previousSlugs: { type: 'array', items: { type: 'string' } }
			},
			required: ['slug', 'label'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false, idempotentHint: true },
		write: true,
		handler: async (args, user) => {
			requireSiteOwner(user, 'site routes');
			const parsed = siteRouteInputSchema.parse(args);
			return { route: await upsertSiteRoute(env.DB, parsed) };
		}
	},
	{
		name: 'site_routes_delete',
		description: 'Delete a non-builtin site route. Requires `confirm: true` after obtaining explicit user approval.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string' },
				confirm: { type: 'boolean', description: 'Set to true only after explicit user confirmation to delete.' }
			},
			required: ['id'],
			additionalProperties: false
		},
		annotations: { destructiveHint: true },
		write: true,
		handler: async (args, user) => {
			requireSiteOwner(user, 'site routes');
			const id = asString(args.id);
			const gate = requireDeleteConfirmation(args, 'site_routes_delete', `site route "${id}"`);
			if (gate) return gate;
			await deleteSiteRoute(env.DB, id, user.id);
			return { deleted: true, id };
		}
	},
	{
		name: 'site_redirects_list',
		description: 'List all configured URL redirects (301/302/308).',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		annotations: { readOnlyHint: true, idempotentHint: true },
		handler: async (_args, user) => ({ redirects: await listSiteRedirects(user.id) })
	},
	{
		name: 'site_redirects_create',
		description: 'Create a URL redirect (301, 302, or 308) served by the public site.',
		inputSchema: {
			type: 'object',
			properties: {
				fromPath: { type: 'string', description: 'Non-root path like /old-page' },
				toPath: { type: 'string', description: 'Relative path (/new-page) or http(s) URL' },
				statusCode: { type: 'number', enum: [301, 302, 308] },
				enabled: { type: 'boolean' }
			},
			required: ['fromPath', 'toPath'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false },
		write: true,
		handler: async (args, user) => ({
			redirect: await createSiteRedirect(user.id, redirectCreateSchema.parse(args))
		})
	},
	{
		name: 'site_redirects_update',
		description: 'Update an existing URL redirect.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string' },
				fromPath: { type: 'string' },
				toPath: { type: 'string' },
				statusCode: { type: 'number', enum: [301, 302, 308] },
				enabled: { type: 'boolean' }
			},
			required: ['id'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false, idempotentHint: true },
		write: true,
		handler: async (args, user) => ({
			redirect: await updateSiteRedirect(user.id, redirectUpdateSchema.parse(args))
		})
	},
	{
		name: 'site_redirects_delete',
		description: 'Delete a URL redirect. Requires `confirm: true` after obtaining explicit user approval.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string' },
				confirm: { type: 'boolean', description: 'Set to true only after explicit user confirmation to delete.' }
			},
			required: ['id'],
			additionalProperties: false
		},
		annotations: { destructiveHint: true },
		write: true,
		handler: async (args, user) => {
			const id = asString(args.id);
			const gate = requireDeleteConfirmation(args, 'site_redirects_delete', `redirect "${id}"`);
			if (gate) return gate;
			await deleteSiteRedirect(user.id, id);
			return { deleted: true, id };
		}
	},

	// ========================================================================= Studio Publisher, Categories & Inbox
	{
		name: 'studio_entries_list',
		description: 'List all Studio / public collection entries (both drafts and published). Legacy alias: lab_entries_list.',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		annotations: { readOnlyHint: true, idempotentHint: true },
		handler: async (_, user) => {
			requireSiteOwner(user, 'Studio posts');
			return { entries: await listLabEntries(env.DB, user.id) };
		}
	},
	{
		name: 'studio_entries_publish',
		description: 'Create or update a Studio / public collection entry (optionally linked to a workspace doc via sourcePageId or project row via sourceRowId). Save with status="draft" to keep the public version unchanged. Set status="published" to push it live immediately. Legacy alias: lab_entries_publish.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string' },
				sourcePageId: { type: 'string' },
				sourceRowId: { type: 'string' },
				routeId: { type: 'string', description: 'Collection route ID (default: lab)' },
				slug: { type: 'string' },
				category: { type: 'string' },
				title: { type: 'string' },
				summary: { type: 'string' },
				problem: { type: 'string' },
				components: {
					type: 'array',
					items: {
						type: 'object',
						properties: {
							name: { type: 'string' },
							costInr: { type: 'number' },
							note: { type: 'string' }
						},
						required: ['name']
					}
				},
				costInr: { type: 'number' },
				youtubeUrl: { type: 'string' },
				repoUrl: { type: 'string' },
				coverUrl: { type: 'string' },
				bodyMd: { type: 'string' },
				results: { type: 'string' },
				layoutMode: { type: 'string', enum: ['markdown', 'blocks', 'hybrid'], description: 'Post layout mode (default: markdown)' },
				blocks: { ...BLOCK_ARRAY_SCHEMA, description: 'Optional array of Site Builder blocks for blocks or hybrid posts' },
				seo: { type: 'object', description: 'Optional per-post SEO overrides (title, description, canonical, ogImageUrl, noindex)' },
				expectedUpdatedAt: { type: 'integer', description: 'Use updatedAt from studio_entries_list to reject stale changes.' },
				status: { type: 'string', enum: ['draft', 'published'] },
				featured: { type: 'boolean' }
			},
			required: ['category', 'title'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false },
		write: true,
		handler: async (args, user) => {
			requireSiteOwner(user, 'Studio posts');
			const parsed = labPublishInputSchema.parse(args);
			return { entry: await publishLabEntry(env.DB, user.id, parsed) };
		}
	},
	{
		name: 'studio_entries_set_status',
		description: 'Publish or unpublish (revert to draft) a Studio entry. Legacy alias: lab_entries_set_status.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string' },
				expectedUpdatedAt: { type: 'integer', description: 'Use updatedAt from studio_entries_list to reject stale changes.' },
				status: { type: 'string', enum: ['draft', 'published'] }
			},
			required: ['id', 'status'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false, idempotentHint: true },
		write: true,
		handler: async (args, user) => {
			requireSiteOwner(user, 'Studio posts');
			if (args.status !== 'published' && args.status !== 'draft') throw new Error('Invalid Studio status');
			return { entry: await setLabEntryStatus(env.DB, asString(args.id), args.status, user.id, asNumber(args.expectedUpdatedAt)) };
		}
	},
	{
		name: 'studio_entries_history',
		description: 'List the live version and up to 10 prior published versions for a Studio entry. Legacy alias: lab_entries_history.',
		inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false },
		annotations: { readOnlyHint: true, idempotentHint: true },
		handler: async (args, user) => {
			requireSiteOwner(user, 'Studio posts');
			return { revisions: await listLabEntryRevisions(env.DB, asString(args.id)) };
		}
	},
	{
		name: 'studio_entries_diff',
		description: 'Compare a Studio entry pending draft against its currently live release. Legacy alias: lab_entries_diff.',
		inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false },
		annotations: { readOnlyHint: true, idempotentHint: true },
		handler: async (args, user) => {
			requireSiteOwner(user, 'Studio posts');
			return { diff: await compareLabEntryWithLive(env.DB, user.id, asString(args.id)) };
		}
	},
	{
		name: 'studio_entries_restore_draft',
		description: 'Replace the current working draft of a Studio entry with a published revision after confirmation. The live post is unchanged. Legacy alias: lab_entries_restore_draft.',
		inputSchema: {
			type: 'object',
			additionalProperties: false,
			required: ['id', 'revision', 'expectedUpdatedAt', 'confirm'],
			properties: {
				id: { type: 'string' },
				revision: { type: 'integer' },
				expectedUpdatedAt: { type: 'integer', description: 'Use updatedAt from studio_entries_list to reject stale changes.' },
				confirm: { type: 'boolean', description: 'Set to true only after explicit user confirmation.' }
			}
		},
		annotations: { destructiveHint: true },
		write: true,
		handler: async (args, user) => {
			requireSiteOwner(user, 'Studio posts');
			const revision = asNumber(args.revision);
			const expected = asNumber(args.expectedUpdatedAt);
			if (args.confirm !== true || revision === undefined || expected === undefined) {
				throw new Error('Confirm replacement of the draft and provide revision and expectedUpdatedAt.');
			}
			return { entry: await restoreLabEntryRevision(env.DB, user.id, asString(args.id), revision, expected) };
		}
	},
	{
		name: 'studio_entries_discard_draft',
		description: 'Discard the pending working draft for a published Studio entry after confirmation, reverting to the live version. Legacy alias: lab_entries_discard_draft.',
		inputSchema: {
			type: 'object',
			additionalProperties: false,
			required: ['id', 'expectedUpdatedAt', 'confirm'],
			properties: {
				id: { type: 'string' },
				expectedUpdatedAt: { type: 'integer', description: 'Use updatedAt from studio_entries_list to reject stale changes.' },
				confirm: { type: 'boolean', description: 'Set to true only after explicit user confirmation.' }
			}
		},
		annotations: { destructiveHint: true },
		write: true,
		handler: async (args, user) => {
			requireSiteOwner(user, 'Studio posts');
			const expected = asNumber(args.expectedUpdatedAt);
			if (args.confirm !== true || expected === undefined) {
				throw new Error('Confirm discarding the draft and provide expectedUpdatedAt.');
			}
			return { entry: await discardLabEntryDraft(env.DB, user.id, asString(args.id), expected) };
		}
	},
	{
		name: 'studio_entries_delete',
		description: 'Delete a Studio entry permanently. Requires `confirm: true` after obtaining explicit user approval. Legacy alias: lab_entries_delete.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string' },
				confirm: { type: 'boolean', description: 'Set to true only after explicit user confirmation to delete.' }
			},
			required: ['id'],
			additionalProperties: false
		},
		annotations: { destructiveHint: true },
		write: true,
		handler: async (args, user) => {
			requireSiteOwner(user, 'Studio posts');
			const id = asString(args.id);
			const gate = requireDeleteConfirmation(args, 'studio_entries_delete', `studio entry "${id}"`);
			if (gate) return gate;
			await deleteLabEntry(env.DB, id);
			return { deleted: true, id };
		}
	},
	{
		name: 'studio_categories_list',
		description: 'List all Studio taxonomy categories with post counts. Legacy alias: lab_categories_list.',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		annotations: { readOnlyHint: true, idempotentHint: true },
		handler: async (_, user) => {
			requireSiteOwner(user, 'categories');
			return { categories: await listLabCategories(env.DB) };
		}
	},
	{
		name: 'studio_categories_upsert',
		description: 'Create or update a Studio category. Legacy alias: lab_categories_upsert.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string' },
				label: { type: 'string' },
				short: { type: 'string' },
				icon: { type: 'string' },
				sortOrder: { type: 'number' }
			},
			required: ['id', 'label', 'short'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false, idempotentHint: true },
		write: true,
		handler: async (args, user) => {
			requireSiteOwner(user, 'categories');
			return { category: await upsertLabCategory(env.DB, categoryInputSchema.parse(args)) };
		}
	},
	{
		name: 'studio_categories_delete',
		description: 'Delete a Studio category. Requires `confirm: true` after obtaining explicit user approval. Legacy alias: lab_categories_delete.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string' },
				confirm: { type: 'boolean', description: 'Set to true only after explicit user confirmation to delete.' }
			},
			required: ['id'],
			additionalProperties: false
		},
		annotations: { destructiveHint: true },
		write: true,
		handler: async (args, user) => {
			requireSiteOwner(user, 'categories');
			const id = asString(args.id);
			const gate = requireDeleteConfirmation(args, 'studio_categories_delete', `studio category "${id}"`);
			if (gate) return gate;
			await deleteLabCategory(env.DB, id);
			return { deleted: true, id };
		}
	},
	{
		name: 'studio_inbox_list',
		description: 'List contact form submissions sent through the public site. Legacy alias: lab_inbox_list.',
		inputSchema: {
			type: 'object',
			properties: { limit: { type: 'number' } },
			additionalProperties: false
		},
		annotations: { readOnlyHint: true, idempotentHint: true },
		handler: async (args, user) => {
			requireSiteOwner(user, 'the contact inbox');
			return {
				messages: await listContactMessages(env.DB, Math.min(200, Math.max(1, Math.trunc(asNumber(args.limit) ?? 50))))
			};
		}
	},
	{
		name: 'studio_inbox_delete',
		description: 'Delete a contact inbox message. Requires `confirm: true` after obtaining explicit user approval. Legacy alias: lab_inbox_delete.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string' },
				confirm: { type: 'boolean', description: 'Set to true only after explicit user confirmation to delete.' }
			},
			required: ['id'],
			additionalProperties: false
		},
		annotations: { destructiveHint: true },
		write: true,
		handler: async (args, user) => {
			requireSiteOwner(user, 'the contact inbox');
			const id = asString(args.id);
			const gate = requireDeleteConfirmation(args, 'studio_inbox_delete', `inbox message "${id}"`);
			if (gate) return gate;
			await deleteContactMessage(env.DB, id);
			return { deleted: true, id };
		}
	},

	// ========================================================================= Workspace Docs & Projects
	{
		name: 'workspace_pages_list',
		description: 'List all live workspace pages (docs and Jira-lite projects).',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		annotations: { readOnlyHint: true, idempotentHint: true },
		handler: async (_args, user) => ({ pages: await listPages(user.id) })
	},
	{
		name: 'workspace_pages_get',
		description: 'Read a full workspace doc or project (including content JSON, database schema, linked issues, and share status).',
		inputSchema: {
			type: 'object',
			properties: { id: { type: 'string' } },
			required: ['id'],
			additionalProperties: false
		},
		annotations: { readOnlyHint: true, idempotentHint: true },
		handler: async (args, user) => {
			const id = asString(args.id);
			const [page, share, linkedIssues, linkedDocs] = await Promise.all([
				getPage(user.id, id),
				getShareForPage(user.id, id),
				listLinkedIssuesForDoc(env.DB, user.id, id).catch(() => []),
				listLinkedDocsForProject(env.DB, user.id, id).catch(() => [])
			]);
			return { page, share, linkedIssues, linkedDocs };
		}
	},
	{
		name: 'workspace_pages_create',
		description: 'Create a new workspace doc or project database.',
		inputSchema: {
			type: 'object',
			properties: {
				kind: { type: 'string', enum: ['doc', 'project'] },
				title: { type: 'string' },
				parent_id: { type: ['string', 'null'] },
				icon: { type: ['string', 'null'] }
			},
			required: ['kind'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false },
		write: true,
		handler: async (args, user) => ({
			page: await createPage(user.id, createPageSchema.parse(args))
		})
	},
	{
		name: 'workspace_pages_update',
		description: 'Update a workspace doc or project (title, icon, favorite, content TipTap JSON, schema JSON).',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string' },
				title: { type: 'string' },
				icon: { type: ['string', 'null'] },
				cover_key: { type: ['string', 'null'] },
				favorite: { type: 'boolean' },
				content: { type: 'object' },
				schema: { type: 'object' }
			},
			required: ['id'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false, idempotentHint: true },
		write: true,
		handler: async (args, user) => {
			const { id, ...rest } = args;
			return { page: await updatePage(user.id, asString(id), updatePageSchema.parse(rest)) };
		}
	},
	{
		name: 'workspace_pages_move',
		description: 'Move a workspace page under a different parent or reorder it.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string' },
				parent_id: { type: ['string', 'null'] },
				before: { type: ['string', 'null'] },
				after: { type: ['string', 'null'] }
			},
			required: ['id'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false, idempotentHint: true },
		write: true,
		handler: async (args, user) => {
			const { id, ...rest } = args;
			return { page: await movePage(user.id, asString(id), movePageSchema.parse(rest)) };
		}
	},
	{
		name: 'workspace_pages_duplicate',
		description: 'Duplicate a workspace doc or project.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string' },
				title: { type: 'string' },
				include_children: { type: 'boolean' }
			},
			required: ['id'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false },
		write: true,
		handler: async (args, user) => ({
			page: await duplicatePage(user.id, asString(args.id), {
				include_children: asBool(args.include_children) ?? false
			})
		})
	},
	{
		name: 'workspace_pages_trash',
		description: 'Move a workspace page to trash (recoverable).',
		inputSchema: {
			type: 'object',
			properties: { id: { type: 'string' } },
			required: ['id'],
			additionalProperties: false
		},
		annotations: { destructiveHint: true },
		write: true,
		handler: async (args, user) => {
			await trashPage(user.id, asString(args.id));
			return { trashed: true, id: asString(args.id) };
		}
	},
	{
		name: 'workspace_pages_restore',
		description: 'Restore a trashed workspace page.',
		inputSchema: {
			type: 'object',
			properties: { id: { type: 'string' } },
			required: ['id'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false, idempotentHint: true },
		write: true,
		handler: async (args, user) => ({ page: await restorePage(user.id, asString(args.id)) })
	},
	{
		name: 'workspace_pages_versions',
		description: 'List version history, create a manual snapshot, or restore a previous version of a doc.',
		inputSchema: {
			type: 'object',
			properties: {
				pageId: { type: 'string' },
				action: { type: 'string', enum: ['list', 'snapshot', 'restore'] },
				versionId: { type: 'string' }
			},
			required: ['pageId', 'action'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false },
		write: true,
		handler: async (args, user) => {
			const pageId = asString(args.pageId);
			if (args.action === 'list') return { versions: await listVersions(user.id, pageId) };
			if (args.action === 'snapshot') return await createManualVersion(user.id, pageId);
			return await restoreVersion(user.id, pageId, asString(args.versionId));
		}
	},
	{
		name: 'workspace_pages_share',
		description: 'Enable, inspect, or revoke a public read-only share link (`/s/<token>`) for a workspace doc.',
		inputSchema: {
			type: 'object',
			properties: {
				pageId: { type: 'string' },
				action: { type: 'string', enum: ['get', 'enable', 'revoke'] }
			},
			required: ['pageId', 'action'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false },
		write: true,
		handler: async (args, user) => {
			const pageId = asString(args.pageId);
			if (args.action === 'get') return { share: await getShareForPage(user.id, pageId) };
			if (args.action === 'enable') return { share: await enableShareForPage(user.id, pageId) };
			await revokeShareForPage(user.id, pageId);
			return { revoked: true };
		}
	},

	// ========================================================================= Projects, Issues & Sprints
	{
		name: 'projects_rows_list',
		description: 'List all rows/issues in a project database.',
		inputSchema: {
			type: 'object',
			properties: { pageId: { type: 'string' } },
			required: ['pageId'],
			additionalProperties: false
		},
		annotations: { readOnlyHint: true, idempotentHint: true },
		handler: async (args, user) => ({ rows: await listRows(user.id, asString(args.pageId)) })
	},
	{
		name: 'projects_row_get',
		description: 'Read a single project row/issue including its body content JSON.',
		inputSchema: {
			type: 'object',
			properties: { id: { type: 'string' } },
			required: ['id'],
			additionalProperties: false
		},
		annotations: { readOnlyHint: true, idempotentHint: true },
		handler: async (args, user) => ({ row: await getRow(user.id, asString(args.id)) })
	},
	{
		name: 'projects_row_create',
		description: 'Create a new row/issue in a project database. Auto-allocates an issue key if the project has a key enabled.',
		inputSchema: {
			type: 'object',
			properties: {
				pageId: { type: 'string' },
				props: { type: 'object' },
				content: { type: 'object' },
				sprint_id: { type: ['string', 'null'] }
			},
			required: ['pageId'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false },
		write: true,
		handler: async (args, user) => {
			const { pageId, ...rest } = args;
			return await createRow(user.id, asString(pageId), createRowSchema.parse(rest));
		}
	},
	{
		name: 'projects_row_update',
		description: 'Update a project row/issue (props, content, icon, cover, sprint_id).',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string' },
				props: { type: 'object' },
				content: { type: 'object' },
				icon: { type: ['string', 'null'] },
				cover: { type: ['string', 'null'] },
				sprint_id: { type: ['string', 'null'] }
			},
			required: ['id'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false, idempotentHint: true },
		write: true,
		handler: async (args, user) => {
			const { id, ...rest } = args;
			return { row: await updateRow(user.id, asString(id), updateRowSchema.parse(rest)) };
		}
	},
	{
		name: 'projects_row_delete',
		description: 'Delete a project row/issue. Requires `confirm: true` after obtaining explicit user approval.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string' },
				confirm: { type: 'boolean', description: 'Set to true only after explicit user confirmation to delete.' }
			},
			required: ['id'],
			additionalProperties: false
		},
		annotations: { destructiveHint: true },
		write: true,
		handler: async (args, user) => {
			const id = asString(args.id);
			const gate = requireDeleteConfirmation(args, 'projects_row_delete', `project row "${id}"`);
			if (gate) return gate;
			await deleteRow(user.id, id);
			return { deleted: true, id };
		}
	},
	{
		name: 'projects_set_key',
		description: 'Enable or update a Jira-lite issue key prefix (e.g. NRJ, WEB, ENG) for a project database.',
		inputSchema: {
			type: 'object',
			properties: {
				pageId: { type: 'string' },
				projectKey: { type: 'string' }
			},
			required: ['pageId', 'projectKey'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false, idempotentHint: true },
		write: true,
		handler: async (args, user) =>
			await enableProjectKey(env.DB, user.id, asString(args.pageId), asString(args.projectKey))
	},
	{
		name: 'projects_sprints_list',
		description: 'List all sprints for a project.',
		inputSchema: {
			type: 'object',
			properties: { pageId: { type: 'string' } },
			required: ['pageId'],
			additionalProperties: false
		},
		annotations: { readOnlyHint: true, idempotentHint: true },
		handler: async (args, user) => ({ sprints: await listSprints(env.DB, user.id, asString(args.pageId)) })
	},
	{
		name: 'projects_sprint_create',
		description: 'Create a planned sprint for a project.',
		inputSchema: {
			type: 'object',
			properties: {
				pageId: { type: 'string' },
				name: { type: 'string' },
				goal: { type: 'string' },
				startsAt: { type: ['number', 'null'] },
				endsAt: { type: ['number', 'null'] }
			},
			required: ['pageId', 'name'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false },
		write: true,
		handler: async (args, user) => ({
			sprint: await createSprint(env.DB, user.id, {
				pageId: asString(args.pageId),
				name: asString(args.name),
				goal: asString(args.goal),
				startsAt: asNumber(args.startsAt) ?? null,
				endsAt: asNumber(args.endsAt) ?? null
			})
		})
	},
	{
		name: 'projects_sprint_set_status',
		description: 'Set a sprint status to planned, active, or completed.',
		inputSchema: {
			type: 'object',
			properties: {
				sprintId: { type: 'string' },
				status: { type: 'string', enum: ['planned', 'active', 'completed'] }
			},
			required: ['sprintId', 'status'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false, idempotentHint: true },
		write: true,
		handler: async (args, user) => {
			const status =
				args.status === 'active' || args.status === 'completed' ? args.status : 'planned';
			await setSprintStatus(env.DB, user.id, asString(args.sprintId), status);
			return { sprintId: asString(args.sprintId), status };
		}
	},
	{
		name: 'projects_link_doc_issue',
		description: 'Link or unlink a workspace doc and a project issue row.',
		inputSchema: {
			type: 'object',
			properties: {
				pageId: { type: 'string' },
				rowId: { type: 'string' },
				action: { type: 'string', enum: ['link', 'unlink'] }
			},
			required: ['pageId', 'rowId', 'action'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false, idempotentHint: true },
		write: true,
		handler: async (args, user) => {
			if (args.action === 'unlink') {
				await unlinkDocAndIssue(env.DB, user.id, asString(args.pageId), asString(args.rowId));
				return { linked: false };
			}
			await linkDocAndIssue(env.DB, user.id, asString(args.pageId), asString(args.rowId));
			return { linked: true };
		}
	},

	// ========================================================================= Templates, Reminders, Trash & Preview
	{
		name: 'templates_list',
		description: 'List saved user workspace templates.',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		annotations: { readOnlyHint: true, idempotentHint: true },
		handler: async (_args, user) => ({ templates: await listUserTemplates(user.id) })
	},
	{
		name: 'templates_use',
		description: 'Instantiate a saved user template into a new workspace doc or project.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string' },
				parentId: { type: ['string', 'null'] }
			},
			required: ['id'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false },
		write: true,
		handler: async (args, user) =>
			await useTemplate(user.id, asString(args.id), asOptString(args.parentId) ?? null)
	},
	{
		name: 'reminders_list',
		description: 'List workspace reminders.',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		annotations: { readOnlyHint: true, idempotentHint: true },
		handler: async (_args, user) => ({ reminders: await listReminders(user.id) })
	},
	{
		name: 'reminders_create',
		description: 'Create a workspace reminder.',
		inputSchema: {
			type: 'object',
			properties: {
				title: { type: 'string' },
				due_at: { type: 'number', description: 'Unix timestamp in milliseconds' },
				page_id: { type: ['string', 'null'] }
			},
			required: ['title', 'due_at'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false },
		write: true,
		handler: async (args, user) => ({
			reminder: await createReminder(user.id, {
				title: asString(args.title),
				due_at: asNumber(args.due_at) ?? Date.now(),
				page_id: asOptString(args.page_id) ?? null
			})
		})
	},
	{
		name: 'reminders_update',
		description: 'Update or complete a workspace reminder.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string' },
				title: { type: 'string' },
				due_at: { type: 'number' },
				done: { type: 'boolean' }
			},
			required: ['id'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false, idempotentHint: true },
		write: true,
		handler: async (args, user) => ({
			reminder: await updateReminder(user.id, asString(args.id), {
				title: asOptString(args.title),
				due_at: asNumber(args.due_at),
				done: asBool(args.done)
			})
		})
	},
	{
		name: 'reminders_delete',
		description: 'Delete a workspace reminder. Requires `confirm: true` after obtaining explicit user approval.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string' },
				confirm: { type: 'boolean', description: 'Set to true only after explicit user confirmation to delete.' }
			},
			required: ['id'],
			additionalProperties: false
		},
		annotations: { destructiveHint: true },
		write: true,
		handler: async (args, user) => {
			const id = asString(args.id);
			const gate = requireDeleteConfirmation(args, 'reminders_delete', `reminder "${id}"`);
			if (gate) return gate;
			await deleteReminder(user.id, id);
			return { deleted: true, id };
		}
	},
	{
		name: 'trash_list',
		description: 'List trashed workspace pages.',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		annotations: { readOnlyHint: true, idempotentHint: true },
		handler: async (_args, user) => await listTrashDetailed(user.id)
	},
	{
		name: 'trash_restore_all',
		description: 'Restore all items from the workspace trash.',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		annotations: { destructiveHint: false },
		write: true,
		handler: async (_args, user) => await restoreAll(user.id)
	},
	{
		name: 'web_create_preview_link',
		description:
			'Create a signed temporary preview URL for a draft Lab entry, Site Builder page, or custom chrome slot on the public website.',
		inputSchema: {
			type: 'object',
			properties: {
				slug: { type: 'string', description: 'Lab entry slug, site page slug (e.g. "home", "about", "pricing"), or chrome slot ("_header", "_footer", "_videos", "_blog")' },
				kind: { type: 'string', enum: ['entry', 'page', 'chrome'], description: 'Target type (default: "entry")' },
				entryId: { type: 'string', description: 'Optional Lab entry ID (when kind="entry")' },
				pageId: { type: 'string', description: 'Optional Site Builder page ID (when kind="page" or "chrome")' },
				ttlSeconds: { type: 'number', description: 'Token lifetime in seconds (default 900, max 86400)' }
			},
			required: ['slug'],
			additionalProperties: false
		},
		annotations: { readOnlyHint: true },
		handler: async (args, user) => {
			const slug = asString(args.slug).trim().replace(/^\/+|\/+$/g, '');
			const rawKind = asOptString(args.kind);
			const kind: 'entry' | 'page' | 'chrome' =
				rawKind === 'page' || rawKind === 'chrome' ? rawKind : 'entry';
			const entryId = asOptString(args.entryId);
			const pageId = asOptString(args.pageId);
			const ttlMs = Math.max(60, Math.min(86_400, Math.trunc(asNumber(args.ttlSeconds) ?? 900))) * 1000;
			const { token, expiresAt } = await signPreviewToken(
				{ slug, kind, entryId, pageId, ttlMs },
				env.BETTER_AUTH_SECRET
			);
			const baseUrl = getPublicSiteUrl();
			let path: string;
			if (kind === 'page' || kind === 'chrome') {
				const videoSlug = slug === '_videos' ? (await getYouTubeSettings(user.id)).routeSlug : 'videos';
				path = previewPath(slug, videoSlug) + '?preview=' + encodeURIComponent(token);
			} else {
				const entry = await getEditorialLabEntry(env.DB, user.id, entryId ? 'id' : 'slug', entryId ?? slug);
				if (!entry || entry.slug !== slug) throw new Error('Post not found');
				const routeSlug = entry.routeSlug ?? 'lab';
				path = `/${encodeURIComponent(routeSlug)}/${encodeURIComponent(slug)}?preview=${encodeURIComponent(token)}`;
			}
			return {
				previewUrl: baseUrl ? `${baseUrl}${path}` : path,
				path,
				kind,
				token,
				expiresAt
			};
		}
	},
	{
		name: 'site_pages_reorder',
		description: 'Bulk update sortOrder for multiple Site Builder pages in one call.',
		inputSchema: {
			type: 'object',
			properties: {
				order: {
					type: 'array',
					items: {
						type: 'object',
						properties: {
							id: { type: 'string' },
							sortOrder: { type: 'number' }
						},
						required: ['id', 'sortOrder'],
						additionalProperties: false
					},
					description: 'List of { id, sortOrder } pairs'
				}
			},
			required: ['order'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false },
		write: true,
		handler: async (args, user) => {
			const order = Array.isArray(args.order) ? args.order : [];
			const updated = [];
			for (const item of order) {
				if (!item || typeof item !== 'object') continue;
				const id = asString((item as Record<string, unknown>).id).trim();
				const sortOrder = asNumber((item as Record<string, unknown>).sortOrder);
				if (!id || sortOrder === undefined) continue;
				const res = await updateSitePage(user.id, id, { sortOrder: Math.trunc(sortOrder) });
				if (res.ok) updated.push({ id: res.page.id, slug: res.page.slug, sortOrder: res.page.sortOrder });
			}
			return { updated };
		}
	},
	{
		name: 'integrations_list',
		description: 'List installed and available CMS/website integrations, enabled state, config, and configured secret keys (never secret values).',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		annotations: { readOnlyHint: true },
		handler: async (_args, user) => {
			const integrations = await listIntegrations(user.id);
			return { integrations };
		}
	},
	{
		name: 'integrations_set_enabled',
		description: 'Enable or disable an installed integration by ID.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string', description: 'Integration ID (e.g. "youtube", "lab-publisher", "mcp")' },
				enabled: { type: 'boolean' }
			},
			required: ['id', 'enabled'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false },
		write: true,
		handler: async (args, user) => {
			const id = asString(args.id).trim();
			const enabled = Boolean(args.enabled);
			return await setIntegrationEnabled(user.id, id, enabled);
		}
	},
	{
		name: 'integrations_update_config',
		description: 'Update non-secret configuration fields for an integration (validated against its manifest).',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string', description: 'Integration ID' },
				config: { type: 'object', description: 'Key/value configuration object' }
			},
			required: ['id', 'config'],
			additionalProperties: false
		},
		annotations: { destructiveHint: false },
		write: true,
		handler: async (args, user) => {
			const id = asString(args.id).trim();
			const config = (args.config && typeof args.config === 'object' && !Array.isArray(args.config)
				? args.config
				: {}) as Record<string, unknown>;
			return await updateIntegrationConfig(user.id, id, config);
		}
	},
	{
		name: 'integrations_webhooks_list',
		description: 'List recent inbound webhook delivery metadata logs for an integration.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string', description: 'Integration ID' },
				limit: { type: 'number', description: 'Max events to return (default 20, max 100)' }
			},
			required: ['id'],
			additionalProperties: false
		},
		annotations: { readOnlyHint: true },
		handler: async (args, user) => {
			const id = asString(args.id).trim();
			const limit = Math.max(1, Math.min(100, Math.trunc(asNumber(args.limit) ?? 20)));
			const events = await listWebhookEvents(user.id, id, limit);
			return { events };
		}
	},
	{
		name: 'media_list',
		description: 'List uploaded media files in the owner media library (R2-backed files table).',
		inputSchema: {
			type: 'object',
			properties: {
				limit: { type: 'number', description: 'Max items to return (default 50, max 200)' }
			},
			additionalProperties: false
		},
		annotations: { readOnlyHint: true },
		handler: async (args, user) => {
			const limit = Math.max(1, Math.min(200, Math.trunc(asNumber(args.limit) ?? 50)));
			const { results } = await env.DB.prepare(
				`SELECT id, filename, content_type, size, created_at
				   FROM files
				  WHERE user_id = ?1
				  ORDER BY created_at DESC
				  LIMIT ?2`
			)
				.bind(user.id, limit)
				.all<{ id: string; filename: string; content_type: string; size: number; created_at: number }>();
			return {
				files: results.map((f) => ({
					id: f.id,
					filename: f.filename,
					contentType: f.content_type,
					size: f.size,
					createdAt: f.created_at,
					url: `/api/files/${f.id}`
				}))
			};
		}
	},
	// ── Forms & Data Collection ────────────────────────────────────────────────
	{
		name: 'forms_list',
		description: 'List all custom forms owned by the user with status, field count, submission count, and unread count.',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		annotations: { readOnlyHint: true },
		handler: async (_args, user) => {
			const forms = await listForms(user.id);
			return { forms };
		}
	},
	{
		name: 'forms_get',
		description: 'Get a single form by id or slug, including full fields schema, settings, and actions/Project sync config.',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string', description: 'Form ID' },
				slug: { type: 'string', description: 'Form slug' }
			},
			additionalProperties: false
		},
		annotations: { readOnlyHint: true },
		handler: async (args, user) => {
			const id = asString(args.id).trim();
			const slug = asString(args.slug).trim();
			const form = id ? await getFormById(user.id, id) : slug ? await getFormBySlug(user.id, slug) : null;
			if (!form) throw new Error('Form not found.');
			return { form };
		}
	},
	{
		name: 'forms_create',
		description: 'Create a new custom form (from a preset like contact/newsletter/waitlist/feedback/quote/event_rsvp/blank or custom fields).',
		write: true,
		inputSchema: {
			type: 'object',
			properties: {
				title: { type: 'string' },
				slug: { type: 'string' },
				description: { type: 'string' },
				status: { type: 'string', enum: [...FORM_STATUS_VALUES] },
				preset: { type: 'string', enum: ['contact', 'newsletter', 'waitlist', 'feedback', 'quote', 'event_rsvp', 'blank'] },
				fields: { type: 'array', items: { type: 'object' } },
				settings: { type: 'object' },
				actions: { type: 'object', description: 'Optional notifyInApp, notifyEmail, webhookUrl, syncDatabasePageId.' }
			},
			additionalProperties: false
		},
		handler: async (args, user) => {
			const form = await createForm(user.id, {
				title: asOptString(args.title),
				slug: asOptString(args.slug),
				description: asOptString(args.description),
				status: asOptString(args.status) as FormStatus | undefined,
				preset: asOptString(args.preset) as FormPresetId | undefined,
				fields: Array.isArray(args.fields) ? (args.fields as FormField[]) : undefined,
				settings: args.settings && typeof args.settings === 'object' ? (args.settings as Record<string, unknown>) : undefined,
				actions: args.actions && typeof args.actions === 'object' ? (args.actions as Record<string, unknown>) : undefined
			});
			return { form };
		}
	},
	{
		name: 'forms_update',
		description: 'Update a form title, slug, status, fields schema, settings, or actions/Project sync config.',
		write: true,
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string' },
				title: { type: 'string' },
				slug: { type: 'string' },
				description: { type: 'string' },
				status: { type: 'string', enum: [...FORM_STATUS_VALUES] },
				fields: { type: 'array', items: { type: 'object' } },
				settings: { type: 'object' },
				actions: { type: 'object' }
			},
			required: ['id'],
			additionalProperties: false
		},
		handler: async (args, user) => {
			const id = asString(args.id).trim();
			const form = await updateForm(user.id, id, {
				title: asOptString(args.title),
				slug: asOptString(args.slug),
				description: asOptString(args.description),
				status: asOptString(args.status) as FormStatus | undefined,
				fields: Array.isArray(args.fields) ? (args.fields as FormField[]) : undefined,
				settings: args.settings && typeof args.settings === 'object' ? (args.settings as Record<string, unknown>) : undefined,
				actions: args.actions && typeof args.actions === 'object' ? (args.actions as Record<string, unknown>) : undefined
			});
			if (!form) throw new Error('Form not found.');
			return { form };
		}
	},
	{
		name: 'forms_delete',
		description: 'Permanently delete a form and all its submissions. Requires confirm: true.',
		write: true,
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string' },
				confirm: { type: 'boolean' }
			},
			required: ['id', 'confirm'],
			additionalProperties: false
		},
		annotations: { destructiveHint: true },
		handler: async (args, user) => {
			if (args.confirm !== true) throw new Error('Deletion requires confirm: true.');
			const ok = await deleteForm(user.id, asString(args.id).trim());
			if (!ok) throw new Error('Form not found.');
			return { ok: true };
		}
	},
	{
		name: 'form_submissions_list',
		description: 'List/filter/search submissions for a form.',
		inputSchema: {
			type: 'object',
			properties: {
				formId: { type: 'string' },
				status: { type: 'string', enum: [...FORM_SUBMISSION_STATUSES] },
				q: { type: 'string' },
				limit: { type: 'number' },
				offset: { type: 'number' }
			},
			required: ['formId'],
			additionalProperties: false
		},
		annotations: { readOnlyHint: true },
		handler: async (args, user) => {
			const formId = asString(args.formId).trim();
			return listFormSubmissions(user.id, formId, {
				status: asOptString(args.status) as FormSubmissionStatus | undefined,
				q: asOptString(args.q),
				limit: asNumber(args.limit),
				offset: asNumber(args.offset)
			});
		}
	},
	{
		name: 'form_submissions_get',
		description: 'Get a single form submission by ID.',
		inputSchema: {
			type: 'object',
			properties: {
				formId: { type: 'string' },
				submissionId: { type: 'string' }
			},
			required: ['formId', 'submissionId'],
			additionalProperties: false
		},
		annotations: { readOnlyHint: true },
		handler: async (args, user) => {
			const sub = await getFormSubmission(user.id, asString(args.formId).trim(), asString(args.submissionId).trim());
			if (!sub) throw new Error('Submission not found.');
			return { submission: sub };
		}
	},
	{
		name: 'form_submissions_create',
		description: 'Manually create a validated submission record in a form.',
		write: true,
		inputSchema: {
			type: 'object',
			properties: {
				formId: { type: 'string' },
				data: { type: 'object' },
				status: { type: 'string', enum: [...FORM_SUBMISSION_STATUSES] },
				notes: { type: 'string' },
				runActions: { type: 'boolean' }
			},
			required: ['formId', 'data'],
			additionalProperties: false
		},
		handler: async (args, user) => {
			const form = await getFormById(user.id, asString(args.formId).trim());
			if (!form) throw new Error('Form not found.');
			const validated = validateSubmissionData(form.fields, args.data);
			if (!validated.ok) throw new Error(validated.message ?? 'Validation failed.');
			const submission = await createFormSubmission(form, validated.data, {
				status: (asOptString(args.status) as FormSubmissionStatus | undefined) ?? 'read',
				notes: asOptString(args.notes),
				runActions: args.runActions === true
			});
			return { submission };
		}
	},
	{
		name: 'form_submissions_update',
		description: 'Update submission status, internal notes, or stored values.',
		write: true,
		inputSchema: {
			type: 'object',
			properties: {
				formId: { type: 'string' },
				submissionId: { type: 'string' },
				status: { type: 'string', enum: [...FORM_SUBMISSION_STATUSES] },
				notes: { type: 'string' },
				data: { type: 'object' }
			},
			required: ['formId', 'submissionId'],
			additionalProperties: false
		},
		handler: async (args, user) => {
			const updated = await updateFormSubmission(
				user.id,
				asString(args.formId).trim(),
				asString(args.submissionId).trim(),
				{
					status: asOptString(args.status) as FormSubmissionStatus | undefined,
					notes: asOptString(args.notes),
					data: args.data && typeof args.data === 'object' ? (args.data as Record<string, unknown>) : undefined
				}
			);
			if (!updated) throw new Error('Submission not found.');
			return { submission: updated };
		}
	},
	{
		name: 'form_submissions_delete',
		description: 'Delete one or more submissions from a form. Requires confirm: true.',
		write: true,
		inputSchema: {
			type: 'object',
			properties: {
				formId: { type: 'string' },
				ids: { type: 'array', items: { type: 'string' } },
				confirm: { type: 'boolean' }
			},
			required: ['formId', 'ids', 'confirm'],
			additionalProperties: false
		},
		annotations: { destructiveHint: true },
		handler: async (args, user) => {
			if (args.confirm !== true) throw new Error('Deletion requires confirm: true.');
			const ids = Array.isArray(args.ids) ? args.ids.map(String) : [];
			const deleted = await deleteFormSubmissions(user.id, asString(args.formId).trim(), ids);
			return { ok: true, deleted };
		}
	},
	{
		name: 'form_submissions_export',
		description: 'Export form submissions as sanitized CSV (formula-injection protected).',
		inputSchema: {
			type: 'object',
			properties: {
				formId: { type: 'string' },
				status: { type: 'string', enum: [...FORM_SUBMISSION_STATUSES] }
			},
			required: ['formId'],
			additionalProperties: false
		},
		annotations: { readOnlyHint: true },
		handler: async (args, user) => {
			const csv = await exportFormSubmissionsCsv(user.id, asString(args.formId).trim(), {
				status: asOptString(args.status) as FormSubmissionStatus | undefined
			});
			return { csv };
		}
	}
];

const TOOL_MAP = new Map(MCP_TOOLS.map((t) => [t.name, t]));

/** Backwards-compatible aliases from legacy `lab_*` tool names to canonical `studio_*` names. */
export const LEGACY_TOOL_ALIASES: Record<string, string> = {
	lab_entries_list: 'studio_entries_list',
	lab_entries_publish: 'studio_entries_publish',
	lab_entries_set_status: 'studio_entries_set_status',
	lab_entries_history: 'studio_entries_history',
	lab_entries_diff: 'studio_entries_diff',
	lab_entries_restore_draft: 'studio_entries_restore_draft',
	lab_entries_discard_draft: 'studio_entries_discard_draft',
	lab_entries_delete: 'studio_entries_delete',
	lab_categories_list: 'studio_categories_list',
	lab_categories_upsert: 'studio_categories_upsert',
	lab_categories_delete: 'studio_categories_delete',
	lab_inbox_list: 'studio_inbox_list',
	lab_inbox_delete: 'studio_inbox_delete'
};

export function listToolsForClient() {
	return MCP_TOOLS.map(({ handler: _h, write: _w, ...meta }) => meta);
}

export async function callMcpTool(
	name: string,
	args: Record<string, unknown>,
	user: McpUser
): Promise<{ content: { type: 'text'; text: string }[]; structuredContent?: unknown; isError?: boolean }> {
	const resolvedName = LEGACY_TOOL_ALIASES[name] ?? name;
	const tool = TOOL_MAP.get(resolvedName);
	if (!tool) {
		return {
			isError: true,
			content: [{ type: 'text', text: `Unknown tool: ${name}` }]
		};
	}
	if (tool.write && !scopeAllowsWrite(user.scope)) {
		return {
			isError: true,
			content: [{ type: 'text', text: `Insufficient scope for write tool "${resolvedName}". Requires cms:write or cms:all.` }]
		};
	}
	try {
		const result = await tool.handler(args ?? {}, user);
		return {
			content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
			structuredContent: result
		};
	} catch (err) {
		const msg =
			err && typeof err === 'object' && 'body' in err && (err as { body?: { message?: string } }).body?.message
				? String((err as { body: { message: string } }).body.message)
				: err instanceof Error
					? err.message
					: String(err);
		return {
			isError: true,
			content: [{ type: 'text', text: `Tool "${name}" failed: ${msg}` }]
		};
	}
}
