import { layoutGuide } from './layout.js';
import { BLOCK_PRESETS } from '#ui/blocks.js';
import { CUSTOM_BLOCK_SPEC } from '#ui/custom-blocks.js';
import { SITE_TEMPLATES } from '#ui/templates.js';
import { ACCENT_OPTIONS, THEME_MODES } from '#ui/theme.js';
import { env } from 'cloudflare:workers';
import { listLabCategories, listLabEntries, listSiteRoutes } from '#lib/server/lab.js';
import { getSiteContent } from '#lib/server/site-content.js';
import { listSitePages } from '#lib/server/site-pages.js';
import { listSiteRedirects } from '#lib/server/site-redirects.js';
import { getTaxonomyLabels, getYouTubeSettings } from '#lib/server/site-settings.js';
import { getSiteTheme } from '#lib/server/site-theme.js';
import { listPages } from '#lib/server/workspace.js';
import type { McpUser } from './oauth.js';

export const SERVER_NAME = 'noruj-cms';
export const SERVER_TITLE = 'Noruj CMS';
export const SERVER_VERSION = '1.0.0';
export const SERVER_DESCRIPTION =
	'Manage workspace docs, projects, site builder pages, themes, and publishing in Noruj CMS.';

export const SERVER_INSTRUCTIONS = `You are connected to the unified **Noruj CMS** production MCP server.

## Architecture (How Noruj CMS Works)
- **CMS Worker (\`apps/cms/\`)**: Owner-only backend with Cloudflare D1 database, optional R2 media storage, Better Auth, Notion-like docs, Jira-lite projects/issues/sprints, Lab Publisher, and Site Builder.
- **Public Website (\`apps/website/\`)**: Zero-database edge site that reads every published change over HTTP from \`/api/public/*\` (cached up to 5 min via \`s-maxage=300\`). Changes you make through this MCP go **live automatically** when marked \`status: "published"\`.
- **Security**: Every write is strictly scoped to the authenticated owner (\`ADMIN_EMAIL\` / \`ALLOWED_EMAILS\`). Arbitrary HTML/JS/CSS injection is forbidden - styling is controlled through design tokens, templates, accents, modes, and structured builder blocks.

## What You Can Manage
1. **Site Design & Brand (\`site_get_config\`, \`site_update_theme\`, \`site_update_content\`)**:
   - Templates: \`editorial-lab\`, \`studio-float\`, \`swiss-minimal\`, \`tech-terminal\`, \`magazine-serif\`, \`bold-creator\`
   - Accents: \`terracotta\`, \`blue\`, \`emerald\`, \`violet\`, \`amber\`, \`rose\`
   - Modes: \`system\`, \`light\`, \`dark\`
   - Structured brand, SEO, social, header announcement/CTA, footer, home, about, videos, and lab copy.
2. **Site Page Builder (\`site_pages_*\`)**:
   - Manage the live public pages including system pages (\`home\` → \`/\`, \`about\` → \`/about\`) and custom URL pages (\`/<slug>\`).
   - Call site_layout_guide for native examples. Prefer native blocks over custom layouts. Choose compact spacing and avoid stacked padding. Run site_page_review before saving. Published pages require explicit live approval. Save private edits to existing live pages with status draft. Use site_pages_history to list releases and site_pages_restore_draft to stage a rollback. Only publish with approval.
   - 18 structured blocks (\`hero\`, \`split\`, \`features\`, \`cards\`, \`pricing\`, \`testimonials\`, \`logo_cloud\`, \`timeline\`, \`cta\`, \`stats\`, \`rich_text\`, \`quote\`, \`faq\`, \`gallery\`, \`media\`, \`embed\`, \`spacer\`, and **\`custom\`** recursive layout AST) + 6 one-click presets (\`hero-proof\`, \`features-stats\`, \`pricing-faq\`, \`social-proof\`, \`process-story\`, \`visual-showcase\`).
   - **Full Custom Layouts & Chrome (\`custom\` block + \`site_chrome_set\`)**: Build completely custom CSP-safe sections, **custom header (\`_header\`)**, **custom footer (\`_footer\`)**, **custom videos page (\`_videos\`)**, and **custom blog page (\`_blog\`)** using 29 declarative node primitives (including \`accordion\`, \`stat\`, \`code_block\`, \`table\`, \`timeline_tree\`, live feeds \`videos_feed\`/\`entries_feed\`, and chrome primitives \`brand\`, \`nav\`, \`theme_toggle\`, \`search_link\`, \`social_links\`). Always call \`site_block_validate\` to dry-run validate complex custom node trees - it reports warnings for any stripped URLs, unknown props/styles, or invalid colors/gradients.
   - **Granular Block Editing (\`site_block_add\`, \`site_block_update\`, \`site_block_move\`, \`site_block_remove\`)**: Insert, patch, reorder, or remove individual blocks without re-sending the entire page.
   - **Delete Safety**: Permanent delete tools (\`site_pages_delete\`, \`site_block_remove\`, \`site_routes_delete\`, \`site_redirects_delete\`, \`studio_entries_delete\`, \`studio_categories_delete\`, \`studio_inbox_delete\`, \`projects_row_delete\`, \`reminders_delete\`) require \`confirm: true\` after explicit owner approval.
   - Full per-block controls (\`hidden\`, \`spacing\`, \`surface\`, \`anchorId\`, \`hideOnMobile\`, \`hideOnDesktop\`) and per-page SEO (\`title\`, \`description\`, \`canonical\`, \`ogImageUrl\`, \`noindex\`, \`schemaType\`).
3. **Navigation Routes & Redirects (\`site_routes_*\`, \`site_redirects_*\`)**:
   - Add/reorder/hide top-level collection routes (like \`lab\`), built-in routes, and 301/302/308 redirects.
4. **Public Publishing / Studio (\`studio_entries_*\`, \`studio_categories_*\`, \`studio_inbox_*\`, legacy \`lab_*\` aliases supported)**:
   - Publish articles, builds, experiments, or case studies from scratch or from a workspace doc/project row.
   - Manage taxonomy categories, featured items, drafts/published status, and contact form inbox messages.
   - Use \`studio_entries_history\`, \`studio_entries_diff\`, \`studio_entries_restore_draft\`, and \`studio_entries_discard_draft\` to inspect revisions, compare staged changes against live, roll back as a draft, or discard a pending draft with \`expectedUpdatedAt\` version checks.
5. **Workspace Docs & Projects (\`workspace_pages_*\`, \`projects_*\`)**:
   - Create, edit, organize, duplicate, trash/restore, version-snapshot, and share Notion-like docs and Jira-lite project databases.
   - Create/update/delete project rows (issues), allocate project keys (\`NRJ-1\`), manage sprints, and link docs to issues.
6. **Utilities (\`cms_get_overview\`, \`cms_search\`, \`templates_*\`, \`reminders_*\`, \`trash_*\`, \`web_create_preview_link\`)**.

## Recommended Workflow to Push Design Changes
1. Call \`cms_get_overview\` or read resource \`noruj://site/live-snapshot\` first so you know current pages, routes, theme, and content.
2. Read \`noruj://guide/design-system\` and \`noruj://guide/builder-blocks\` before composing complex block layouts.
3. Update theme/content (\`site_update_theme\`, \`site_update_content\`) and/or builder pages (\`site_pages_update\` / \`site_pages_create\` / \`site_pages_apply_preset\`).
4. For draft review before publishing, generate a signed preview link with \`web_create_preview_link\`.
5. Set \`status: "published"\` when the owner wants changes live on the public site.`;

