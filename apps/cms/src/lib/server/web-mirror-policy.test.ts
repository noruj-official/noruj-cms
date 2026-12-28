import { describe, expect, it, vi } from 'vitest';
import { createAutosave } from '../autosave.js';

const mockDb = {
	prepare: vi.fn()
};

vi.mock('cloudflare:workers', () => ({
	env: { DB: mockDb, ALLOWED_EMAILS: 'owner@example.test' }
}));

const { isSafeSvgBytes } = await import('./site-content.js');
const { createRow, deleteRow, duplicateRow, updateRow, bulkRows } = await import('./rows.js');

const WEB_PROJECT_ID = '11111111-1111-4111-8111-111111111111';
const ROW_ID = '22222222-2222-4222-8222-222222222222';

function mockWebProjectRead() {
	mockDb.prepare.mockImplementation((sql: string) => ({
		bind() {
			return {
				async first() {
					if (sql.includes('FROM db_rows r JOIN pages p')) {
						return {
							id: ROW_ID,
							page_id: WEB_PROJECT_ID,
							system_key: 'web',
							schema: JSON.stringify({ properties: [{ id: 'title', name: 'Title', type: 'title' }] }),
							page_trashed: null,
							page_locked: 1
						};
					}
					if (sql.includes('FROM pages p LEFT JOIN page_settings s')) {
						return {
							id: WEB_PROJECT_ID,
							kind: 'project',
							trashed_at: null,
							system_key: 'web',
							schema: JSON.stringify({ properties: [{ id: 'title', name: 'Title', type: 'title' }] }),
							locked: 1
						};
					}
					return null;
				}
			};
		}
	}));
}

describe('Website mirror read-only enforcement in rows.ts', () => {
	it('rejects createRow, updateRow, deleteRow, duplicateRow, and bulkRows with 403', async () => {
		mockWebProjectRead();
		await expect(createRow('owner', WEB_PROJECT_ID, { props: { title: 'Test' } })).rejects.toMatchObject({ status: 403 });
		await expect(updateRow('owner', ROW_ID, { props: { title: 'Edit' } })).rejects.toMatchObject({ status: 403 });
		await expect(deleteRow('owner', ROW_ID)).rejects.toMatchObject({ status: 403 });
		await expect(duplicateRow('owner', ROW_ID)).rejects.toMatchObject({ status: 403 });
		await expect(bulkRows('owner', WEB_PROJECT_ID, { delete: [ROW_ID] })).rejects.toMatchObject({ status: 403 });
	});
});

describe('isSafeSvgBytes hardening', () => {
	const enc = (s: string) => new TextEncoder().encode(s);

	it('accepts clean inline SVG markup', () => {
		expect(isSafeSvgBytes(enc('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>'))).toBe(true);
	});

	it('rejects unsafe SVG elements, entity escapes, and external hrefs', () => {
		expect(isSafeSvgBytes(enc('<svg><use href="https://evil.test/x.svg#a"/></svg>'))).toBe(false);
		expect(isSafeSvgBytes(enc('<svg><animate attributeName="x"/></svg>'))).toBe(false);
		expect(isSafeSvgBytes(enc('<svg><text>&#x3c;script&#x3e;</text></svg>'))).toBe(false);
		expect(isSafeSvgBytes(enc('<svg><image href="https://evil.test/img.png"/></svg>'))).toBe(false);
	});
});

describe('createAutosave.cancel()', () => {
	it('prevents a pending debounced save from firing after cancel', async () => {
		vi.useFakeTimers();
		try {
			const save = vi.fn(async () => {});
			const states: string[] = [];
			const autosave = createAutosave(save, (s) => states.push(s), 500);
			autosave.schedule('draft');
			expect(autosave.hasPending).toBe(true);
			autosave.cancel();
			expect(autosave.hasPending).toBe(false);
			await vi.advanceTimersByTimeAsync(1000);
			expect(save).not.toHaveBeenCalled();
		} finally {
			vi.useRealTimers();
		}
	});
});
