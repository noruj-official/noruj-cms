import { publicSiteOwnerEmail } from './public-owner.js';
import { env } from 'cloudflare:workers';
import {
	DEFAULT_TAXONOMY_LABELS,
	type TaxonomyLabels
} from '../lab.js';

type SiteSettingsRow = {
	category_label: string;
	category_label_plural: string;
};

type YouTubeSettingsRow = {
	youtube_channel_handle: string;
	youtube_api_key: string;
	youtube_enabled?: number | null;
	youtube_route_slug?: string | null;
};

export interface YouTubeSettingsView {
	enabled: boolean;
	channelHandle: string;
	routeSlug: string;
	hasApiKey: boolean;
	hasDeploymentKey?: boolean;
}

export interface PublicYouTubeConfig {
	enabled: boolean;
	channelHandle: string;
	routeSlug: string;
}

export interface SaveYouTubeSettingsInput {
	enabled?: boolean;
	channelHandle: string;
	routeSlug?: string;
	apiKey?: string;
	clearApiKey?: boolean;
}

const RESERVED_VIDEO_SLUGS = new Set(['api', 'admin', 'login', 'search', 'about', 'rss', 'sitemap', 'robots', 'security']);

export function normalizeYouTubeRouteSlug(raw: string | null | undefined): string {
	const cleaned = (raw ?? '')
		.trim()
		.toLowerCase()
		.replace(/^\/+|\/+$/g, '')
		.replace(/[^a-z0-9-]+/g, '-')
		.replace(/-+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 50);
	if (!cleaned || RESERVED_VIDEO_SLUGS.has(cleaned)) return 'videos';
	return cleaned;
}