export interface McpResourceDef {
	uri: string;
	name: string;
	description: string;
	mimeType: string;
}

export const MCP_RESOURCES: McpResourceDef[] = [
	{
		uri: 'noruj://guide/overview',
		name: 'Noruj CMS Complete Guide',
		description: 'Architecture, capabilities, publishing pipeline, and safe owner workflows.',
		mimeType: 'text/markdown'
	},
	{
		uri: 'noruj://guide/design-system',
		name: 'Design System & Templates Spec',
		description: 'All 6 site templates, 6 accent palettes, 3 color modes, and design tokens.',
		mimeType: 'application/json'
	},
	{
		uri: 'noruj://guide/builder-blocks',
		name: 'Page Builder Blocks & Presets Catalog',
		description: 'Full catalog of 18 builder blocks (including custom AST), layout controls, and 6 section presets.',
		mimeType: 'application/json'
	},
	{
		uri: 'noruj://guide/content-schema',
		name: 'Site Content & SEO Schema',
		description: 'All editable sections in site_settings.site_content_json and SEO fields.',
		mimeType: 'application/json'
	},
	{
		uri: 'noruj://site/live-snapshot',
		name: 'Live Site & Workspace Snapshot',
		description: 'Real-time snapshot of theme, content, site pages, routes, redirects, categories, and workspace summary.',
		mimeType: 'application/json'
	}
];

