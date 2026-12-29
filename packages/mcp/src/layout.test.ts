import { describe, expect, it, vi } from 'vitest';
import { inspectLayout, layoutGuide, prepareLayout, prepareLayoutWithDiff } from './layout.js';
import { BLOCK_FIELD_SCHEMAS, BLOCK_ONEOF_SCHEMA, validateBlockSchema } from './block-schemas.js';
import { BLOCK_CATALOG } from '#ui/blocks.js';
import { validateCustomNodes } from '#ui/custom-blocks.js';
import { compactSections, reviewSitePages } from '#ui/page-review.js';
import { sanitizePageBlocks } from '#ui/blocks.js';
import { createRowSchema } from '#lib/schemas.js';
import { callMcpTool, MCP_TOOLS } from './tools.js';

vi.mock('cloudflare:workers', () => ({ env: {} }));
vi.mock('#lib/server/site-pages.js', async importOriginal => ({
	...await importOriginal<typeof import('#lib/server/site-pages.js')>(),
	updateSitePage: async (_user: string, id: string, input: object) => ({ ok: true, page: { id, ...input } }),
	getSitePageById: async () => ({ status: 'published', id: 'live', blocks: [], updatedAt: 7 }),
	listSitePages: async () => [],
	createSitePage: async (_: string, page: unknown) => ({ ok: true, page })
}));
const owner = { id: 'owner', email: '', name: '', image: null, scope: 'cms:write', clientId: '', resource: '' };
const custom = { type: 'custom', nodes: [{ type: 'heading', props: { text: 'Test' } }] };