export function normalizeYouTubeHandle(raw: string): string {
	const input = raw.trim();
	const handle = input.match(/^(?:https?:\/\/)?(?:(?:www|m)\.)?youtube\.com\/@([^/?#]+)(?:[/?#].*)?$/i)?.[1]
		?? input.replace(/^@/, '');
	return /^[\p{L}\p{M}\p{N}_.·-]+$/u.test(handle) ? '@' + handle : '';
}

function rowToLabels(row: SiteSettingsRow | null): TaxonomyLabels {
	if (!row) return { ...DEFAULT_TAXONOMY_LABELS };
	const singular = row.category_label?.trim() || DEFAULT_TAXONOMY_LABELS.singular;
	const plural = row.category_label_plural?.trim() || DEFAULT_TAXONOMY_LABELS.plural;
	return { singular, plural };
}

export async function getTaxonomyLabels(userId: string): Promise<TaxonomyLabels> {
	try {
		const row = await env.DB.prepare(
			'SELECT category_label, category_label_plural FROM site_settings WHERE user_id = ?1'
		)
			.bind(userId)
			.first<SiteSettingsRow>();
		return rowToLabels(row);
	} catch {
		return { ...DEFAULT_TAXONOMY_LABELS };
	}
}

export async function saveTaxonomyLabels(
	userId: string,
	input: TaxonomyLabels
): Promise<TaxonomyLabels> {
	const now = Date.now();
	await env.DB.prepare(
		`INSERT INTO site_settings (user_id, category_label, category_label_plural, updated_at)
		 VALUES (?1, ?2, ?3, ?4)
		 ON CONFLICT(user_id) DO UPDATE SET
		   category_label = excluded.category_label,
		   category_label_plural = excluded.category_label_plural,
		   updated_at = excluded.updated_at`
	)
		.bind(userId, input.singular, input.plural, now)
		.run();
	return { singular: input.singular, plural: input.plural };
}

export async function getPublicTaxonomyLabels(db: D1Database): Promise<TaxonomyLabels> {
	try {
		const row = await db
			.prepare(
				'SELECT category_label, category_label_plural FROM site_settings WHERE user_id = (SELECT id FROM "user" WHERE email = ?1 COLLATE NOCASE)'
			)
			.bind(publicSiteOwnerEmail())
			.first<SiteSettingsRow>();
		return rowToLabels(row);
	} catch {
		return { ...DEFAULT_TAXONOMY_LABELS };
	}
}

export function deploymentYouTubeKey() {
	return (env as { YOUTUBE_API_KEY?: string }).YOUTUBE_API_KEY?.trim() || '';
}

export async function getYouTubeSettings(userId: string): Promise<YouTubeSettingsView> {
	try {
		const row = await env.DB.prepare(
			'SELECT youtube_channel_handle, youtube_api_key, youtube_enabled, youtube_route_slug FROM site_settings WHERE user_id = ?1'
		)
			.bind(userId)
			.first<YouTubeSettingsRow>();
		return {
			enabled: row?.youtube_enabled === undefined || row?.youtube_enabled === null ? true : Boolean(row.youtube_enabled),
			channelHandle: row?.youtube_channel_handle?.trim() || '',
			routeSlug: normalizeYouTubeRouteSlug(row?.youtube_route_slug),
			hasApiKey: Boolean(row?.youtube_api_key?.trim()),
			hasDeploymentKey: Boolean(deploymentYouTubeKey())
		};
	} catch {
		return { enabled: true, channelHandle: '', routeSlug: 'videos', hasApiKey: false };
	}
}

export async function saveYouTubeSettings(
	userId: string,
	input: SaveYouTubeSettingsInput
): Promise<YouTubeSettingsView> {
	const now = Date.now();
	const channelHandle = normalizeYouTubeHandle(input.channelHandle);
	if (input.channelHandle.trim() && !channelHandle) throw new Error('Invalid YouTube channel handle.');

	const existing = await env.DB.prepare(
		'SELECT youtube_api_key, youtube_enabled, youtube_route_slug FROM site_settings WHERE user_id = ?1'
	)
		.bind(userId)
		.first<{ youtube_api_key?: string; youtube_enabled?: number | null; youtube_route_slug?: string | null }>();

	const routeSlug = normalizeYouTubeRouteSlug(input.routeSlug ?? existing?.youtube_route_slug);
	const enabled =
		typeof input.enabled === 'boolean'
			? input.enabled
			: existing?.youtube_enabled === undefined || existing?.youtube_enabled === null
				? true
				: Boolean(existing.youtube_enabled);

	let nextApiKey = existing?.youtube_api_key?.trim() || '';
	if (input.clearApiKey) {
		nextApiKey = '';
	} else if (typeof input.apiKey === 'string' && input.apiKey.trim() !== '') {
		nextApiKey = input.apiKey.trim();
	}

	// The route is global. Only the configured publisher may change it, and a
	// duplicate route must roll back the settings change as well.
	await env.DB.batch([
		env.DB.prepare(
			`INSERT INTO site_settings (user_id, youtube_channel_handle, youtube_api_key, youtube_enabled, youtube_route_slug, updated_at)
			 VALUES (?1, ?2, ?3, ?4, ?5, ?6)
			 ON CONFLICT(user_id) DO UPDATE SET
			   youtube_channel_handle = excluded.youtube_channel_handle,
			   youtube_api_key = excluded.youtube_api_key,
			   youtube_enabled = excluded.youtube_enabled,
			   youtube_route_slug = excluded.youtube_route_slug,
			   updated_at = excluded.updated_at`
		).bind(userId, channelHandle, nextApiKey, enabled ? 1 : 0, routeSlug, now),
		env.DB.prepare(
			`UPDATE site_routes SET slug = ?1, visible_in_nav = ?2, updated_at = ?3
			 WHERE id = 'videos' AND EXISTS (
				SELECT 1 FROM site_settings s JOIN "user" u ON u.id = s.user_id
				WHERE s.user_id = ?4 AND u.email = ?5 COLLATE NOCASE
			 )`
		).bind(routeSlug, enabled ? 1 : 0, now, userId, publicSiteOwnerEmail())
	]);

	return {
		enabled,
		channelHandle,
		routeSlug,
		hasApiKey: Boolean(nextApiKey),
		hasDeploymentKey: Boolean(deploymentYouTubeKey())
	};
}

// Use the same public owner as site content. No request parameter can select a tenant or channel.
export async function readSiteYouTubeSettings(db: D1Database) {
	const row = await db
		.prepare(
			`SELECT youtube_channel_handle, youtube_enabled, youtube_route_slug, youtube_api_key
			 FROM site_settings
			 WHERE user_id = (SELECT id FROM "user" WHERE email = ?1 COLLATE NOCASE)`
		)
		.bind(publicSiteOwnerEmail())
		.first<YouTubeSettingsRow>();
	const config: PublicYouTubeConfig = {
		enabled: row?.youtube_enabled == null || Boolean(row.youtube_enabled),
		channelHandle: normalizeYouTubeHandle(row?.youtube_channel_handle || ''),
		routeSlug: normalizeYouTubeRouteSlug(row?.youtube_route_slug)
	};
	return { config, apiKey: row?.youtube_api_key?.trim() || '' };
}

export async function getPublicYouTubeConfig(db: D1Database): Promise<PublicYouTubeConfig> {
	return (await readSiteYouTubeSettings(db)).config;
}
