-- Optional YouTube social integration toggle and customizable route slug.
-- Additive migration on top of 0021_site_redirects.sql.

ALTER TABLE site_settings ADD COLUMN youtube_enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE site_settings ADD COLUMN youtube_route_slug TEXT NOT NULL DEFAULT 'videos';
