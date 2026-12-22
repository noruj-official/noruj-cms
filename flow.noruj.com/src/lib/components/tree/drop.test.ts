import { describe, expect, it } from 'vitest';
import type { PageSummary } from '#lib/schemas.js';
import { isInSubtree, resolveDrop, subtreeIds, visibleIds, zoneFor, type TreeLookup } from './drop.js';

const mk = (id: string, parent_id: string | null, position: number, kind: 'doc' | 'database' = 'doc'): PageSummary => ({
	id, parent_id, kind, title: id, icon: null, position, favorite: false, updated_at: 0
});
// a ─ a1 ─ a11
//   └ a2
// b
// db (database)
const pages = [mk('a', null, 1), mk('a1', 'a', 1), mk('a11', 'a1', 1), mk('a2', 'a', 2), mk('b', null, 2), mk('db', null, 3, 'database')];
const tree: TreeLookup = {
	byId: (id) => pages.find((p) => p.id === id),
	childrenOf: (parent) => pages.filter((p) => p.parent_id === parent).sort((x, y) => x.position - y.position)
};

describe('zoneFor', () => {
	it('splits a row that can hold children into quarters/half/quarters', () => {
		expect(zoneFor(2, 28, true)).toBe('before');
		expect(zoneFor(14, 28, true)).toBe('inside');
		expect(zoneFor(26, 28, true)).toBe('after');
	});
	it('splits a row that cannot hold children in halves', () => {
		expect(zoneFor(13, 28, false)).toBe('before');
		expect(zoneFor(15, 28, false)).toBe('after');
	});
	it('survives a zero-height row', () => {
		expect(zoneFor(0, 0, true)).toBe('inside');
	});
});

describe('resolveDrop', () => {
	it('before / after a row = sibling at that place', () => {
		expect(resolveDrop(tree, 'b', 'a2', 'before', false)).toEqual({ parent_id: 'a', before_id: 'a2' });
		expect(resolveDrop(tree, 'b', 'a2', 'after', false)).toEqual({ parent_id: 'a', after_id: 'a2' });
		expect(resolveDrop(tree, 'a2', 'b', 'before', false)).toEqual({ parent_id: null, before_id: 'b' });
	});
	it('inside a document = last child; not inside a database', () => {
		expect(resolveDrop(tree, 'b', 'a', 'inside', false)).toEqual({ parent_id: 'a' });
		expect(resolveDrop(tree, 'b', 'db', 'inside', false)).toBeNull();
		expect(resolveDrop(tree, 'b', 'db', 'before', false)).toEqual({ parent_id: null, before_id: 'db' });
	});
	it('never onto itself or into its own subtree', () => {
		for (const zone of ['before', 'inside', 'after'] as const) {
			expect(resolveDrop(tree, 'a', 'a', zone, true)).toBeNull();
			expect(resolveDrop(tree, 'a', 'a1', zone, true)).toBeNull();
			expect(resolveDrop(tree, 'a', 'a11', zone, true)).toBeNull();
		}
		expect(resolveDrop(tree, 'a1', 'a', 'inside', true)).toEqual({ parent_id: 'a' }); // its own parent is fine
	});
	it('the bottom of an expanded parent means "first child"', () => {
		expect(resolveDrop(tree, 'b', 'a', 'after', true)).toEqual({ parent_id: 'a', before_id: 'a1' });
		expect(resolveDrop(tree, 'a1', 'a', 'after', true)).toEqual({ parent_id: 'a', before_id: 'a2' }); // skips itself
		expect(resolveDrop(tree, 'b', 'a', 'after', false)).toEqual({ parent_id: null, after_id: 'a' }); // collapsed: sibling
		expect(resolveDrop(tree, 'b', 'a2', 'after', true)).toEqual({ parent_id: 'a', after_id: 'a2' }); // open but no children
	});
	it('unknown ids are refused', () => {
		expect(resolveDrop(tree, 'zzz', 'a', 'before', false)).toBeNull();
		expect(resolveDrop(tree, 'a', 'zzz', 'before', false)).toBeNull();
	});
});

describe('tree helpers', () => {
	it('isInSubtree / subtreeIds', () => {
		expect(isInSubtree(tree.byId, 'a', 'a11')).toBe(true);
		expect(isInSubtree(tree.byId, 'a', 'a')).toBe(true);
		expect(isInSubtree(tree.byId, 'a', 'b')).toBe(false);
		expect([...subtreeIds(tree.childrenOf, 'a')].sort()).toEqual(['a', 'a1', 'a11', 'a2']);
	});
	it('visibleIds follows the expanded set, in display order', () => {
		expect(visibleIds(tree.childrenOf, () => false)).toEqual(['a', 'b', 'db']);
		expect(visibleIds(tree.childrenOf, (id) => id === 'a')).toEqual(['a', 'a1', 'a2', 'b', 'db']);
		expect(visibleIds(tree.childrenOf, (id) => id === 'a' || id === 'a1')).toEqual(['a', 'a1', 'a11', 'a2', 'b', 'db']);
	});
	it('isInSubtree terminates on a corrupt cycle', () => {
		const cyc = [mk('x', 'y', 1), mk('y', 'x', 1)];
		expect(isInSubtree((id) => cyc.find((p) => p.id === id), 'zzz', 'x')).toBe(false);
	});
});
