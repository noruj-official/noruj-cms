import { error } from '@sveltejs/kit';
import { listBacklinks } from '#lib/server/backlinks.js';
import { getPageSettings } from '#lib/server/page-settings.js';
import { listRows } from '#lib/server/rows.js';
import { getPage } from '#lib/server/workspace.js';
import type { PageServerLoad } from './$types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const load: PageServerLoad = async ({ locals, params }) => {
	if (!locals.user || !UUID.test(params.id)) error(404, 'Page not found');
	const page = await getPage(locals.user.id, params.id);
	// Light rows (no bodies, `has_content` only): a database page never ships every row body to the browser.
	const [rows, settings, backlinks] = await Promise.all([
		page.kind === 'database' && page.trashed_at === null ? listRows(locals.user.id, page.id) : [],
		getPageSettings(locals.user.id, page.id),
		page.trashed_at === null ? listBacklinks(locals.user.id, page.id) : []
	]);
	return { page, rows, settings, backlinks };
};
