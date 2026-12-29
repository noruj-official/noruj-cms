import { SYSTEM_PAGE_SLUGS, type PageBlock, type PageStatus, type SitePageSeo } from './blocks.ts';
import type { CustomNode } from './custom-blocks.ts';

export interface PageReviewInput {
	id: string;
	slug: string;
	title: string;
	description?: string;
	status: PageStatus;
	showInNav?: boolean;
	isSystem?: boolean;
	seo?: Partial<SitePageSeo>;
	blocks?: PageBlock[];
}

export interface SitePageFinding {
	code: 'duplicate_title' | 'duplicate_description' | 'orphan_page';
	pageId: string;
	slug: string;
	message: string;
	relatedPageIds?: string[];
}

export const spacingLabels = {
	none: '0px', compact: '12px on mobile, 20px on larger screens',
	sm: '32px', md: '56px', lg: '80px'
} as const;

export function canCompact(block: PageBlock): boolean {
	return !block.hidden && !(block.hideOnDesktop && block.hideOnMobile)
		&& block.type !== 'spacer' && ['sm', 'md', 'lg'].includes(block.spacing);
}

export function compactSections(blocks: PageBlock[]): PageBlock[] {
	return blocks.map(block => canCompact(block) ? { ...block, spacing: 'compact' } : block);
}

export function reviewPage(blocks: PageBlock[]) {
	const findings: { index: number; blockId: string; message: string }[] = [];
	const anchors = new Set<string>();
	const definedAnchors = new Set<string>();
	const ids = new Set<string>();
	let previous: PageBlock | undefined;
	let lastHeadingLevel = 0;
	let h1Count = 0;

	for (const block of blocks) {
		if (!block.hidden && !(block.hideOnDesktop && block.hideOnMobile) && block.anchorId) {
			definedAnchors.add(block.anchorId);
		}
	}

	blocks.forEach((block, index) => {
		const warn = (message: string) => findings.push({ index, blockId: block.id, message });
		if (ids.has(block.id)) warn('Duplicate block ID. Assign a unique ID before saving.');
		ids.add(block.id);
		if (block.hidden) return;
		if (block.hideOnDesktop && block.hideOnMobile) {
			warn('Hidden on every screen. Enable at least one device.');
			return;
		}
		if (block.anchorId && anchors.has(block.anchorId)) warn('Duplicate anchor #' + block.anchorId + '. Use a unique link target.');
		if (block.anchorId) anchors.add(block.anchorId);
		if (previous && ['md', 'lg'].includes(previous.spacing) && ['md', 'lg'].includes(block.spacing)
			&& !(previous.hideOnMobile && block.hideOnDesktop) && !(previous.hideOnDesktop && block.hideOnMobile))
			warn('Adjacent sections add at least 112px of padding. Consider compact spacing.');
		previous = block;
		if (block.type === 'hero' && block.headline) {
			h1Count += 1;
			if (h1Count > 1) warn('Multiple main headings (H1). Consider using a secondary section heading.');
			lastHeadingLevel = 1;
		}
		if ((block.type === 'hero' || block.type === 'split') && block.imageUrl && !block.imageAlt)
			warn('Add an image description or confirm the image is decorative.');
		if (block.type === 'media' && block.imageUrl && !block.alt)
			warn('Check the media image description.');
		if (block.type === 'custom') {
			if (!block.nodes.length) warn('Empty layout. Add content or remove this block.');
			const visit = (node: CustomNode) => {
				if (node.type === 'heading') {
					const rawLevel = Number(node.props?.level);
					const level = Number.isInteger(rawLevel) && rawLevel >= 1 && rawLevel <= 6 ? rawLevel : 2;
					if (level === 1) {
						h1Count += 1;
						if (h1Count > 1) warn('Multiple main headings (H1). Keep a single H1 per page.');
					}
					if (lastHeadingLevel > 0 && level > lastHeadingLevel + 1) {
						warn(`Heading level skipped from H${lastHeadingLevel} to H${level}. Use sequential headings.`);
					}
					lastHeadingLevel = level;
				}
				if (node.type === 'image' && node.props?.src && !node.props.alt)
					warn('Check the custom image description.');
				if (node.type === 'link' || node.type === 'button') {
					const href = typeof node.props?.href === 'string' ? node.props.href.trim() : '';
					if (!href) {
						warn('A link or button has no destination.');
					} else if (href.startsWith('#') && href.length > 1 && !definedAnchors.has(href.slice(1))) {
						warn(`Broken in-page link "${href}". No visible section uses that anchor ID.`);
					}
				}
				node.children?.forEach(visit);
			};
			block.nodes.forEach(visit);
			if (block.spacing !== 'none' && block.nodes.some(({style}) =>
				[style?.padding, style?.paddingY, style?.paddingTop, style?.paddingBottom].some(v => v && v !== 'none')))
				warn('Inner and outer padding overlap. Choose one place to control vertical space.');
		}
	});
	return findings;
}

