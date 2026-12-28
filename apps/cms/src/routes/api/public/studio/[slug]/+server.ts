import { error, json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { getPublishedLabEntryBySlug, listLabCategories } from '#lib/server/lab.js';
import { renderMarkdown } from '#lib/server/markdown.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, setHeaders }) => {
	const [entry, categories] = await Promise.all([
		getPublishedLabEntryBySlug(env.DB, params.slug),
		listLabCategories(env.DB, { publishedOnly: true })
	]);
	if (!entry) throw error(404, 'Post not found');

	const categoryLabel = categories.find((c) => c.id === entry.category)?.label;
	setHeaders({
		'cache-control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600',
		'access-control-allow-origin': '*'
	});
	return json({ entry, categoryLabel, html: renderMarkdown(entry.bodyMd) });
};
