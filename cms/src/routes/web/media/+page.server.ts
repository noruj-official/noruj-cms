import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import type { PageServerLoad } from './$types';

type FileRow = {
	key: string;
	filename: string;
	content_type: string;
	size: number;
	created_at: number;
};

// Auth is enforced by hooks.server.ts (anonymous requests never get here).
export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) error(401, 'unauthorized');
	const { results } = await env.DB.prepare(
		`SELECT key, filename, content_type, size, created_at
		   FROM files
		  WHERE user_id = ?
		  ORDER BY created_at DESC
		  LIMIT 100`
	)
		.bind(locals.user.id)
		.all<FileRow>();

	return {
		files: results.map((f) => ({
			...f,
			url: `/api/files/${f.key}`,
			isImage: f.content_type.startsWith('image/')
		}))
	};
};