function normalizeInternalSlug(raw: unknown): string | null {
	if (typeof raw !== 'string') return null;
	const value = raw.trim();
	if (!value || !value.startsWith('/') || value.startsWith('//')) return null;
	const pathOnly = value.split(/[?#]/, 1)[0] ?? '';
	const slug = pathOnly.replace(/^\/+|\/+$/g, '').toLowerCase();
	return slug || 'home';
}

function collectBlockUrls(blocks: PageBlock[] | undefined): string[] {
	if (!blocks?.length) return [];
	const urls: string[] = [];
	const push = (val: unknown) => {
		if (typeof val === 'string' && val.trim()) urls.push(val);
	};
	const visitCustom = (node: CustomNode) => {
		if (node.type === 'link' || node.type === 'button') {
			push(node.props?.href);
		}
		if (node.type === 'nav' && Array.isArray(node.props?.links)) {
			for (const item of node.props.links) push(item?.href);
		}
		node.children?.forEach(visitCustom);
	};

	for (const block of blocks) {
		switch (block.type) {
			case 'header':
				push(block.primaryHref);
				push(block.secondaryHref);
				for (const item of block.navItems) push(item.href);
				break;
			case 'footer':
				for (const col of block.columns) {
					for (const link of col.links) push(link.href);
				}
				break;
			case 'hero':
			case 'cta':
				push(block.primaryHref);
				push(block.secondaryHref);
				break;
			case 'split':
				push(block.ctaHref);
				break;
			case 'cards':
			case 'logo_cloud':
				for (const item of block.items) push(item.href);
				break;
			case 'pricing':
				for (const item of block.items) push(item.ctaHref);
				break;
			case 'custom':
				block.nodes.forEach(visitCustom);
				break;
			default:
				break;
		}
	}
	return urls;
}

export function reviewSitePages(pages: PageReviewInput[]): SitePageFinding[] {
	const findings: SitePageFinding[] = [];
	const byTitle = new Map<string, PageReviewInput[]>();
	const byDescription = new Map<string, PageReviewInput[]>();
	const linkedBy = new Map<string, Set<string>>();

	for (const page of pages) {
		const isChrome = page.slug.startsWith('_');
		if (!isChrome) {
			const effectiveTitle = (page.seo?.title || page.title || '').trim().toLowerCase();
			if (effectiveTitle) {
				const list = byTitle.get(effectiveTitle) ?? [];
				list.push(page);
				byTitle.set(effectiveTitle, list);
			}

			const effectiveDescription = (page.seo?.description || page.description || '').trim().toLowerCase();
			if (effectiveDescription) {
				const list = byDescription.get(effectiveDescription) ?? [];
				list.push(page);
				byDescription.set(effectiveDescription, list);
			}
		}

		for (const url of collectBlockUrls(page.blocks)) {
			const targetSlug = normalizeInternalSlug(url);
			if (!targetSlug) continue;
			const sources = linkedBy.get(targetSlug) ?? new Set<string>();
			sources.add(page.id);
			linkedBy.set(targetSlug, sources);
		}
	}

	for (const group of byTitle.values()) {
		if (group.length < 2) continue;
		for (const page of group) {
			const relatedPageIds = group.filter((other) => other.id !== page.id).map((other) => other.id);
			const label = (page.seo?.title || page.title).trim();
			findings.push({
				code: 'duplicate_title',
				pageId: page.id,
				slug: page.slug,
				message: `Duplicate page/SEO title "${label}" is shared with ${relatedPageIds.length} other page${relatedPageIds.length === 1 ? '' : 's'}.`,
				relatedPageIds
			});
		}
	}

	for (const group of byDescription.values()) {
		if (group.length < 2) continue;
		for (const page of group) {
			const relatedPageIds = group.filter((other) => other.id !== page.id).map((other) => other.id);
			findings.push({
				code: 'duplicate_description',
				pageId: page.id,
				slug: page.slug,
				message: `Duplicate SEO meta description is shared with ${relatedPageIds.length} other page${relatedPageIds.length === 1 ? '' : 's'}.`,
				relatedPageIds
			});
		}
	}

	for (const page of pages) {
		if (page.isSystem || SYSTEM_PAGE_SLUGS.has(page.slug) || page.slug.startsWith('_')) continue;
		if (page.showInNav) continue;
		const sources = linkedBy.get(page.slug.toLowerCase());
		const hasInboundLink = sources ? Array.from(sources).some((sourceId) => sourceId !== page.id) : false;
		if (!hasInboundLink) {
			findings.push({
				code: 'orphan_page',
				pageId: page.id,
				slug: page.slug,
				message: `Orphan page "/${page.slug}" is not in navigation and is not linked from any other page.`
			});
		}
	}

	return findings;
}