export async function readMcpResource(uri: string, user: McpUser): Promise<{ mimeType: string; text: string } | null> {
	switch (uri) {
		case 'noruj://guide/overview':
			return { mimeType: 'text/markdown', text: SERVER_INSTRUCTIONS };
		case 'noruj://guide/design-system':
			return {
				mimeType: 'application/json',
				text: JSON.stringify(
					{
						templates: SITE_TEMPLATES,
						accents: ACCENT_OPTIONS,
						modes: THEME_MODES,
						fonts: {
							sans: 'Inter Variable',
							serif: 'Instrument Serif',
							mono: 'JetBrains Mono'
						},
						howToApply: 'Call site_update_theme with { template, accent, defaultMode }.'
					},
					null,
					2
				)
			};
		case 'noruj://guide/builder-blocks':
			return {
				mimeType: 'application/json',
				text: JSON.stringify(
					{
						...layoutGuide(),
						presets: BLOCK_PRESETS,
						customBlock: CUSTOM_BLOCK_SPEC,
						baseBlockControls: {
							id: 'string (optional unique id)',
							type: 'block type from catalog',
							hidden: 'boolean (hide without deleting)',
							spacing: "'none' | 'compact' | 'sm' | 'md' | 'lg'",
							surface: "'default' | 'muted' | 'elevated' | 'accent' | 'transparent'",
							anchorId: 'string (URL hash anchor)',
							hideOnMobile: 'boolean',
							hideOnDesktop: 'boolean'
						},
						howToApply:
							'Call site_pages_create or site_pages_update with blocks array (including type: "custom" blocks with nodes[]), site_chrome_set for _header/_footer/_videos, or site_pages_apply_preset to append a curated preset.'
					},
					null,
					2
				)
			};
		case 'noruj://guide/content-schema':
			return {
				mimeType: 'application/json',
				text: JSON.stringify(
					{
						topLevelKeys: {
							brand: 'name, shortName, tagline, logoUrl, logoDarkUrl, logoVariant (f|n), logoTone (dark|accent), logoMode (monogram|image|both), faviconUrl, ogImageUrl',
							seo: 'title, titleTemplate, description, author, siteUrl, securityEmail, robotsAllow',
							social: 'github, linkedin, youtube, x, email, website, rssEnabled',
							header: 'showSearch, ctaLabel, ctaHref, announcementEnabled, announcementText, announcementHref',
							footer: 'tagline, copyright, links ([{ label, href }])',
							home: 'eyebrow, headline, subheadline, primaryCtaLabel, primaryCtaHref, secondaryCtaLabel, secondaryCtaHref, highlights',
							about: 'eyebrow, headline, bio, highlights',
							videos: 'eyebrow, headline, description, diaryStart, eras',
							lab: 'eyebrow, headline, description'
						},
						pageSeoFields: {
							title: 'string (max 120)',
							description: 'string (max 320)',
							canonical: 'string URL',
							ogImageUrl: 'string URL',
							noindex: 'boolean',
							schemaType: "'WebPage' | 'AboutPage' | 'ContactPage' | 'FAQPage' | 'CollectionPage'"
						},
						howToApply:
							'Call site_get_config to inspect the current content object, then pass a partial patch (deep-merged) or full object to site_update_content.'
					},
					null,
					2
				)
			};
		case 'noruj://site/live-snapshot': {
			const [theme, content, pages, routes, redirects, categories, labels, youtube, labEntries, workspacePages] =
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
				mimeType: 'application/json',
				text: JSON.stringify(
					{
						owner: { email: user.email, name: user.name },
						theme,
						content,
						taxonomyLabels: labels,
						youtube,
						sitePages: pages,
						routes,
						redirects,
						categories,
						labEntryCount: labEntries.length,
						workspacePageCount: workspacePages.length,
						publicSiteUrl: (env as unknown as Record<string, string | undefined>).SITE_URL ?? ''
					},
					null,
					2
				)
			};
		}
		default:
			return null;
	}
}

export interface McpPromptDef {
	name: string;
	description: string;
	arguments?: { name: string; description: string; required?: boolean }[];
}