describe('MCP layouts and publishing', () => {
	it('keeps all examples usable after JSON transport', () => {
		const { blocks } = JSON.parse(JSON.stringify(layoutGuide()));
		expect(blocks).toHaveLength(21);
		for (const { type, example } of blocks) expect(prepareLayout([example])[0].type).toBe(type);
	});
	it('generates strict oneOf block schemas covering every advertised block type', () => {
		const catalogTypes = BLOCK_CATALOG.map((entry) => entry.type);
		expect(Object.keys(BLOCK_FIELD_SCHEMAS).sort()).toEqual([...catalogTypes].sort());
		const oneOf = BLOCK_ONEOF_SCHEMA.oneOf as Array<{ properties: { type: { const: string } }; additionalProperties: boolean }>;
		expect(oneOf.map((s) => s.properties.type.const).sort()).toEqual([...catalogTypes].sort());
		for (const schema of oneOf) {
			expect(schema.additionalProperties).toBe(false);
		}
		for (const name of ['site_page_review', 'site_pages_create', 'site_pages_update', 'site_chrome_set', 'studio_entries_publish']) {
			const tool = MCP_TOOLS.find((t) => t.name === name);
			const blocksSchema = (tool?.inputSchema.properties as Record<string, Record<string, unknown>>)?.blocks;
			expect(blocksSchema?.items).toEqual(BLOCK_ONEOF_SCHEMA);
		}
		const addTool = MCP_TOOLS.find((t) => t.name === 'site_block_add');
		expect((addTool?.inputSchema.properties as Record<string, unknown>)?.block).toEqual(BLOCK_ONEOF_SCHEMA);
		const updateTool = MCP_TOOLS.find((t) => t.name === 'site_block_update');
		expect((updateTool?.inputSchema.properties as Record<string, Record<string, unknown>>)?.block?.additionalProperties).toBe(false);
	});
	it('round-trips every advertised block example with zero schema errors, content loss, or spacing adjustments', () => {
		const { blocks } = JSON.parse(JSON.stringify(layoutGuide()));
		for (const { type, example } of blocks) {
			expect(validateBlockSchema(example), `schema errors for ${type}`).toEqual([]);
			const { blocks: sanitized, adjustments } = prepareLayoutWithDiff([example]);
			expect(sanitized).toHaveLength(1);
			expect(sanitized[0].type).toBe(type);
			expect(sanitized[0].spacing, `spacing drift for ${type}`).toBe(example.spacing);
			expect(adjustments, `unexpected sanitizer adjustments for ${type}`).toEqual([]);
			if (type === 'custom') {
				expect(validateCustomNodes(example.nodes).warnings).toEqual([]);
			}
		}
	});
	it('rejects unknown fields, invalid enums, and non-none spacer spacing in strict block schema validation', () => {
		expect(validateBlockSchema({ type: 'hero', headline: 'Ok', unknownField: true })).toEqual([
			'block.unknownField: unexpected property'
		]);
		expect(validateBlockSchema({ type: 'hero', variant: 'fullscreen' })).toEqual([
			'block.variant: must be one of "centered", "split", "minimal"'
		]);
		expect(validateBlockSchema({ type: 'spacer', spacing: 'compact', size: 'md' })).toEqual([
			'block.spacing: must be one of "none"'
		]);
		expect(validateBlockSchema({ type: 'custom', nodes: [] })).toEqual([
			'block.nodes: requires at least 1 item(s)'
		]);
		expect(validateBlockSchema({ type: 'unknown' })).toEqual([
			'block.type: unknown block type "unknown"'
		]);
	});
	it('preserves legacy spacing and honors explicit choices', () => {
		expect(sanitizePageBlocks([custom])[0].spacing).toBe('md');
		expect(prepareLayout([custom])[0]).toMatchObject({ spacing: 'compact', source: 'mcp' });
		expect(prepareLayout([custom], true)[0].spacing).toBe('none');
		expect(prepareLayout([{ ...custom, spacing: 'lg' }])[0].spacing).toBe('lg');
	});
	it('compacts visible sections without touching hidden sections, spacers or originals', () => {
		const originals = sanitizePageBlocks([custom, { type: 'hero', spacing: 'none' }, { type: 'spacer' }, { ...custom, hidden: true }]);
		const compact = compactSections(originals);
		expect(compact.map(b => b.spacing)).toEqual(['compact', 'none', 'none', 'md']);
		expect(originals[0].spacing).toBe('md');
		expect(compactSections(compact)).toEqual(compact);
	});
	it('rejects silent loss and duplicate keys', () => {
		expect(() => prepareLayout(Array(61).fill(custom))).toThrow(/60/);
		expect(() => prepareLayout([{ type: 'unknown' }])).toThrow(/invalid/);
		expect(() => prepareLayout([{ ...custom, nodes: [] }])).toThrow(/valid node/);
		expect(() => prepareLayout([{ ...custom, spacing: 'xs' }])).toThrow(/spacing/);
		expect(() => prepareLayout(Array(2).fill({ ...custom, id: 'repeat' }))).toThrow(/Duplicate/);
	});
	it('flags actual adjacent padding, duplicate anchors and hidden content', () => {
		const large = { type: 'hero', spacing: 'md', anchorId: 'same' };
		const { findings } = inspectLayout([large, large, { ...large, hideOnMobile: true, hideOnDesktop: true }]);
		expect(findings.map(f => f.index)).toEqual([1, 1, 2]);
	});
	it('reviews nested images and links without write permission', async () => {
		const result = await callMcpTool('site_page_review', { blocks: [{ type: 'custom', nodes: [
			{ type: 'section', style: { padding: 'lg' }, children: [
				{ type: 'image', props: { src: '/test.jpg' } }, { type: 'button', props: { text: 'Read' } }
			] }
		] }] }, { ...owner, scope: 'cms:read' });
		expect(result.isError).toBeFalsy();
		expect(result.content[0].text).toMatch(/image description/);
		expect(result.content[0].text).toMatch(/no destination/);
		expect(result.content[0].text).toMatch(/padding overlap/);
	});
	it('cannot implicitly edit live pages or unpublish via a draft save', async () => {
		const result = await callMcpTool('site_pages_update', { id: 'live', title: 'Changed' }, owner);
		expect(result.content[0].text).toMatch(/Live page/);
		const draft = await callMcpTool('site_pages_update', { id: 'live', title: 'Changed', status: 'draft' }, owner);
		expect(draft.structuredContent).toMatchObject({ page: { status: 'draft', expectedUpdatedAt: 7 } });
		const add = await callMcpTool('site_block_add', { pageId: 'live', block: custom }, owner);
		expect(add.content[0].text).toMatch(/Live page/);
	});
	it('defaults chrome to draft and rejects empty set calls', async () => {
		const input = { slot: '_header' };
		expect((await callMcpTool('site_chrome_set', input, owner)).isError).toBe(true);
		const result = await callMcpTool('site_chrome_set', { ...input, blocks: [custom] }, owner);
		expect(result.structuredContent).toMatchObject({ page: { status: 'draft', blocks: [{ spacing: 'none' }] } });
	});
	it('flags skipped heading levels, duplicate H1s, and broken in-page anchor links', () => {
		const { findings } = inspectLayout([
			{ type: 'hero', headline: 'Main', anchorId: 'top' },
			{
				type: 'custom',
				nodes: [
					{ type: 'heading', props: { text: 'Sub', level: 3 } },
					{ type: 'heading', props: { text: 'Second H1', level: 1 } },
					{ type: 'link', props: { text: 'Jump', href: '#missing' } },
					{ type: 'link', props: { text: 'Top', href: '#top' } }
				]
			}
		]);
		const messages = findings.map((f) => f.message).join(' | ');
		expect(messages).toMatch(/Heading level skipped from H1 to H3/);
		expect(messages).toMatch(/Multiple main headings/);
		expect(messages).toMatch(/Broken in-page link "#missing"/);
		expect(messages).not.toMatch(/#top/);
	});
	it('reports before/after adjustments made by the sanitizer', () => {
		const { adjustments } = inspectLayout([
			{ type: 'hero', headline: 'Hi', primaryHref: 'javascript:alert(1)', bogusField: 'drop-me' }
		]);
		expect(adjustments).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ field: 'primaryHref', before: 'javascript:alert(1)', after: '' }),
				expect.objectContaining({ field: 'bogusField', before: 'drop-me', after: null })
			])
		);
	});
	it('accepts valid sprint assignment at creation', () => {
		expect(createRowSchema.parse({ sprint_id: 'sprint' })).toEqual({ sprint_id: 'sprint' });
		expect(createRowSchema.safeParse({ sprint_id: '' }).success).toBe(false);
	});
	it('flags duplicate titles, duplicate meta descriptions, and orphan non-system pages', () => {
		const findings = reviewSitePages([
			{
				id: 'home',
				slug: 'home',
				title: 'Home',
				description: 'Welcome home',
				status: 'published',
				showInNav: true,
				isSystem: true,
				seo: { title: 'Shared Title', description: 'Shared description' },
				blocks: sanitizePageBlocks([
					{ type: 'hero', primaryHref: '/linked-page#top' },
					{
						type: 'custom',
						nodes: [
							{ type: 'nav', props: { links: [{ label: 'Custom', href: '/from-custom-nav' }] } }
						]
					}
				])
			},
			{
				id: 'linked',
				slug: 'linked-page',
				title: 'Linked',
				status: 'draft',
				showInNav: false,
				seo: { title: 'shared title', description: 'Shared description' },
				blocks: []
			},
			{
				id: 'from-nav',
				slug: 'from-custom-nav',
				title: 'Custom Nav Target',
				status: 'published',
				showInNav: false,
				blocks: []
			},
			{
				id: 'orphan',
				slug: 'lonely-page',
				title: 'Lonely Page',
				status: 'draft',
				showInNav: false,
				blocks: sanitizePageBlocks([{ type: 'cta', primaryHref: '/lonely-page' }])
			},
			{
				id: 'header',
				slug: '_header',
				title: 'Header',
				status: 'published',
				showInNav: false,
				blocks: []
			}
		]);

		expect(findings.filter((f) => f.code === 'duplicate_title').map((f) => f.pageId).sort()).toEqual([
			'home',
			'linked'
		]);
		expect(findings.filter((f) => f.code === 'duplicate_description').map((f) => f.pageId).sort()).toEqual([
			'home',
			'linked'
		]);
		expect(findings.filter((f) => f.code === 'orphan_page').map((f) => f.pageId)).toEqual(['orphan']);
	});
	it('resolves legacy lab_* tool aliases to canonical studio_* tools', async () => {
		const { LEGACY_TOOL_ALIASES } = await import('./tools.js');
		expect(Object.keys(LEGACY_TOOL_ALIASES)).toHaveLength(13);
		for (const [legacy, canonical] of Object.entries(LEGACY_TOOL_ALIASES)) {
			expect(legacy.startsWith('lab_')).toBe(true);
			expect(canonical.startsWith('studio_')).toBe(true);
			expect(MCP_TOOLS.some((t) => t.name === canonical)).toBe(true);
			expect(MCP_TOOLS.some((t) => t.name === legacy)).toBe(false);
		}
		const denied = await callMcpTool('lab_entries_publish', { category: 'x', title: 'y' }, { ...owner, scope: 'cms:read' });
		expect(denied.isError).toBe(true);
		expect(denied.content[0].text).toContain('studio_entries_publish');
	});
});
