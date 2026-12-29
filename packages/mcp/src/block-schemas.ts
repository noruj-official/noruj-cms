import {
	BLOCK_CATALOG,
	FEATURE_ICON_NAMES,
	MAX_BLOCKS_PER_PAGE,
	MAX_ITEMS_PER_BLOCK,
	type BlockSpacing,
	type BlockType
} from '#ui/blocks.js';
import { spacingLabels } from '#ui/page-review.js';

export type JsonSchema = Record<string, unknown>;

const str = (maxLength?: number): JsonSchema =>
	maxLength !== undefined ? { type: 'string', maxLength } : { type: 'string' };

const bool = (): JsonSchema => ({ type: 'boolean' });

const enumOf = (values: readonly string[]): JsonSchema => ({ type: 'string', enum: [...values] });

const intEnum = (values: readonly number[]): JsonSchema => ({ type: 'integer', enum: [...values] });

const itemList = (properties: Record<string, JsonSchema>, maxItems: number): JsonSchema => ({
	type: 'array',
	maxItems,
	items: {
		type: 'object',
		properties: { id: str(64), ...properties },
		additionalProperties: false
	}
});

const SPACING_KEYS = Object.keys(spacingLabels) as BlockSpacing[];
const SURFACE_VALUES = ['default', 'muted', 'elevated', 'accent', 'transparent'] as const;

export const BASE_BLOCK_PROPERTIES: Record<string, JsonSchema> = {
	id: str(64),
	hidden: bool(),
	spacing: enumOf(SPACING_KEYS),
	surface: enumOf(SURFACE_VALUES),
	anchorId: str(48),
	hideOnMobile: bool(),
	hideOnDesktop: bool()
};

export interface BlockFieldSpec {
	spacing?: readonly BlockSpacing[];
	properties: Record<string, JsonSchema>;
	required?: readonly string[];
}

