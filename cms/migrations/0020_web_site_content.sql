-- Web site branding, SEO, and page content managed from the CMS.
-- Additive migration on top of 0019_youtube_settings.sql: preserves all existing
-- taxonomy label and YouTube integration columns untouched.

ALTER TABLE site_settings ADD COLUMN site_content_json TEXT NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS site_brand_assets (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL,
	kind TEXT NOT NULL,
	r2_key TEXT NOT NULL,
	content_type TEXT NOT NULL,
	filename TEXT NOT NULL,
	size INTEGER NOT NULL,
	created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_site_brand_assets_user_id ON site_brand_assets(user_id);
