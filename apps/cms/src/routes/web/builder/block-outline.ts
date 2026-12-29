import type { PageBlock } from '#ui/blocks.js';
import type { CustomNode } from '#ui/custom-blocks.js';

export type OutlinePartKind =
	| 'field'
	| 'button'
	| 'image'
	| 'item'
	| 'custom-node';

export interface OutlinePart {
	key: string;
	kind: OutlinePartKind;
	label: string;
	preview: string;
	/** Optional element ID inside BlockInspector to focus when clicked. */
	focusId?: string;
	/** Field keys cleared on delete (for scalar fields/buttons/images). */
	clearFields?: Record<string, string>;
	/** Collection item index (for blocks with `items`). */
	itemIndex?: number;
	itemCount?: number;
	/** Custom AST node id (for `block.type === 'custom'`). */
	nodeId?: string;
	children?: OutlinePart[];
}

function trunc(value: string, max = 38): string {
	const cleaned = value.replace(/\s+/g, ' ').trim();
	if (!cleaned) return '';
	return cleaned.length > max ? `${cleaned.slice(0, max - 1)}…` : cleaned;
}

function fieldPart(
	key: string,
	kind: OutlinePartKind,
	label: string,
	value: string,
	clearFields: Record<string, string>,
	focusId?: string
): OutlinePart | null {
	if (!value.trim()) return null;
	return { key, kind, label, preview: trunc(value), clearFields, focusId };
}

function customNodeToPart(node: CustomNode): OutlinePart {
	const text =
		typeof node.props?.text === 'string'
			? node.props.text
			: typeof node.props?.label === 'string'
				? node.props.label
				: typeof node.props?.title === 'string'
					? node.props.title
					: typeof node.props?.href === 'string'
						? node.props.href
						: '';
	const children = Array.isArray(node.children) && node.children.length > 0
		? node.children.map(customNodeToPart)
		: undefined;
	return {
		key: `node:${node.id}`,
		kind: 'custom-node',
		label: node.type.replaceAll('_', ' '),
		preview: text ? trunc(text) : children ? `${children.length} inner` : '',
		nodeId: node.id,
		children
	};
}

function itemLabel(item: Record<string, unknown>, fallbackIdx: number): string {
	const candidate =
		(typeof item.title === 'string' && item.title) ||
		(typeof item.name === 'string' && item.name) ||
		(typeof item.question === 'string' && item.question) ||
		(typeof item.label === 'string' && item.label) ||
		(typeof item.author === 'string' && item.author) ||
		(typeof item.value === 'string' && item.value) ||
		(typeof item.alt === 'string' && item.alt) ||
		(typeof item.caption === 'string' && item.caption) ||
		'';
	return candidate ? trunc(candidate) : `Item ${fallbackIdx + 1}`;
}