export const BLOCK_FIELD_SCHEMAS: Record<BlockType, BlockFieldSpec> = {
	header: {
		spacing: ['none'],
		properties: {
			variant: enumOf(['classic', 'glass-pill', 'rounded-bar', 'overlay-fluted', 'floating-island', 'minimal-split']),
			brandName: str(80),
			logoUrl: str(),
			useSiteNav: bool(),
			navItems: itemList(
				{
					id: str(64),
					label: str(48),
					href: str()
				},
				10
			),
			secondaryLabel: str(48),
			secondaryHref: str(),
			primaryLabel: str(48),
			primaryHref: str(),
			showThemeToggle: bool(),
			showSearch: bool(),
			sticky: bool(),
			showBackdrop: bool(),
			showBorder: bool()
		}
	},
	footer: {
		spacing: ['none'],
		properties: {
			variant: enumOf([
				'classic',
				'brand-3col',
				'editorial-watermark',
				'sitemap-6col',
				'brand-4col',
				'brand-4col-boxed',
				'minimal-split-grid'
			]),
			brandName: str(80),
			tagline: str(200),
			copyright: str(200),
			rightNote: str(120),
			showSocial: bool(),
			showTopBorder: bool(),
			showWatermark: bool(),
			columns: itemList(
				{
					id: str(64),
					heading: str(48),
					links: itemList(
						{
							id: str(64),
							label: str(48),
							href: str(),
							badge: str(24)
						},
						10
					)
				},
				6
			)
		}
	},
	hero: {
		properties: {
			variant: enumOf(['centered', 'split', 'minimal']),
			eyebrow: str(80),
			headline: str(220),
			subtitle: str(500),
			primaryLabel: str(60),
			primaryHref: str(),
			secondaryLabel: str(60),
			secondaryHref: str(),
			imageUrl: str(),
			imageAlt: str(160)
		}
	},
	rich_text: {
		properties: {
			heading: str(160),
			body: str(20000),
			maxWidth: enumOf(['narrow', 'normal', 'wide'])
		}
	},
	features: {
		properties: {
			eyebrow: str(80),
			heading: str(160),
			subtitle: str(320),
			columns: intEnum([2, 3, 4]),
			items: itemList(
				{
					icon: enumOf(FEATURE_ICON_NAMES),
					title: str(100),
					description: str(320)
				},
				MAX_ITEMS_PER_BLOCK
			)
		}
	},
	cards: {
		properties: {
			eyebrow: str(80),
			heading: str(160),
			subtitle: str(320),
			columns: intEnum([2, 3]),
			items: itemList(
				{
					badge: str(40),
					title: str(120),
					description: str(320),
					href: str(),
					linkLabel: str(48)
				},
				MAX_ITEMS_PER_BLOCK
			)
		}
	},
	split: {
		properties: {
			mediaPosition: enumOf(['left', 'right']),
			eyebrow: str(80),
			heading: str(180),
			body: str(2000),
			ctaLabel: str(60),
			ctaHref: str(),
			imageUrl: str(),
			imageAlt: str(160)
		}
	},
	cta: {
		properties: {
			style: enumOf(['surface', 'accent', 'outline']),
			eyebrow: str(80),
			heading: str(180),
			body: str(400),
			primaryLabel: str(60),
			primaryHref: str(),
			secondaryLabel: str(60),
			secondaryHref: str()
		}
	},
	stats: {
		properties: {
			heading: str(120),
			items: itemList(
				{
					value: str(32),
					label: str(64),
					detail: str(120)
				},
				8
			)
		}
	},
	quote: {
		properties: {
			style: enumOf(['editorial', 'card']),
			text: str(800),
			author: str(100),
			role: str(120)
		}
	},
	faq: {
		properties: {
			eyebrow: str(80),
			heading: str(160),
			items: itemList(
				{
					question: str(220),
					answer: str(2000)
				},
				MAX_ITEMS_PER_BLOCK
			)
		}
	},
	pricing: {
		properties: {
			eyebrow: str(80),
			heading: str(160),
			subtitle: str(320),
			columns: intEnum([2, 3]),
			items: itemList(
				{
					badge: str(40),
					name: str(80),
					price: str(32),
					period: str(32),
					description: str(220),
					features: { type: 'array', maxItems: 16, items: str(120) },
					ctaLabel: str(48),
					ctaHref: str(),
					highlighted: bool()
				},
				6
			)
		}
	},
	testimonials: {
		properties: {
			eyebrow: str(80),
			heading: str(160),
			columns: intEnum([2, 3]),
			items: itemList(
				{
					quote: str(600),
					author: str(100),
					role: str(120),
					avatarUrl: str()
				},
				MAX_ITEMS_PER_BLOCK
			)
		}
	},
	logo_cloud: {
		properties: {
			label: str(120),
			items: itemList(
				{
					name: str(80),
					imageUrl: str(),
					href: str()
				},
				16
			)
		}
	},
	gallery: {
		properties: {
			eyebrow: str(80),
			heading: str(160),
			columns: intEnum([2, 3, 4]),
			aspect: enumOf(['16/9', '4/3', '1/1']),
			items: itemList(
				{
					imageUrl: str(),
					alt: str(200),
					caption: str(200)
				},
				MAX_ITEMS_PER_BLOCK
			)
		}
	},
	timeline: {
		properties: {
			eyebrow: str(80),
			heading: str(160),
			subtitle: str(320),
			items: itemList(
				{
					label: str(48),
					title: str(120),
					description: str(400)
				},
				MAX_ITEMS_PER_BLOCK
			)
		}
	},
	media: {
		properties: {
			imageUrl: str(),
			alt: str(200),
			caption: str(240),
			aspect: enumOf(['16/9', '4/3', 'auto']),
			width: enumOf(['normal', 'wide', 'full'])
		}
	},
	embed: {
		properties: {
			youtubeUrl: str(300),
			youtubeId: str(32),
			title: str(160),
			caption: str(240)
		}
	},
	spacer: {
		spacing: ['none'],
		properties: {
			size: enumOf(['sm', 'md', 'lg']),
			showDivider: bool()
		}
	},
	form: {
		properties: {
			formSlug: str(64),
			heading: str(160),
			subheading: str(400),
			layout: enumOf(['card', 'stacked', 'split']),
			submitLabel: str(60)
		},
		required: ['formSlug']
	},
	custom: {
		properties: {
			label: str(120),
			source: enumOf(['manual', 'mcp']),
			nodes: { type: 'array', minItems: 1, items: { type: 'object' } }
		},
		required: ['nodes']
	}
};

export function buildBlockSchema(type: BlockType): JsonSchema {
	const spec = BLOCK_FIELD_SCHEMAS[type];
	const baseProps: Record<string, JsonSchema> = spec.spacing
		? { ...BASE_BLOCK_PROPERTIES, spacing: enumOf(spec.spacing) }
		: BASE_BLOCK_PROPERTIES;

	return {
		type: 'object',
		properties: {
			type: { const: type },
			...baseProps,
			...spec.properties
		},
		required: ['type', ...(spec.required ?? [])],
		additionalProperties: false
	};
}

