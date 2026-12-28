import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';

export type ShareInfo = { token: string; url: string; created_at: number };

const TOKEN_RE = /^[A-Za-z0-9_-]{32,64}$/;

function generateToken(): string {
	const bytes = new Uint8Array(24);
	crypto.getRandomValues(bytes);
	return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export async function getShareForPage(userId: string, pageId: string): Promise<ShareInfo | null> {
	const row = await env.DB.prepare('SELECT token, created_at FROM shared_pages WHERE page_id = ?1 AND user_id = ?2')
		.bind(pageId, userId)
		.first<{ token: string; created_at: number }>();
	if (!row) return null;
	return { token: row.token, url: `/s/${row.token}`, created_at: row.created_at };
}

export async function enableShareForPage(userId: string, pageId: string): Promise<ShareInfo> {
	const page = await env.DB.prepare(
		`SELECT p.id, p.kind, p.trashed_at,
		        COALESCE(CASE WHEN json_valid(s.settings) THEN json_extract(s.settings, '$.locked') = 1 END, 0) AS locked
		   FROM pages p
		   LEFT JOIN page_settings s ON s.page_id = p.id AND s.user_id = p.user_id
		  WHERE p.id = ?1 AND p.user_id = ?2`
	)
		.bind(pageId, userId)
		.first<{ id: string; kind: string; trashed_at: number | null; locked: number }>();
	if (!page || page.trashed_at !== null) error(404, 'page not found');
	if (page.kind !== 'doc') error(400, 'only document pages can be shared');
	if (page.locked === 1) error(423, 'This page is locked. Unlock it to change sharing.');

	const existing = await getShareForPage(userId, pageId);
	if (existing) return existing;

	const token = generateToken();
	const now = Date.now();
	await env.DB.prepare('INSERT INTO shared_pages (token, page_id, user_id, created_at) VALUES (?1, ?2, ?3, ?4)')
		.bind(token, pageId, userId, now)
		.run();
	return { token, url: `/s/${token}`, created_at: now };
}

export async function revokeShareForPage(userId: string, pageId: string): Promise<void> {
	await env.DB.prepare('DELETE FROM shared_pages WHERE page_id = ?1 AND user_id = ?2').bind(pageId, userId).run();
}

export async function getSharedPageByToken(token: string): Promise<{
	title: string;
	icon: string | null;
	content: unknown;
	updated_at: number;
} | null> {
	if (!TOKEN_RE.test(token)) return null;
	const row = await env.DB.prepare(
		`SELECT p.title, p.icon, p.content, p.updated_at
		   FROM shared_pages s
		   JOIN pages p ON p.id = s.page_id AND p.user_id = s.user_id
		  WHERE s.token = ?1 AND p.kind = 'doc' AND p.trashed_at IS NULL`
	)
		.bind(token)
		.first<{ title: string; icon: string | null; content: string | null; updated_at: number }>();
	if (!row) return null;
	return {
		title: row.title,
		icon: row.icon,
		content: row.content ? JSON.parse(row.content) : null,
		updated_at: row.updated_at
	};
}
