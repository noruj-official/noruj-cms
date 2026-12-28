import { describe, expect, it } from 'vitest';
import type { PageBlock } from '#ui/blocks.js';
import { getBlockOutlineParts, moveOutlineItem, removeOutlinePart } from './block-outline.js';

describe('block-outline', () => {
	it('extracts and deletes individual hero elements (badge, button, image)', () => {
		const hero: PageBlock = {
			id: 'h1',
			hidden: false,
			spacing: 'md',
			type: 'hero',
			variant: 'centered',
			eyebrow: 'New Release',
			headline: 'Build Faster',
			subtitle: 'Zero-config edge CMS',
			primaryLabel: 'Get Started',
			primaryHref: '/studio',
			secondaryLabel: 'Docs',
			secondaryHref: '/docs',
			imageUrl: 'https://example.com/hero.png',
			imageAlt: 'Hero graphic'
		};

		const parts = getBlockOutlineParts(hero);
		expect(parts.map((p) => p.label)).toEqual([
			'Badge / Eyebrow',
			'Headline',
			'Subtitle',
			'Primary Button',
			'Secondary Button',
			'Image'
		]);

		const withoutBadge = removeOutlinePart(hero, parts[0]);
		expect(withoutBadge.type === 'hero' && withoutBadge.eyebrow).toBe('');

		const withoutBtn = removeOutlinePart(withoutBadge, parts[3]);
		expect(withoutBtn.type === 'hero' && withoutBtn.primaryLabel).toBe('');
		expect(withoutBtn.type === 'hero' && withoutBtn.primaryHref).toBe('');
	});

	it('reorders and deletes individual collection items', () => {
		const features: PageBlock = {
			id: 'f1',
			hidden: false,
			spacing: 'md',
			type: 'features',
			eyebrow: 'Why us',
			heading: 'Core features',
			subtitle: '',
			columns: 2,
			items: [
				{ id: 'i1', icon: 'zap', title: 'Fast', description: 'Edge cached' },
				{ id: 'i2', icon: 'shield', title: 'Secure', description: 'Strict CSP' }
			]
		};

		const moved = moveOutlineItem(features, 0, 1);
		expect(moved.type === 'features' && moved.items.map((i) => i.id)).toEqual(['i2', 'i1']);

		const parts = getBlockOutlineParts(features);
		const firstItem = parts.find((p) => p.kind === 'item')!;
		const removed = removeOutlinePart(features, firstItem);
		expect(removed.type === 'features' && removed.items.map((i) => i.id)).toEqual(['i2']);
	});

	it('extracts and recursively deletes nested custom block nodes', () => {
		const custom: PageBlock = {
			id: 'c1',
			hidden: false,
			spacing: 'md',
			type: 'custom',
			label: 'Custom Header',
			source: 'manual',
			nodes: [
				{
					id: 'n_nav',
					type: 'section',
					children: [
						{ id: 'n_brand', type: 'text', props: { text: 'Brand' } },
						{ id: 'n_cta', type: 'link', props: { text: 'Contact', href: '/contact' } }
					]
				}
			]
		};

		const parts = getBlockOutlineParts(custom);
		expect(parts).toHaveLength(1);
		expect(parts[0].children?.map((c) => c.nodeId)).toEqual(['n_brand', 'n_cta']);

		const ctaPart = parts[0].children![1];
		const updated = removeOutlinePart(custom, ctaPart);
		expect(updated.type === 'custom' && updated.nodes[0].children?.map((c) => c.id)).toEqual([
			'n_brand'
		]);
	});
});