export const MCP_PROMPTS: McpPromptDef[] = [
	{
		name: 'design_landing_page',
		description: 'Design and build a polished public page using Noruj CMS templates and builder blocks.',
		arguments: [
			{ name: 'goal', description: 'Purpose and target audience of the page', required: true },
			{ name: 'slug', description: 'Target page slug (e.g. home, about, or services)', required: false }
		]
	},
	{
		name: 'rebrand_site',
		description: 'Cohesively update the site template, accent, mode, brand identity, header, and footer.',
		arguments: [
			{ name: 'direction', description: 'Brand style/direction (e.g. dark engineering terminal, minimal Swiss portfolio)', required: true }
		]
	},
	{
		name: 'publish_lab_project',
		description: 'Turn a project idea or workspace doc into a rich published Lab entry.',
		arguments: [
			{ name: 'topic', description: 'Project title, topic, or source doc ID', required: true }
		]
	},
	{
		name: 'plan_project_sprint',
		description: 'Organize a workspace project with a key, sprint, and structured issues.',
		arguments: [
			{ name: 'project', description: 'Project ID or name', required: true },
			{ name: 'goal', description: 'Sprint goal and deliverables', required: true }
		]
	},
	{
		name: 'audit_site_seo',
		description: 'Audit all live pages, SEO metadata, redirects, and navigation routes and recommend fixes.'
	}
];

export function getMcpPrompt(name: string, args: Record<string, string>): { description: string; messages: { role: 'user'; content: { type: 'text'; text: string } }[] } | null {
	switch (name) {
		case 'design_landing_page':
			return {
				description: 'Design and push a cohesive Noruj CMS landing page.',
				messages: [
					{
						role: 'user',
						content: {
							type: 'text',
							text: `Design a public page in Noruj CMS for goal: "${args.goal ?? 'showcase our work'}" (slug: "${args.slug ?? 'home'}").
1. Call cms_get_overview and read noruj://guide/builder-blocks and noruj://guide/design-system.
2. Check if the target slug already exists via site_pages_list / site_pages_get.
3. Use site_layout_guide, prefer native blocks and run site_page_review. Compose a sequence of builder blocks (hero, proof/stats, features/cards, testimonials or FAQ, and CTA) with clean surface alternation and spacing.
4. Fill in sharp SEO metadata (title, description, schemaType).
5. For a new draft use web_create_preview_link with kind page. Never overwrite an existing live page without explicit approval.`
						}
					}
				]
			};
		case 'rebrand_site':
			return {
				description: 'Update site theme, template, and brand copy.',
				messages: [
					{
						role: 'user',
						content: {
							type: 'text',
							text: `Rebrand the public site in Noruj CMS following this direction: "${args.direction ?? 'modern editorial'}".
1. Read noruj://guide/design-system and call site_get_config.
2. Pick the best matching template, accent, and defaultMode and apply with site_update_theme.
3. Update brand tagline, SEO copy, header announcement/CTA, and footer using site_update_content (partial merge).
4. Summarize every visual and copy change applied.`
						}
					}
				]
			};
		case 'publish_lab_project':
			return {
				description: 'Create and publish a Lab entry.',
				messages: [
					{
						role: 'user',
						content: {
							type: 'text',
							text: `Prepare and publish a Lab entry in Noruj CMS for: "${args.topic ?? 'new build'}".
1. Call studio_categories_list and site_routes_list to select the best category and routeId.
2. If a workspace doc matches, inspect it via cms_search / workspace_pages_get.
3. Publish or draft via studio_entries_publish with clear summary, problem statement, results, and Markdown body.
4. Return the final slug, route, and status.`
						}
					}
				]
			};
		case 'plan_project_sprint':
			return {
				description: 'Create a sprint and backlog issues.',
				messages: [
					{
						role: 'user',
						content: {
							type: 'text',
							text: `Plan a sprint for project "${args.project ?? ''}" with goal: "${args.goal ?? ''}".
1. Find the project with workspace_pages_list / workspace_pages_get.
2. Ensure it has a project key (projects_set_key) if missing.
3. Create the sprint (projects_sprint_create) and create actionable issues (projects_row_create) assigned to that sprint.
4. Report the created sprint and issue keys.`
						}
					}
				]
			};
		case 'audit_site_seo':
			return {
				description: 'Audit public site SEO and routing.',
				messages: [
					{
						role: 'user',
						content: {
							type: 'text',
							text: `Audit the live Noruj CMS public site:
1. Read noruj://site/live-snapshot and call site_redirects_list.
2. Review missing/weak SEO titles, descriptions, canonical URLs, noindex flags, and schemaType across all site pages.
3. Review navigation clarity (routes + showInNav pages) and broken/redundant redirects.
4. Present prioritized fixes and offer to apply them directly with site_update_content, site_pages_update, and site_redirects_*.`
						}
					}
				]
			};
		default:
			return null;
	}
}