export const BLOCK_ONEOF_SCHEMA: JsonSchema = {
	oneOf: BLOCK_CATALOG.map((entry) => buildBlockSchema(entry.type))
};

export const BLOCK_ARRAY_SCHEMA: JsonSchema = {
	type: 'array',
	maxItems: MAX_BLOCKS_PER_PAGE,
	items: BLOCK_ONEOF_SCHEMA
};

function mergePatchProperties(): Record<string, JsonSchema> {
	const merged: Record<string, JsonSchema> = {
		type: enumOf(BLOCK_CATALOG.map((entry) => entry.type)),
		...BASE_BLOCK_PROPERTIES
	};
	for (const spec of Object.values(BLOCK_FIELD_SCHEMAS)) {
		for (const [key, propSchema] of Object.entries(spec.properties)) {
			const existing = merged[key];
			if (!existing) {
				merged[key] = propSchema;
				continue;
			}
			if (JSON.stringify(existing) === JSON.stringify(propSchema)) continue;
			if (
				existing.type === propSchema.type &&
				Array.isArray(existing.enum) &&
				Array.isArray(propSchema.enum)
			) {
				merged[key] = {
					type: existing.type,
					enum: [...new Set([...existing.enum, ...propSchema.enum])]
				};
			} else if (existing.type === 'array' && propSchema.type === 'array') {
				merged[key] = { type: 'array', items: { type: 'object' } };
			}
		}
	}
	return merged;
}

export const BLOCK_PATCH_SCHEMA: JsonSchema = {
	type: 'object',
	properties: mergePatchProperties(),
	additionalProperties: false
};

function validateValue(value: unknown, schema: JsonSchema, path: string, errors: string[]): void {
	if ('const' in schema) {
		if (value !== schema.const) errors.push(`${path}: expected ${JSON.stringify(schema.const)}`);
		return;
	}
	if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
		errors.push(`${path}: must be one of ${schema.enum.map((v) => JSON.stringify(v)).join(', ')}`);
		return;
	}
	switch (schema.type) {
		case 'string':
			if (typeof value !== 'string') {
				errors.push(`${path}: expected string`);
			} else if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) {
				errors.push(`${path}: exceeds maxLength ${schema.maxLength}`);
			}
			break;
		case 'boolean':
			if (typeof value !== 'boolean') errors.push(`${path}: expected boolean`);
			break;
		case 'integer':
			if (typeof value !== 'number' || !Number.isInteger(value)) {
				errors.push(`${path}: expected integer`);
			}
			break;
		case 'array':
			if (!Array.isArray(value)) {
				errors.push(`${path}: expected array`);
				break;
			}
			if (typeof schema.minItems === 'number' && value.length < schema.minItems) {
				errors.push(`${path}: requires at least ${schema.minItems} item(s)`);
			}
			if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) {
				errors.push(`${path}: exceeds maxItems ${schema.maxItems}`);
			}
			if (schema.items && typeof schema.items === 'object') {
				value.forEach((item, idx) => validateValue(item, schema.items as JsonSchema, `${path}[${idx}]`, errors));
			}
			break;
		case 'object': {
			if (!value || typeof value !== 'object' || Array.isArray(value)) {
				errors.push(`${path}: expected object`);
				break;
			}
			const record = value as Record<string, unknown>;
			const props = (schema.properties ?? {}) as Record<string, JsonSchema>;
			const required = Array.isArray(schema.required) ? (schema.required as string[]) : [];
			for (const req of required) {
				if (!(req in record) || record[req] === undefined) errors.push(`${path}.${req}: required`);
			}
			for (const [key, val] of Object.entries(record)) {
				if (val === undefined) continue;
				const propSchema = props[key];
				if (!propSchema) {
					if (schema.additionalProperties === false) errors.push(`${path}.${key}: unexpected property`);
					continue;
				}
				validateValue(val, propSchema, `${path}.${key}`, errors);
			}
			break;
		}
	}
}

export function validateBlockSchema(block: unknown): string[] {
	if (!block || typeof block !== 'object' || Array.isArray(block)) {
		return ['block: expected object'];
	}
	const type = (block as Record<string, unknown>).type;
	if (typeof type !== 'string' || !Object.hasOwn(BLOCK_FIELD_SCHEMAS, type)) {
		return [`block.type: unknown block type ${JSON.stringify(type)}`];
	}
	const errors: string[] = [];
	validateValue(block, buildBlockSchema(type as BlockType), 'block', errors);
	return errors;
}
