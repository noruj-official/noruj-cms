-- CMS-managed metadata-driven pages for the public site.
-- Additive migration on top of 0022_youtube_controls.sql.

CREATE TABLE IF NOT EXISTS site_pages (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL,
	slug TEXT NOT NULL,
	title TEXT NOT NULL,
	description TEXT NOT NULL DEFAULT '',
	status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
	show_in_nav INTEGER NOT NULL DEFAULT 0,
	sort_order INTEGER NOT NULL DEFAULT 0,
	seo_json TEXT NOT NULL DEFAULT '{}',
	blocks_json TEXT NOT NULL DEFAULT '[]',
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL,
	published_at INTEGER,
	UNIQUE(user_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_site_pages_user_order ON site_pages(user_id, sort_order, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_site_pages_public_slug ON site_pages(status, slug);
