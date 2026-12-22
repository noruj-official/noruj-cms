import { error } from '@sveltejs/kit';
import { getPageSettings } from '#lib/server/page-settings.js';
import { getRow, listRows } from '#lib/server/rows.js';
import { getPage } from '#lib/server/workspace.js';
import type { PageServerLoad } from './$types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const load: PageServerLoad = async ({ locals, params }) => {
	if (!locals.user || !UUID.test(params.id) || !UUID.test(params.rowId)) error(404, 'Row not found');
	const page = await getPage(locals.user.id, params.id);
	if (page.kind !== 'database') error(404, 'Database not found');
	const row = await getRow(locals.user.id, params.rowId);
	if (row.page_id !== page.id) error(404, 'Row not found');
	const [rows, settings] = await Promise.all([
		page.trashed_at === null ? listRows(locals.user.id, page.id) : [],
		getPageSettings(locals.user.id, page.id)
	]);
	return { page, rows, row, settings };
};
