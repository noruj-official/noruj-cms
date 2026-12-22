import { describe, expect, it } from 'vitest';
import { MAX_SUGGESTIONS, RECENT_COUNT, suggestPages, type SuggestablePage } from './page-suggest.js';

let n = 0;
const page = (title: string, updated_at: number, extra: Partial<SuggestablePage> = {}): SuggestablePage => ({
	id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
	title,
	kind: 'doc',
	icon: null,
	parent_id: null,
	updated_at,
	...extra
});
const titles = (list: SuggestablePage[]) => list.map((p) => p.title);

describe('suggestPages', () => {
	const pages = [page('Roadmap', 10), page('Meeting notes', 50), page('Reading list', 30), page('Café menu', 20), page('Budget', 40), page('Garden plan', 60), page('Travel', 5)];

	it('without a query: the most recently edited pages, newest first', () => {
		expect(titles(suggestPages(pages, '', null))).toEqual(['Garden plan', 'Meeting notes', 'Budget', 'Reading list', 'Café menu']);
		expect(suggestPages(pages, '   ', null)).toHaveLength(RECENT_COUNT);
	});

	it('never offers the page being edited', () => {
		const current = pages[5]!; // Garden plan
		expect(titles(suggestPages(pages, '', current.id))).not.toContain('Garden plan');
		expect(titles(suggestPages(pages, 'garden', current.id))).toEqual([]);
	});

	it('matches titles by substring, ignoring case and accents-as-composed, every word', () => {
		expect(titles(suggestPages(pages, 'MEET', null))).toEqual(['Meeting notes']);
		expect(titles(suggestPages(pages, 'e', null)).length).toBeGreaterThan(3);
		expect(titles(suggestPages(pages, 'notes meeting', null))).toEqual(['Meeting notes']);
		expect(titles(suggestPages(pages, 'cafe\u0301', null))).toEqual(['Café menu']); // decomposed é finds the composed one
		expect(titles(suggestPages(pages, 'zzz', null))).toEqual([]);
	});

	it('ranks title starts first, then word starts, then the rest; ties newest first', () => {
		const list = [page('Plan B', 1), page('Replanning', 99), page('Plan A', 50), page('Weekly plan', 70)];
		expect(titles(suggestPages(list, 'plan', null))).toEqual(['Plan A', 'Plan B', 'Weekly plan', 'Replanning']);
	});

	it('finds untitled pages by the word "untitled" and caps the list', () => {
		const many = Array.from({ length: 20 }, (_, i) => page(i % 2 ? '' : `Note ${i}`, i));
		expect(suggestPages(many, 'untitled', null).every((p) => p.title === '')).toBe(true);
		expect(suggestPages(many, 'n', null).length).toBeLessThanOrEqual(MAX_SUGGESTIONS);
	});

	it('answers nothing for an absurdly long query', () => {
		expect(suggestPages(pages, 'a'.repeat(500), null)).toEqual([]);
	});
});
