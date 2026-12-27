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
};

export interface YouTubeSettingsView {
	channelHandle: string;
	hasApiKey: boolean;
}

export interface SaveYouTubeSettingsInput {
	channelHandle: string;
	apiKey?: string;
	clearApiKey?: boolean;
}

export function normalizeYouTubeHandle(raw: string): string {
	const cleaned = raw.trim().replace(/\s+/g, '');
	if (!cleaned) return '';
	const withoutUrl = cleaned.replace(/^https?:\/\/(www\.)?youtube\.com\//i, '').replace(/\/.*$/, '');
	return withoutUrl.startsWith('@') ? withoutUrl : `@${withoutUrl}`;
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
				'SELECT category_label, category_label_plural FROM site_settings ORDER BY updated_at DESC LIMIT 1'
			)
			.first<SiteSettingsRow>();
		return rowToLabels(row);
	} catch {
		return { ...DEFAULT_TAXONOMY_LABELS };
	}
}

export async function getYouTubeSettings(userId: string): Promise<YouTubeSettingsView> {
	try {
		const row = await env.DB.prepare(
			'SELECT youtube_channel_handle, youtube_api_key FROM site_settings WHERE user_id = ?1'
		)
			.bind(userId)
			.first<YouTubeSettingsRow>();
		return {
			channelHandle: row?.youtube_channel_handle?.trim() || '',
			hasApiKey: Boolean(row?.youtube_api_key?.trim())
		};
	} catch {
		return { channelHandle: '', hasApiKey: false };
	}
}

export async function saveYouTubeSettings(
	userId: string,
	input: SaveYouTubeSettingsInput
): Promise<YouTubeSettingsView> {
	const now = Date.now();
	const channelHandle = normalizeYouTubeHandle(input.channelHandle);

	const existing = await env.DB.prepare(
		'SELECT youtube_api_key FROM site_settings WHERE user_id = ?1'
	)
		.bind(userId)
		.first<{ youtube_api_key?: string }>();

	let nextApiKey = existing?.youtube_api_key?.trim() || '';
	if (input.clearApiKey) {
		nextApiKey = '';
	} else if (typeof input.apiKey === 'string' && input.apiKey.trim() !== '') {
		nextApiKey = input.apiKey.trim();
	}

	await env.DB.prepare(
		`INSERT INTO site_settings (user_id, youtube_channel_handle, youtube_api_key, updated_at)
		 VALUES (?1, ?2, ?3, ?4)
		 ON CONFLICT(user_id) DO UPDATE SET
		   youtube_channel_handle = excluded.youtube_channel_handle,
		   youtube_api_key = excluded.youtube_api_key,
		   updated_at = excluded.updated_at`
	)
		.bind(userId, channelHandle, nextApiKey, now)
		.run();

	return {
		channelHandle,
		hasApiKey: Boolean(nextApiKey)
	};
}

export async function getPublicYouTubeHandle(db: D1Database): Promise<string> {
	try {
		const row = await db
			.prepare(
				'SELECT youtube_channel_handle FROM site_settings ORDER BY updated_at DESC LIMIT 1'
			)
			.first<{ youtube_channel_handle?: string }>();
		return row?.youtube_channel_handle?.trim() || '';
	} catch {
		return '';
	}
}
