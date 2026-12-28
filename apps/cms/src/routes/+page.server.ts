import { env } from 'cloudflare:workers';
import type { PageServerLoad } from './$types';

export type LabStats = {
	published: number;
	drafts: number;
	routes: number;
	categories: number;
	inbox: number;
	media: number;
};

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) return { labStats: null as LabStats | null };

	try {
		const [entriesRow, routesRow, categoriesRow, inboxRow, mediaRow] = await Promise.all([
			env.DB.prepare(
				`SELECT COALESCE(SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END), 0) AS published,
				        COALESCE(SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END), 0) AS drafts
				   FROM studio_entries`
			).first<{ published: number; drafts: number }>(),
			env.DB.prepare(`SELECT COUNT(*) AS n FROM site_routes`).first<{ n: number }>(),
			env.DB.prepare(`SELECT COUNT(*) AS n FROM categories`).first<{ n: number }>(),
			env.DB.prepare(`SELECT COUNT(*) AS n FROM contact_messages`).first<{ n: number }>(),
			env.DB.prepare(`SELECT COUNT(*) AS n FROM files WHERE user_id = ?`)
				.bind(locals.user.id)
				.first<{ n: number }>()
		]);

		const labStats: LabStats = {
			published: entriesRow?.published ?? 0,
			drafts: entriesRow?.drafts ?? 0,
			routes: routesRow?.n ?? 0,
			categories: categoriesRow?.n ?? 0,
			inbox: inboxRow?.n ?? 0,
			media: mediaRow?.n ?? 0
		};
		return { labStats };
	} catch {
		return { labStats: null as LabStats | null };
	}
};