export function getBlockOutlineParts(block: PageBlock): OutlinePart[] {
	const parts: Array<OutlinePart | null> = [];

	switch (block.type) {
		case 'header':
			parts.push(
				fieldPart('brandName', 'field', 'Brand Name', block.brandName, { brandName: '' }, 'blk-header-brand'),
				fieldPart('primary', 'button', 'Primary CTA', block.primaryLabel || block.primaryHref, {
					primaryLabel: '',
					primaryHref: ''
				}, 'blk-header-pri-label'),
				fieldPart('secondary', 'button', 'Secondary Action', block.secondaryLabel || block.secondaryHref, {
					secondaryLabel: '',
					secondaryHref: ''
				}, 'blk-header-sec-label')
			);
			break;
		case 'footer':
			parts.push(
				fieldPart('brandName', 'field', 'Brand Name', block.brandName, { brandName: '' }, 'blk-footer-brand'),
				fieldPart('tagline', 'field', 'Tagline', block.tagline, { tagline: '' }, 'blk-footer-tagline'),
				fieldPart('copyright', 'field', 'Copyright', block.copyright, { copyright: '' }, 'blk-footer-copy')
			);
			break;
		case 'hero':
			parts.push(
				fieldPart('eyebrow', 'field', 'Badge / Eyebrow', block.eyebrow, { eyebrow: '' }, 'blk-hero-eyebrow'),
				fieldPart('headline', 'field', 'Headline', block.headline, { headline: '' }, 'blk-hero-headline'),
				fieldPart('subtitle', 'field', 'Subtitle', block.subtitle, { subtitle: '' }, 'blk-hero-subtitle'),
				fieldPart('primary', 'button', 'Primary Button', block.primaryLabel || block.primaryHref, {
					primaryLabel: '',
					primaryHref: ''
				}, 'blk-hero-primary-label'),
				fieldPart('secondary', 'button', 'Secondary Button', block.secondaryLabel || block.secondaryHref, {
					secondaryLabel: '',
					secondaryHref: ''
				}, 'blk-hero-secondary-label'),
				fieldPart('image', 'image', 'Image', block.imageAlt || block.imageUrl, {
					imageUrl: '',
					imageAlt: ''
				}, 'blk-hero-image-url')
			);
			break;
		case 'split':
			parts.push(
				fieldPart('eyebrow', 'field', 'Badge / Eyebrow', block.eyebrow, { eyebrow: '' }),
				fieldPart('heading', 'field', 'Heading', block.heading, { heading: '' }),
				fieldPart('body', 'field', 'Body', block.body, { body: '' }),
				fieldPart('cta', 'button', 'Button', block.ctaLabel || block.ctaHref, { ctaLabel: '', ctaHref: '' }),
				fieldPart('image', 'image', 'Image', block.imageAlt || block.imageUrl, { imageUrl: '', imageAlt: '' })
			);
			break;
		case 'cta':
			parts.push(
				fieldPart('eyebrow', 'field', 'Badge / Eyebrow', block.eyebrow, { eyebrow: '' }),
				fieldPart('heading', 'field', 'Heading', block.heading, { heading: '' }),
				fieldPart('body', 'field', 'Body', block.body, { body: '' }),
				fieldPart('primary', 'button', 'Primary Button', block.primaryLabel || block.primaryHref, {
					primaryLabel: '',
					primaryHref: ''
				}),
				fieldPart('secondary', 'button', 'Secondary Button', block.secondaryLabel || block.secondaryHref, {
					secondaryLabel: '',
					secondaryHref: ''
				})
			);
			break;
		case 'rich_text':
			parts.push(
				fieldPart('heading', 'field', 'Heading', block.heading, { heading: '' }),
				fieldPart('body', 'field', 'Body', block.body, { body: '' })
			);
			break;
		case 'quote':
			parts.push(
				fieldPart('text', 'field', 'Quote', block.text, { text: '' }),
				fieldPart('author', 'field', 'Author', block.author, { author: '' }),
				fieldPart('role', 'field', 'Role', block.role, { role: '' })
			);
			break;
		case 'media':
			parts.push(
				fieldPart('image', 'image', 'Image', block.alt || block.imageUrl, { imageUrl: '', alt: '' }),
				fieldPart('caption', 'field', 'Caption', block.caption, { caption: '' })
			);
			break;
		case 'embed':
			parts.push(
				fieldPart('title', 'field', 'Title', block.title, { title: '' }),
				fieldPart('youtubeId', 'field', 'YouTube Video', block.youtubeId, { youtubeId: '' })
			);
			break;
		case 'form':
			parts.push(
				fieldPart('heading', 'field', 'Heading', block.heading, { heading: '' }),
				fieldPart('subheading', 'field', 'Subheading', block.subheading, { subheading: '' }),
				fieldPart('submitLabel', 'button', 'Submit Button', block.submitLabel, { submitLabel: '' }),
				fieldPart('formSlug', 'field', 'Form', block.formSlug, { formSlug: '' })
			);
			break;
		case 'custom':
			return block.nodes.map(customNodeToPart);
		case 'spacer':
			return [];
		default: {
			const record = block as unknown as Record<string, unknown>;
			if (typeof record.eyebrow === 'string') {
				parts.push(fieldPart('eyebrow', 'field', 'Badge / Eyebrow', record.eyebrow, { eyebrow: '' }));
			}
			if (typeof record.heading === 'string') {
				parts.push(fieldPart('heading', 'field', 'Heading', record.heading, { heading: '' }));
			}
			if (typeof record.subtitle === 'string') {
				parts.push(fieldPart('subtitle', 'field', 'Subtitle', record.subtitle, { subtitle: '' }));
			}
			if (typeof record.label === 'string') {
				parts.push(fieldPart('label', 'field', 'Label', record.label, { label: '' }));
			}
			if (Array.isArray(record.items)) {
				const count = record.items.length;
				record.items.forEach((raw, idx) => {
					const item = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
					const id = typeof item.id === 'string' && item.id ? item.id : String(idx);
					parts.push({
						key: `item:${id}`,
						kind: 'item',
						label: itemLabel(item, idx),
						preview: `#${idx + 1}`,
						itemIndex: idx,
						itemCount: count
					});
				});
			}
			break;
		}
	}

	return parts.filter((p): p is OutlinePart => p !== null);
}

function removeCustomNode(nodes: CustomNode[], targetId: string): CustomNode[] {
	const out: CustomNode[] = [];
	for (const node of nodes) {
		if (node.id === targetId) continue;
		if (Array.isArray(node.children)) {
			out.push({ ...node, children: removeCustomNode(node.children, targetId) });
		} else {
			out.push(node);
		}
	}
	return out;
}

export function removeOutlinePart(block: PageBlock, part: OutlinePart): PageBlock {
	if (part.clearFields) {
		return { ...block, ...part.clearFields } as PageBlock;
	}
	if (part.kind === 'custom-node' && part.nodeId && block.type === 'custom') {
		return { ...block, nodes: removeCustomNode(block.nodes, part.nodeId) };
	}
	if (part.kind === 'item' && typeof part.itemIndex === 'number') {
		const record = block as unknown as Record<string, unknown>;
		if (Array.isArray(record.items)) {
			const nextItems = record.items.filter((_, idx) => idx !== part.itemIndex);
			return { ...block, items: nextItems } as PageBlock;
		}
	}
	return block;
}

export function moveOutlineItem(block: PageBlock, itemIndex: number, dir: -1 | 1): PageBlock {
	const record = block as unknown as Record<string, unknown>;
	if (!Array.isArray(record.items)) return block;
	const target = itemIndex + dir;
	if (target < 0 || target >= record.items.length) return block;
	const nextItems = record.items.slice();
	const [moved] = nextItems.splice(itemIndex, 1);
	nextItems.splice(target, 0, moved);
	return { ...block, items: nextItems } as PageBlock;
}
