import { env } from 'cloudflare:workers';
import {
	DEFAULT_TAXONOMY_LABELS,
	type TaxonomyLabels
} from '../noruj-lab.js';

type SiteSettingsRow = {
	category_label: string;
	category_label_plural: string;
};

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
