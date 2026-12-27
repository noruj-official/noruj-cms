-- Protected, undeletable system Website project and system page linkage.
-- Additive migration on top of 0023_site_pages.sql.

ALTER TABLE pages ADD COLUMN is_system INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pages ADD COLUMN system_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS pages_user_system_key
	ON pages(user_id, system_key)
	WHERE system_key IS NOT NULL;

ALTER TABLE site_pages ADD COLUMN is_system INTEGER NOT NULL DEFAULT 0;
ALTER TABLE site_pages ADD COLUMN source_project_id TEXT;

CREATE INDEX IF NOT EXISTS idx_site_pages_project
	ON site_pages(user_id, source_project_id);
