import { describe, expect, it } from 'vitest';
import {
	filterBlockedIssues,
	getBlockedStatus,
	inverseRelationKind,
	wouldCreateCycle,
	type IssueRelation
} from './relations.js';

describe('inverseRelationKind', () => {
	it('inverts blocks to blocked_by and vice versa', () => {
		expect(inverseRelationKind('blocks')).toBe('blocked_by');
		expect(inverseRelationKind('blocked_by')).toBe('blocks');
	});
});

describe('wouldCreateCycle', () => {
	it('detects direct self-loops for both relation kinds', () => {
		expect(wouldCreateCycle([], 'a', 'a', 'blocks')).toBe(true);
		expect(wouldCreateCycle([], 'a', 'a', 'blocked_by')).toBe(true);
	});

	it('allows valid non-cyclic edges in an empty or acyclic graph', () => {
		const relations: IssueRelation[] = [{ sourceId: 'a', targetId: 'b', kind: 'blocks' }];
		expect(wouldCreateCycle(relations, 'b', 'c', 'blocks')).toBe(false);
		expect(wouldCreateCycle(relations, 'c', 'a', 'blocks')).toBe(false);
		// Adding duplicate edge in same direction is not a cycle
		expect(wouldCreateCycle(relations, 'a', 'b', 'blocks')).toBe(false);
		expect(wouldCreateCycle(relations, 'b', 'a', 'blocked_by')).toBe(false);
	});

	it('detects direct 2-node cycles regardless of relation kind', () => {
		const relations: IssueRelation[] = [{ sourceId: 'a', targetId: 'b', kind: 'blocks' }];
		expect(wouldCreateCycle(relations, 'b', 'a', 'blocks')).toBe(true);
		expect(wouldCreateCycle(relations, 'a', 'b', 'blocked_by')).toBe(true);
	});

	it('detects transitive cycles across mixed blocks and blocked_by edges', () => {
		// a -> b -> c -> d
		const relations: IssueRelation[] = [
			{ sourceId: 'a', targetId: 'b', kind: 'blocks' },
			{ sourceId: 'c', targetId: 'b', kind: 'blocked_by' }, // b -> c
			{ sourceId: 'c', targetId: 'd', kind: 'blocks' }
		];
		// d -> a closes the cycle a -> b -> c -> d -> a
		expect(wouldCreateCycle(relations, 'd', 'a', 'blocks')).toBe(true);
		expect(wouldCreateCycle(relations, 'a', 'd', 'blocked_by')).toBe(true);
		// d -> b closes the cycle b -> c -> d -> b
		expect(wouldCreateCycle(relations, 'd', 'b', 'blocks')).toBe(true);
		// a -> d is just a shortcut in the DAG (no cycle)
		expect(wouldCreateCycle(relations, 'a', 'd', 'blocks')).toBe(false);
		expect(wouldCreateCycle(relations, 'd', 'a', 'blocked_by')).toBe(false);
	});

	it('handles diamond DAGs without false positives', () => {
		// a -> b, a -> c, b -> d, c -> d
		const relations: IssueRelation[] = [
			{ sourceId: 'a', targetId: 'b', kind: 'blocks' },
			{ sourceId: 'a', targetId: 'c', kind: 'blocks' },
			{ sourceId: 'b', targetId: 'd', kind: 'blocks' },
			{ sourceId: 'c', targetId: 'd', kind: 'blocks' }
		];
		expect(wouldCreateCycle(relations, 'd', 'e', 'blocks')).toBe(false);
		expect(wouldCreateCycle(relations, 'a', 'd', 'blocks')).toBe(false);
		expect(wouldCreateCycle(relations, 'd', 'a', 'blocks')).toBe(true);
	});

	it('terminates safely if existing relations already contain a cycle', () => {
		const cyclic: IssueRelation[] = [
			{ sourceId: 'a', targetId: 'b', kind: 'blocks' },
			{ sourceId: 'b', targetId: 'a', kind: 'blocks' }
		];
		expect(wouldCreateCycle(cyclic, 'a', 'c', 'blocks')).toBe(false);
		expect(wouldCreateCycle(cyclic, 'c', 'a', 'blocks')).toBe(false);
		expect(wouldCreateCycle(cyclic, 'b', 'a', 'blocks')).toBe(true);
	});
});

describe('getBlockedStatus', () => {
	it('returns empty unblocked status when no relations involve the issue', () => {
		const relations: IssueRelation[] = [{ sourceId: 'a', targetId: 'b', kind: 'blocks' }];
		expect(getBlockedStatus(relations, 'c')).toEqual({
			blockedBy: [],
			blocking: [],
			isBlocked: false
		});
	});

	it('resolves both blocks and blocked_by directions and deduplicates', () => {
		const relations: IssueRelation[] = [
			{ sourceId: 'a', targetId: 'b', kind: 'blocks' },
			{ sourceId: 'b', targetId: 'a', kind: 'blocked_by' }, // inverse duplicate of a -> b
			{ sourceId: 'x', targetId: 'b', kind: 'blocks' },
			{ sourceId: 'b', targetId: 'c', kind: 'blocks' },
			{ sourceId: 'd', targetId: 'b', kind: 'blocked_by' } // b -> d
		];

		expect(getBlockedStatus(relations, 'b')).toEqual({
			blockedBy: ['a', 'x'],
			blocking: ['c', 'd'],
			isBlocked: true
		});

		expect(getBlockedStatus(relations, 'a')).toEqual({
			blockedBy: [],
			blocking: ['b'],
			isBlocked: false
		});
	});

	it('ignores self-loop entries', () => {
		const relations: IssueRelation[] = [{ sourceId: 'a', targetId: 'a', kind: 'blocks' }];
		expect(getBlockedStatus(relations, 'a')).toEqual({
			blockedBy: [],
			blocking: [],
			isBlocked: false
		});
	});
});

describe('filterBlockedIssues', () => {
	it('returns only blocked issues in their original order', () => {
		const relations: IssueRelation[] = [
			{ sourceId: 'a', targetId: 'b', kind: 'blocks' },
			{ sourceId: 'd', targetId: 'c', kind: 'blocked_by' } // c -> d
		];
		expect(filterBlockedIssues(['d', 'a', 'b', 'c'], relations)).toEqual(['d', 'b']);
	});

	it('returns empty array when no issues or no relations', () => {
		expect(filterBlockedIssues([], [{ sourceId: 'a', targetId: 'b', kind: 'blocks' }])).toEqual([]);
		expect(filterBlockedIssues(['a', 'b'], [])).toEqual([]);
	});

	it('ignores self-loops', () => {
		expect(filterBlockedIssues(['a', 'b'], [{ sourceId: 'a', targetId: 'a', kind: 'blocks' }])).toEqual([]);
	});
});
