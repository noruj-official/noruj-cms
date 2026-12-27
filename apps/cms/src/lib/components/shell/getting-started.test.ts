import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('#lib/workspace.svelte.js', () => ({ workspace: { refresh: vi.fn() } }));

import { docStats, headingsOf } from '#lib/page-doc.js';
import { extractDocText } from '#lib/search-text.js';
import { docContentSchema } from '#lib/schemas.js';
import { gettingStartedDoc } from './getting-started.js';

type N = { type: string; content?: N[]; attrs?: Record<string, unknown> };
const kinds = (n: N, out = new Set<string>()): Set<string> => {
	out.add(n.type);
	for (const c of n.content ?? []) kinds(c, out);
	return out;
};

describe('the Getting started document', () => {
	const doc = gettingStartedDoc();

	it('is a valid editor document the API accepts, well under the size cap', () => {
		expect(docContentSchema.safeParse(doc).success).toBe(true);
		expect(JSON.stringify(doc).length).toBeLessThan(20_000);
	});

	it('has headings, a checklist, a callout, a bullet list and a table', () => {
		const types = kinds(doc);
		for (const t of ['heading', 'taskList', 'taskItem', 'callout', 'bulletList', 'listItem', 'table', 'tableRow', 'tableHeader', 'tableCell']) expect(types, t).toContain(t);
		expect(headingsOf(doc).length).toBeGreaterThanOrEqual(3);
		expect(docStats(doc).words).toBeGreaterThan(80);
	});

	it('tables are rectangular, checklists have a checked flag, and the text is searchable', () => {
		const table = doc.content.find((n) => n.type === 'table') as N;
		const widths = table.content!.map((r) => r.content!.length);
		expect(new Set(widths).size).toBe(1);
		const items = (doc.content.find((n) => n.type === 'taskList') as N).content!;
		expect(items.length).toBeGreaterThanOrEqual(4);
		for (const i of items) expect(typeof i.attrs?.checked).toBe('boolean');
		expect(extractDocText(doc)).toContain('Happy writing');
	});
});
