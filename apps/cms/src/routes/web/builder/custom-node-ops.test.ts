import { describe, expect, it } from 'vitest';
import type { CustomNode } from '#ui/custom-blocks.js';
import {
	appendCustomNode,
	createDefaultCustomNode,
	deleteCustomNodeById,
	duplicateCustomNodeById,
	findCustomNode,
	moveCustomNodeById,
	updateCustomNodeProps,
	updateCustomNodeStyle
} from './custom-node-ops.js';

const sampleTree = (): CustomNode[] => [
	{
		id: 'sec_1',
		type: 'section',
		children: [
			{ id: 'txt_1', type: 'heading', props: { text: 'Old Title', level: 2 } },
			{ id: 'btn_1', type: 'button', props: { text: 'Go', href: '/studio', variant: 'primary' } }
		]
	}
];

describe('custom-node-ops', () => {
	it('finds and updates props and style on nested nodes', () => {
		let tree = sampleTree();
		expect(findCustomNode(tree, 'txt_1')?.props?.text).toBe('Old Title');

		tree = updateCustomNodeProps(tree, 'txt_1', { text: 'New Title', level: 1 });
		expect(findCustomNode(tree, 'txt_1')?.props?.text).toBe('New Title');
		expect(findCustomNode(tree, 'txt_1')?.props?.level).toBe(1);

		tree = updateCustomNodeStyle(tree, 'btn_1', { bgColor: '#111111', radius: 'full' });
		expect(findCustomNode(tree, 'btn_1')?.style?.bgColor).toBe('#111111');
		expect(findCustomNode(tree, 'btn_1')?.style?.radius).toBe('full');
	});

	it('appends, moves, duplicates, and deletes nodes at any depth', () => {
		let tree = sampleTree();
		const badge = createDefaultCustomNode('badge');
		tree = appendCustomNode(tree, 'sec_1', badge);
		expect(tree[0].children).toHaveLength(3);

		tree = moveCustomNodeById(tree, badge.id, -1);
		expect(tree[0].children?.[1].id).toBe(badge.id);

		const dup = duplicateCustomNodeById(tree, 'txt_1');
		expect(dup.createdId).toBeTruthy();
		expect(dup.nodes[0].children).toHaveLength(4);

		tree = deleteCustomNodeById(dup.nodes, dup.createdId!);
		expect(tree[0].children).toHaveLength(3);
	});
});
