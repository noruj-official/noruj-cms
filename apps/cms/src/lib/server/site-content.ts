import { publicSiteOwnerEmail } from './public-owner.js';
import { env } from 'cloudflare:workers';
import {
	cloneDefaultSiteContent,
	sanitizeSiteContent,
	type SiteContent
} from '../site-content.js';

export {
	DEFAULT_SITE_CONTENT,
	cloneDefaultSiteContent,
	sanitizeSiteContent,
	sanitizeSiteUrl,
	type BrandLogoMode,
	type BrandLogoTone,
	type BrandLogoVariant,
	type SiteContent,
	type SiteContentAbout,
	type SiteContentBrand,
	type SiteContentFooter,
	type SiteContentHeader,
	type SiteContentHighlight,
	type SiteContentHome,
	type SiteContentLab,
	type SiteContentLink,
	type SiteContentSeo,
	type SiteContentSocial,
	type SiteContentVideoEra,
	type SiteContentVideos
} from '../site-content.js';

type SiteContentRow = {
	site_content_json?: string | null;
};

function parseContentJson(raw: string | null | undefined): SiteContent {
	if (!raw || typeof raw !== 'string') return cloneDefaultSiteContent();
	try {
		return sanitizeSiteContent(JSON.parse(raw));
	} catch {
		return cloneDefaultSiteContent();
	}
}

export async function getSiteContent(userId: string): Promise<SiteContent> {
	try {
		const row = await env.DB.prepare(
			'SELECT site_content_json FROM site_settings WHERE user_id = ?1'
		)
			.bind(userId)
			.first<SiteContentRow>();
		return parseContentJson(row?.site_content_json);
	} catch {
		return cloneDefaultSiteContent();
	}
}

export async function saveSiteContent(userId: string, input: unknown): Promise<SiteContent> {
	const sanitized = sanitizeSiteContent(input);
	const serialized = JSON.stringify(sanitized);
	const now = Date.now();

	// Preserve $.collections atomically inside SQLite/D1 so Brand & SEO saves never race with route updates.
	await env.DB.prepare(
		`INSERT INTO site_settings (user_id, site_content_json, updated_at)
		 VALUES (?1, ?2, ?3)
		 ON CONFLICT(user_id) DO UPDATE SET
		   site_content_json = CASE
		     WHEN json_type(site_settings.site_content_json, '$.collections') = 'object'
		     THEN json_set(excluded.site_content_json, '$.collections', json_extract(site_settings.site_content_json, '$.collections'))
		     ELSE excluded.site_content_json
		   END,
		   updated_at = excluded.updated_at`
	)
		.bind(userId, serialized, now)
		.run();

	return sanitized;
}

export async function getPublicSiteContent(db: D1Database): Promise<SiteContent> {
	try {
		const row = await db
			.prepare('SELECT site_content_json FROM site_settings WHERE user_id = (SELECT id FROM "user" WHERE email = ?1 COLLATE NOCASE)')
			.bind(publicSiteOwnerEmail())
			.first<SiteContentRow>();
		return parseContentJson(row?.site_content_json);
	} catch {
		return cloneDefaultSiteContent();
	}
}

export const BRAND_ASSET_KINDS = new Set(['logo', 'logo-dark', 'favicon', 'og'] as const);
export type BrandAssetKind = 'logo' | 'logo-dark' | 'favicon' | 'og';

export const MAX_BRAND_ASSET_BYTES = 2 * 1024 * 1024;

export const ALLOWED_BRAND_ASSET_TYPES = new Set([
	'image/png',
	'image/jpeg',
	'image/webp',
	'image/gif',
	'image/x-icon',
	'image/vnd.microsoft.icon',
	'image/svg+xml'
]);

export function extForBrandAssetType(contentType: string): string {
	switch (contentType) {
		case 'image/png':
			return 'png';
		case 'image/jpeg':
			return 'jpg';
		case 'image/webp':
			return 'webp';
		case 'image/gif':
			return 'gif';
		case 'image/x-icon':
		case 'image/vnd.microsoft.icon':
			return 'ico';
		case 'image/svg+xml':
			return 'svg';
		default:
			return 'bin';
	}
}

export function isIcoBytes(bytes: Uint8Array): boolean {
	return (
		bytes.length >= 4 &&
		bytes[0] === 0x00 &&
		bytes[1] === 0x00 &&
		bytes[2] === 0x01 &&
		bytes[3] === 0x00
	);
}

export function isSafeSvgBytes(bytes: Uint8Array): boolean {
	try {
		const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim();
		if (!text.toLowerCase().includes('<svg')) return false;
		if (!/^(<\?xml[\s\S]*?\?>\s*)?<svg[\s>]/i.test(text)) return false;
		if (/<script\b/i.test(text)) return false;
		if (/<foreignObject\b/i.test(text)) return false;
		if (/<(animate|set|use|iframe|embed|object)\b/i.test(text)) return false;
		if (/\son[a-z]+\s*=/i.test(text)) return false;
		if (/javascript:/i.test(text)) return false;
		if (/&#x?[0-9a-f]+;/i.test(text)) return false;
		if (/(?:xlink:)?href\s*=\s*["']\s*(?!#)/i.test(text)) return false;
		return true;
	} catch {
		return false;
	}
}
