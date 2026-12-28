import { publicSiteOwnerEmail } from './public-owner.js';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import {
	DEFAULT_SITE_TEMPLATE,
	isSiteTemplate,
	type SiteTemplateId
} from '#ui/templates.js';
import {
	DEFAULT_SITE_THEME,
	isThemeAccent,
	isThemeMode,
	type SiteTheme,
	type ThemeAccent,
	type ThemeMode
} from '../theme.js';

export const siteThemeSchema = z
	.object({
		accent: z.enum(['terracotta', 'blue', 'emerald', 'violet', 'amber', 'rose']),
		defaultMode: z.enum(['system', 'light', 'dark']),
		template: z
			.enum([
				'editorial-lab',
				'studio-float',
				'swiss-minimal',
				'tech-terminal',
				'magazine-serif',
				'bold-creator'
			])
			.optional()
	})
	.strict();

type SiteThemeRow = {
	accent: string;
	default_mode: string;
	template?: string | null;
	updated_at: number;
};

function rowToTheme(row: SiteThemeRow | null): SiteTheme {
	if (!row) return { ...DEFAULT_SITE_THEME };
	const accent: ThemeAccent = isThemeAccent(row.accent) ? row.accent : 'terracotta';
	const defaultMode: ThemeMode = isThemeMode(row.default_mode) ? row.default_mode : 'system';
	const template: SiteTemplateId = isSiteTemplate(row.template) ? row.template : DEFAULT_SITE_TEMPLATE;
	return { accent, defaultMode, template, updatedAt: row.updated_at ?? null };
}

export async function getSiteTheme(userId: string): Promise<SiteTheme> {
	try {
		const row = await env.DB.prepare(
			'SELECT accent, default_mode, template, updated_at FROM site_theme WHERE user_id = ?1'
		)
			.bind(userId)
			.first<SiteThemeRow>();
		return rowToTheme(row);
	} catch {
		return { ...DEFAULT_SITE_THEME };
	}
}

export async function saveSiteTheme(
	userId: string,
	input: z.infer<typeof siteThemeSchema>
): Promise<SiteTheme> {
	const now = Date.now();
	let template: SiteTemplateId = input.template ?? DEFAULT_SITE_TEMPLATE;
	if (input.template === undefined) {
		const existing = await env.DB.prepare('SELECT template FROM site_theme WHERE user_id = ?1')
			.bind(userId)
			.first<{ template?: string | null }>();
		if (existing?.template && isSiteTemplate(existing.template)) {
			template = existing.template;
		}
	}
	await env.DB.prepare(
		`INSERT INTO site_theme (user_id, accent, default_mode, template, updated_at)
		 VALUES (?1, ?2, ?3, ?4, ?5)
		 ON CONFLICT(user_id) DO UPDATE SET
		   accent = excluded.accent,
		   default_mode = excluded.default_mode,
		   template = excluded.template,
		   updated_at = excluded.updated_at`
	)
		.bind(userId, input.accent, input.defaultMode, template, now)
		.run();
	return { accent: input.accent, defaultMode: input.defaultMode, template, updatedAt: now };
}

export async function getPublicSiteTheme(db: D1Database): Promise<SiteTheme> {
	try {
		const row = await db
			.prepare(
				`SELECT accent, default_mode, template, updated_at
				 FROM site_theme
				 WHERE user_id = (SELECT id FROM "user" WHERE email = ?1 COLLATE NOCASE)
				 LIMIT 1`
			)
			.bind(publicSiteOwnerEmail())
			.first<SiteThemeRow>();
		return rowToTheme(row);
	} catch {
		return { ...DEFAULT_SITE_THEME };
	}
}
