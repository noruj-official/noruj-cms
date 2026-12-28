// Pure-TypeScript helpers for typed "blocks" / "blocked_by" issue relations.
// Directed blocking graph edges always run from blocker -> blocked.

export type IssueRelationKind = 'blocks' | 'blocked_by';

export type IssueRelation = {
	sourceId: string;
	targetId: string;
	kind: IssueRelationKind;
};

export type BlockedStatus = {
	blockedBy: string[];
	blocking: string[];
	isBlocked: boolean;
};

/** Normalize a relation into a directed blocking edge: `blocker -> blocked`. */
function toEdge(sourceId: string, targetId: string, kind: IssueRelationKind): [blocker: string, blocked: string] {
	return kind === 'blocks' ? [sourceId, targetId] : [targetId, sourceId];
}

/** Return the inverse relation kind ('blocks' <-> 'blocked_by'). */
export function inverseRelationKind(kind: IssueRelationKind): IssueRelationKind {
	return kind === 'blocks' ? 'blocked_by' : 'blocks';
}

/**
 * Check whether adding `(sourceId, targetId, kind)` would introduce a self-loop
 * or transitive cycle in the directed blocking graph.
 */
export function wouldCreateCycle(
	relations: readonly IssueRelation[],
	sourceId: string,
	targetId: string,
	kind: IssueRelationKind
): boolean {
	const [from, to] = toEdge(sourceId, targetId, kind);
	if (from === to) return true;

	// Build adjacency list: blocker -> Set<blocked>
	const adj = new Map<string, Set<string>>();
	for (const rel of relations) {
		const [blocker, blocked] = toEdge(rel.sourceId, rel.targetId, rel.kind);
		if (blocker === blocked) continue;
		let targets = adj.get(blocker);
		if (!targets) {
			targets = new Set<string>();
			adj.set(blocker, targets);
		}
		targets.add(blocked);
	}

	// Adding `from -> to` creates a cycle iff `from` is already reachable from `to`.
	const visited = new Set<string>();
	const stack: string[] = [to];
	while (stack.length > 0) {
		const current = stack.pop()!;
		if (current === from) return true;
		if (visited.has(current)) continue;
		visited.add(current);
		const next = adj.get(current);
		if (!next) continue;
		for (const n of next) {
			if (!visited.has(n)) stack.push(n);
		}
	}

	return false;
}

/**
 * Return the deduplicated list of issues blocking `issueId`, the list of issues
 * `issueId` is blocking, and whether `issueId` is currently blocked.
 */
export function getBlockedStatus(relations: readonly IssueRelation[], issueId: string): BlockedStatus {
	const blockedBySet = new Set<string>();
	const blockingSet = new Set<string>();

	for (const rel of relations) {
		const [blocker, blocked] = toEdge(rel.sourceId, rel.targetId, rel.kind);
		if (blocker === blocked) continue;
		if (blocked === issueId) blockedBySet.add(blocker);
		if (blocker === issueId) blockingSet.add(blocked);
	}

	const blockedBy = [...blockedBySet];
	const blocking = [...blockingSet];
	return {
		blockedBy,
		blocking,
		isBlocked: blockedBy.length > 0
	};
}

/** Filter `issueIds` to those that are blocked by at least one issue in `relations`, preserving order. */
export function filterBlockedIssues(issueIds: readonly string[], relations: readonly IssueRelation[]): string[] {
	if (issueIds.length === 0 || relations.length === 0) return [];

	const blockedSet = new Set<string>();
	for (const rel of relations) {
		const [blocker, blocked] = toEdge(rel.sourceId, rel.targetId, rel.kind);
		if (blocker === blocked) continue;
		blockedSet.add(blocked);
	}

	return issueIds.filter((id) => blockedSet.has(id));
}
