-- CMS-managed HTTP redirects for the public site.
-- Additive migration on top of 0020_web_site_content.sql.

CREATE TABLE IF NOT EXISTS site_redirects (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL,
	from_path TEXT NOT NULL,
	to_path TEXT NOT NULL,
	status_code INTEGER NOT NULL DEFAULT 308 CHECK (status_code IN (301, 302, 308)),
	enabled INTEGER NOT NULL DEFAULT 1,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL,
	UNIQUE(user_id, from_path)
);

CREATE INDEX IF NOT EXISTS idx_site_redirects_user_id ON site_redirects(user_id);
CREATE INDEX IF NOT EXISTS idx_site_redirects_enabled ON site_redirects(enabled, from_path);
