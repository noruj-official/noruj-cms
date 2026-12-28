import { json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { listPublicForms } from '#lib/server/forms.js';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
	const owner = await env.DB.prepare('SELECT id FROM "user" WHERE email = ?1 COLLATE NOCASE LIMIT 1')
		.bind(publicSiteOwnerEmail())
		.first<{ id: string }>();
	if (!owner) return json({ forms: [] });

	const forms = await listPublicForms(owner.id);
	return json(
		{ forms },
		{
			headers: {
				'cache-control': 'public, max-age=30, stale-while-revalidate=120'
			}
		}
	);
};
