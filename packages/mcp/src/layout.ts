import {
	BLOCK_CATALOG, createDefaultBlock, MAX_BLOCKS_PER_PAGE, sanitizePageBlocks
} from '#ui/blocks.js';
import { reviewPage, spacingLabels } from '#ui/page-review.js';

export function layoutGuide() {
	return {
		guidance: 'Prefer native blocks. Reserve custom for live feeds, chrome or unsupported layouts. Use compact for 24px mobile / 40px desktop between two sections, none for padded chrome. Avoid nested vertical padding and spacers.',
		paddingPerSide: spacingLabels,
		blocks: BLOCK_CATALOG.map(item => {
			const { id: _id, ...example } = createDefaultBlock(item.type);
			return { ...item, example };
		})
	};
}

export interface SanitizerAdjustment {
	index: number;
	id: string;
	type: string;
	field: string;
	before: unknown;
	after: unknown;
}

function deepEqual(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
	if (Array.isArray(a) || Array.isArray(b)) {
		if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
		return a.every((item, i) => deepEqual(item, b[i]));
	}
	const objA = a as Record<string, unknown>;
	const objB = b as Record<string, unknown>;
	const keysA = Object.keys(objA).filter((k) => objA[k] !== undefined);
	const keysB = Object.keys(objB).filter((k) => objB[k] !== undefined);
	if (keysA.length !== keysB.length) return false;
	return keysA.every((k) => Object.hasOwn(objB, k) && deepEqual(objA[k], objB[k]));
}

function collectAdjustments(
	before: Record<string, unknown>,
	after: Record<string, unknown>,
	meta: { index: number; id: string; type: string }
): SanitizerAdjustment[] {
	const changes: SanitizerAdjustment[] = [];
	for (const key of Object.keys(before)) {
		if (key === 'id' || key === 'source') continue;
		const b = before[key];
		if (b === undefined) continue;
		const a = after[key];
		if (!deepEqual(b, a)) {
			changes.push({ ...meta, field: key, before: b, after: a ?? null });
		}
	}
	return changes;
}

export function prepareLayoutWithDiff(raw: unknown, chrome = false) {
	if (!Array.isArray(raw)) throw new Error('Expected an array of blocks.');
	if (raw.length > MAX_BLOCKS_PER_PAGE) throw new Error('A page can contain at most ' + MAX_BLOCKS_PER_PAGE + ' blocks.');
	const ids = new Set<string>();
	const candidates = raw.map((input, index) => {
		if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid block at index ' + index);
		const spacing = input.spacing === undefined ? (chrome ? 'none' : 'compact') : input.spacing;
		if (typeof spacing !== 'string' || !Object.hasOwn(spacingLabels, spacing)) throw new Error('Invalid spacing at index ' + index);
		return { ...input, spacing, ...(input.type === 'custom' ? { source: 'mcp' } : {}) };
	});
	const blocks = sanitizePageBlocks(candidates);
	if (blocks.length !== raw.length) throw new Error('Unknown or invalid block. Check site_layout_guide for supported types.');
	const adjustments: SanitizerAdjustment[] = [];
	for (let i = 0; i < blocks.length; i++) {
		const block = blocks[i];
		if (ids.has(block.id)) throw new Error('Duplicate block ID: ' + block.id);
		ids.add(block.id);
		if (block.type === 'custom' && !block.nodes.length) throw new Error('Custom block needs at least one valid node.');
		adjustments.push(
			...collectAdjustments(
				candidates[i] as Record<string, unknown>,
				block as unknown as Record<string, unknown>,
				{ index: i, id: block.id, type: block.type }
			)
		);
	}
	return { blocks, adjustments };
}

export function prepareLayout(raw: unknown, chrome = false) {
	return prepareLayoutWithDiff(raw, chrome).blocks;
}

export function inspectLayout(raw: unknown, chrome = false) {
	const { blocks, adjustments } = prepareLayoutWithDiff(raw, chrome);
	return { blocks, findings: reviewPage(blocks), adjustments };
}
