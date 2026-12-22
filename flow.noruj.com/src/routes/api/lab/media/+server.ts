import { json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { requireUser } from '#lib/server/http.js';
import type { RequestHandler } from './$types';

type FileRow = {
	key: string;
	filename: string;
	content_type: string;
	size: number;
	created_at: number;
};

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const { results } = await env.DB.prepare(
		`SELECT key, filename, content_type, size, created_at
		   FROM files
		  WHERE user_id = ?
		  ORDER BY created_at DESC
		  LIMIT 100`
	)
		.bind(user.id)
		.all<FileRow>();

	return json({
		files: results.map((f) => ({
			...f,
			url: `/api/files/${f.key}`,
			isImage: f.content_type.startsWith('image/')
		}))
	});
};
