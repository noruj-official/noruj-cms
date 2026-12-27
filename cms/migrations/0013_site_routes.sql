-- Dynamic CMS site routes for noruj.com controlled from flow.noruj.com.
-- Allows renaming routes (e.g. /lab -> /blog), creating new collection/page routes,
-- toggling nav visibility, reordering, and publishing both Flow docs and database rows to any route.

CREATE TABLE IF NOT EXISTS site_routes (
	id TEXT PRIMARY KEY,
	slug TEXT NOT NULL UNIQUE,
	label TEXT NOT NULL,
	description TEXT NOT NULL DEFAULT '',
	kind TEXT NOT NULL DEFAULT 'collection' CHECK (kind IN ('collection', 'page', 'builtin')),
	icon TEXT NOT NULL DEFAULT 'globe',
	sort_order INTEGER NOT NULL DEFAULT 0,
	visible_in_nav INTEGER NOT NULL DEFAULT 1,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);

INSERT OR IGNORE INTO site_routes (id, slug, label, description, kind, icon, sort_order, visible_in_nav, created_at, updated_at) VALUES
	('lab', 'lab', 'Lab', 'Experiments, build logs, and deep dives.', 'collection', 'globe', 1, 1, 1735689600000, 1735689600000),
	('videos', 'videos', 'Videos', 'YouTube archive and workbench sessions.', 'builtin', 'video', 2, 1, 1735689600000, 1735689600000),
	('about', 'about', 'About', 'About Shaik Noor and Noruj.', 'builtin', 'user', 3, 1, 1735689600000, 1735689600000);

ALTER TABLE lab_entries ADD COLUMN route_id TEXT NOT NULL DEFAULT 'lab';
ALTER TABLE lab_entries ADD COLUMN source_row_id TEXT REFERENCES db_rows(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS lab_entries_route_status ON lab_entries(route_id, status, published_at);
CREATE UNIQUE INDEX IF NOT EXISTS lab_entries_source_row_unique ON lab_entries(source_row_id) WHERE source_row_id IS NOT NULL;
