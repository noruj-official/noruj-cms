import type { CustomNode, CustomNodeProps, CustomNodeStyle, CustomNodeType } from '#ui/custom-blocks.js';

export const CONTAINER_NODE_TYPES = new Set<CustomNodeType>(['section', 'stack', 'grid', 'card']);

export function isContainerNode(type: CustomNodeType): boolean {
	return CONTAINER_NODE_TYPES.has(type);
}

export function makeCustomNodeId(type: string): string {
	const suffix =
		typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
			? crypto.randomUUID().slice(0, 8)
			: Math.random().toString(36).slice(2, 10);
	return `${type}_${suffix}`;
}

export function createDefaultCustomNode(type: CustomNodeType): CustomNode {
	const id = makeCustomNodeId(type);
	switch (type) {
		case 'section':
			return { id, type, style: { paddingY: 'md', gap: 'md' }, children: [] };
		case 'stack':
			return { id, type, style: { direction: 'col', gap: 'sm' }, children: [] };
		case 'grid':
			return { id, type, style: { columns: 3, gap: 'md' }, children: [] };
		case 'card':
			return { id, type, style: { surface: 'elevated', padding: 'md', radius: 'lg', border: true, gap: 'xs' }, children: [] };
		case 'heading':
			return { id, type, props: { text: 'New heading', level: 2 } };
		case 'text':
			return { id, type, props: { text: 'Write your copy here.' } };
		case 'eyebrow':
			return { id, type, props: { text: 'Section' } };
		case 'badge':
			return { id, type, props: { text: 'Badge' } };
		case 'button':
			return { id, type, props: { text: 'Click here', href: '/', variant: 'primary' } };
		case 'link':
			return { id, type, props: { text: 'Learn more', href: '/' } };
		case 'image':
			return { id, type, props: { src: '', alt: '' } };
		case 'stat':
			return { id, type, props: { value: '100%', label: 'Metric', detail: '' } };
		case 'quote':
			return { id, type, props: { text: 'Quote text', attribution: '' } };
		case 'divider':
		case 'spacer':
			return { id, type };
		case 'videos_feed':
			return { id, type, props: { source: 'videos', sort: 'latest', limit: 6, columns: 3, layout: 'grid' } };
		case 'entries_feed':
			return { id, type, props: { limit: 6, columns: 3, layout: 'grid', showSummary: true, showDate: true } };
		case 'nav':
			return { id, type, props: { useSiteNav: true, orientation: 'row', links: [] } };
		case 'brand':
			return { id, type, props: { showLogo: true, showName: true } };
		case 'social_links':
			return { id, type, props: { orientation: 'row', showLabels: true } };
		default:
			return { id, type, props: {} };
	}
}

export function findCustomNode(nodes: CustomNode[], targetId: string): CustomNode | null {
	for (const node of nodes) {
		if (node.id === targetId) return node;
		if (Array.isArray(node.children)) {
			const found = findCustomNode(node.children, targetId);
			if (found) return found;
		}
	}
	return null;
}

export function updateCustomNodeProps(
	nodes: CustomNode[],
	targetId: string,
	patch: Partial<CustomNodeProps>
): CustomNode[] {
	return nodes.map((node) => {
		if (node.id === targetId) {
			return { ...node, props: { ...(node.props ?? {}), ...patch } };
		}
		if (Array.isArray(node.children)) {
			return { ...node, children: updateCustomNodeProps(node.children, targetId, patch) };
		}
		return node;
	});
}

export function updateCustomNodeStyle(
	nodes: CustomNode[],
	targetId: string,
	patch: Partial<CustomNodeStyle>
): CustomNode[] {
	return nodes.map((node) => {
		if (node.id === targetId) {
			return { ...node, style: { ...(node.style ?? {}), ...patch } };
		}
		if (Array.isArray(node.children)) {
			return { ...node, children: updateCustomNodeStyle(node.children, targetId, patch) };
		}
		return node;
	});
}

export function appendCustomNode(
	nodes: CustomNode[],
	parentId: string | null,
	newNode: CustomNode
): CustomNode[] {
	if (!parentId) return [...nodes, newNode];
	return nodes.map((node) => {
		if (node.id === parentId) {
			return { ...node, children: [...(node.children ?? []), newNode] };
		}
		if (Array.isArray(node.children)) {
			return { ...node, children: appendCustomNode(node.children, parentId, newNode) };
		}
		return node;
	});
}

export function deleteCustomNodeById(nodes: CustomNode[], targetId: string): CustomNode[] {
	const out: CustomNode[] = [];
	for (const node of nodes) {
		if (node.id === targetId) continue;
		out.push(
			Array.isArray(node.children)
				? { ...node, children: deleteCustomNodeById(node.children, targetId) }
				: node
		);
	}
	return out;
}

function cloneNodeWithNewIds(node: CustomNode): CustomNode {
	return {
		...structuredClone(node),
		id: makeCustomNodeId(node.type),
		children: Array.isArray(node.children) ? node.children.map(cloneNodeWithNewIds) : undefined
	};
}

export function duplicateCustomNodeById(nodes: CustomNode[], targetId: string): { nodes: CustomNode[]; createdId: string | null } {
	let createdId: string | null = null;
	const out: CustomNode[] = [];
	for (const node of nodes) {
		out.push(node);
		if (node.id === targetId) {
			const clone = cloneNodeWithNewIds(node);
			createdId = clone.id;
			out.push(clone);
			continue;
		}
		if (Array.isArray(node.children)) {
			const res = duplicateCustomNodeById(node.children, targetId);
			if (res.createdId) {
				createdId = res.createdId;
				out[out.length - 1] = { ...node, children: res.nodes };
			}
		}
	}
	return { nodes: out, createdId };
}

export function moveCustomNodeById(nodes: CustomNode[], targetId: string, dir: -1 | 1): CustomNode[] {
	const idx = nodes.findIndex((n) => n.id === targetId);
	if (idx !== -1) {
		const target = idx + dir;
		if (target < 0 || target >= nodes.length) return nodes;
		const copy = nodes.slice();
		const [item] = copy.splice(idx, 1);
		copy.splice(target, 0, item);
		return copy;
	}
	return nodes.map((node) =>
		Array.isArray(node.children)
			? { ...node, children: moveCustomNodeById(node.children, targetId, dir) }
			: node
	);
}
