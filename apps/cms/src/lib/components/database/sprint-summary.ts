import type { Property, RowSummary } from '#lib/db/types.js';

export type CompletionSummary = {
	statusProp: Property | undefined;
	doneOptionIds: Set<string>;
	total: number;
	doneCount: number;
	remainingCount: number;
	remainingRows: RowSummary[];
	progressPct: number;
};

/**
 * Find the project's status select property, if one exists.
 */
export function findStatusProperty(properties: readonly Property[]): Property | undefined {
	return properties.find(
		(p) => p.type === 'select' && (p.id === 'status' || p.name.toLowerCase() === 'status')
	);
}

/**
 * Option ids considered explicitly complete.
 * Uses ONLY `isComplete === true || id === 'done'` (never regex on names).
 */
export function getDoneOptionIds(statusProp: Property | undefined): Set<string> {
	return new Set(
		(statusProp?.options ?? [])
			.filter((o) => o.isComplete === true || o.id === 'done')
			.map((o) => o.id)
	);
}

/**
 * Summarize completed vs. remaining counts for a set of rows.
 */
export function summarizeRowsCompletion(
	rows: readonly RowSummary[],
	properties: readonly Property[]
): CompletionSummary {
	const statusProp = findStatusProperty(properties);
	const doneOptionIds = getDoneOptionIds(statusProp);
	const total = rows.length;

	const remainingRows: RowSummary[] = [];
	let doneCount = 0;

	for (const row of rows) {
		const val = statusProp ? row.props[statusProp.id] : undefined;
		if (statusProp && doneOptionIds.size > 0 && typeof val === 'string' && doneOptionIds.has(val)) {
			doneCount++;
		} else {
			remainingRows.push(row);
		}
	}

	const remainingCount = remainingRows.length;
	const progressPct = total > 0 ? Math.round((doneCount / total) * 100) : 0;

	return {
		statusProp,
		doneOptionIds,
		total,
		doneCount,
		remainingCount,
		remainingRows,
		progressPct
	};
}

/**
 * Summarize completed vs. remaining rows belonging to a specific sprint.
 */
export function summarizeSprintClosure(
	rows: readonly RowSummary[],
	properties: readonly Property[],
	sprintId: string
): CompletionSummary {
	return summarizeRowsCompletion(
		rows.filter((r) => r.sprint_id === sprintId),
		properties
	);
}
