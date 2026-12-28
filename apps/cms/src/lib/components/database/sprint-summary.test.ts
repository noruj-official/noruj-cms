import { describe, expect, it } from 'vitest';
import type { Property, RowSummary } from '#lib/db/types.js';
import { getDoneOptionIds, summarizeRowsCompletion, summarizeSprintClosure } from './sprint-summary.js';

function makeRow(id: string, sprintId: string | null, status?: string): RowSummary {
	return {
		id,
		page_id: 'page-1',
		props: status !== undefined ? { status } : {},
		position: 1,
		created_at: 1,
		updated_at: 1,
		icon: null,
		cover: null,
		has_content: false,
		sprint_id: sprintId
	};
}

const statusProp: Property = {
	id: 'status',
	name: 'Status',
	type: 'select',
	options: [
		{ id: 'todo', name: 'To Do', color: 'gray' },
		{ id: 'in-progress', name: 'Done-ish', color: 'blue' },
		{ id: 'shipped', name: 'Completed', color: 'green', isComplete: true },
		{ id: 'fake-done', name: 'Done', color: 'green' },
		{ id: 'done', name: 'Archive', color: 'gray' }
	]
};

describe('sprint-summary', () => {
	it('treats ONLY isComplete === true or id === "done" as complete (never name matching)', () => {
		const doneIds = getDoneOptionIds(statusProp);
		expect([...doneIds].sort()).toEqual(['done', 'shipped']);
		expect(doneIds.has('fake-done')).toBe(false);
		expect(doneIds.has('in-progress')).toBe(false);
		expect(doneIds.has('todo')).toBe(false);
	});

	it('summarizes completed vs remaining rows for a specific sprint', () => {
		const rows = [
			makeRow('r1', 'sp-1', 'done'),
			makeRow('r2', 'sp-1', 'shipped'),
			makeRow('r3', 'sp-1', 'fake-done'),
			makeRow('r4', 'sp-1', 'todo'),
			makeRow('r5', 'sp-1'),
			makeRow('r6', 'sp-2', 'done')
		];

		const summary = summarizeSprintClosure(rows, [statusProp], 'sp-1');
		expect(summary.total).toBe(5);
		expect(summary.doneCount).toBe(2);
		expect(summary.remainingCount).toBe(3);
		expect(summary.remainingRows.map((r) => r.id)).toEqual(['r3', 'r4', 'r5']);
		expect(summary.progressPct).toBe(40);
	});

	it('handles empty sprint cleanly', () => {
		const summary = summarizeSprintClosure([makeRow('r1', 'sp-2', 'done')], [statusProp], 'sp-1');
		expect(summary.total).toBe(0);
		expect(summary.doneCount).toBe(0);
		expect(summary.remainingCount).toBe(0);
		expect(summary.remainingRows).toEqual([]);
		expect(summary.progressPct).toBe(0);
	});

	it('treats all rows as remaining when no status property exists', () => {
		const summary = summarizeRowsCompletion([makeRow('r1', 'sp-1', 'done')], []);
		expect(summary.statusProp).toBeUndefined();
		expect(summary.doneOptionIds.size).toBe(0);
		expect(summary.doneCount).toBe(0);
		expect(summary.remainingCount).toBe(1);
		expect(summary.progressPct).toBe(0);
	});
});
