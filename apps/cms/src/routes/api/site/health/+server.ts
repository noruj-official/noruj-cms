import { error, json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { requireUser } from '#lib/server/http.js';
import { getIntegrationSecret } from '#lib/server/integrations/registry.js';
import { publicSiteOwnerEmail } from '#lib/server/public-owner.js';
import type { RequestHandler } from './$types';

const headers = { 'cache-control': 'private, no-store' };

type CredentialSource = 'settings' | 'vault' | 'env' | 'unset';

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	if (user.email.toLowerCase() !== publicSiteOwnerEmail()) {
		error(403, 'Only the site owner can view Studio diagnostics');
	}

	const [pageStats, labStats, stagedDrafts, routeStats, redirectStats, aiRow] = await Promise.all([
		env.DB.prepare(
			`SELECT COUNT(*) AS total,
			        SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published,
			        SUM(CASE WHEN status = 'draft' OR draft_json IS NOT NULL THEN 1 ELSE 0 END) AS drafts,
			        MAX(CASE WHEN status = 'published' THEN updated_at END) AS last_published_at
			   FROM site_pages
			  WHERE user_id = ?1`
		)
			.bind(user.id)
			.first<{ total: number; published: number | null; drafts: number | null; last_published_at: number | null }>(),
		env.DB.prepare(
			`SELECT COUNT(*) AS total,
			        SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published,
			        SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS drafts,
			        MAX(CASE WHEN status = 'published' THEN updated_at END) AS last_published_at
			   FROM studio_entries`
		).first<{ total: number; published: number | null; drafts: number | null; last_published_at: number | null }>(),
		env.DB.prepare(`SELECT COUNT(*) AS n FROM studio_entry_drafts WHERE user_id = ?1`)
			.bind(user.id)
			.first<{ n: number }>(),
		env.DB.prepare(
			`SELECT COUNT(*) AS total,
			        SUM(CASE WHEN visible_in_nav = 1 THEN 1 ELSE 0 END) AS nav_visible
			   FROM site_routes`
		).first<{ total: number; nav_visible: number | null }>(),
		env.DB.prepare(`SELECT COUNT(*) AS total FROM site_redirects WHERE user_id = ?1`)
			.bind(user.id)
			.first<{ total: number }>(),
		env.DB.prepare(`SELECT api_key FROM ai_settings WHERE user_id = ?1 LIMIT 1`)
			.bind(user.id)
			.first<{ api_key: string | null }>()
	]);

	const rawEnv = env as { TURNSTILE_SECRET_KEY?: string; OPENROUTER_API_KEY?: string };

	let turnstileSource: CredentialSource = 'unset';
	const vaultTurnstile = await getIntegrationSecret(user.id, 'lab-publisher', 'TURNSTILE_SECRET_KEY');
	if (vaultTurnstile) {
		turnstileSource = 'vault';
	} else if (rawEnv.TURNSTILE_SECRET_KEY?.trim() && !rawEnv.TURNSTILE_SECRET_KEY.trim().startsWith('REPLACE_')) {
		turnstileSource = 'env';
	}

	let openrouterSource: CredentialSource = 'unset';
	if (aiRow?.api_key?.trim()) {
		openrouterSource = 'settings';
	} else if (await getIntegrationSecret(user.id, 'ai-rag', 'OPENROUTER_API_KEY')) {
		openrouterSource = 'vault';
	} else if (rawEnv.OPENROUTER_API_KEY?.trim()) {
		openrouterSource = 'env';
	}

	return json(
		{
			checkedAt: Date.now(),
			configSource: 'database',
			pages: {
				total: pageStats?.total ?? 0,
				published: pageStats?.published ?? 0,
				drafts: pageStats?.drafts ?? 0,
				lastPublishedAt: pageStats?.last_published_at ?? null
			},
			lab: {
				total: labStats?.total ?? 0,
				published: labStats?.published ?? 0,
				drafts: (labStats?.drafts ?? 0) + (stagedDrafts?.n ?? 0),
				stagedDrafts: stagedDrafts?.n ?? 0,
				lastPublishedAt: labStats?.last_published_at ?? null
			},
			routes: {
				total: routeStats?.total ?? 0,
				navVisible: routeStats?.nav_visible ?? 0
			},
			redirects: {
				total: redirectStats?.total ?? 0
			},
			credentials: {
				turnstileSource,
				openrouterSource
			},
			cachePolicy: {
				publicFeed: 's-maxage=300',
				preview: 'private, no-store'
			}
		},
		{ headers }
	);
};
