-- Unified Noruj Lab tables inside Flow's D1 database (Option A: Flow's camelCase Better Auth user table).
-- Keeps Flow's workspace ownership rules intact; adds lab_entries.source_page_id to link Flow docs -> noruj.com/lab/[slug].

CREATE TABLE IF NOT EXISTS categories (
	id TEXT PRIMARY KEY,
	label TEXT NOT NULL,
	short TEXT NOT NULL,
	icon TEXT NOT NULL DEFAULT 'tag',
	sort_order INTEGER NOT NULL DEFAULT 0,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);

INSERT OR IGNORE INTO categories (id, label, short, icon, sort_order, created_at, updated_at) VALUES
	('ai', 'Artificial Intelligence', 'AI', 'sparkles', 1, 1735689600000, 1735689600000),
	('robotics', 'Robotics', 'Robotics', 'bot', 2, 1735689600000, 1735689600000),
	('electronics', 'Electronics', 'Electronics', 'cpu', 3, 1735689600000, 1735689600000),
	('automotive', 'Automobiles', 'Automotive', 'car', 4, 1735689600000, 1735689600000),
	('energy', 'Electricity & Energy', 'Energy', 'zap', 5, 1735689600000, 1735689600000),
	('software', 'Software', 'Software', 'code', 6, 1735689600000, 1735689600000),
	('engineering', 'Engineering', 'Engineering', 'wrench', 7, 1735689600000, 1735689600000);

CREATE TABLE IF NOT EXISTS lab_entries (
	id TEXT PRIMARY KEY,
	source_page_id TEXT REFERENCES pages(id) ON DELETE SET NULL,
	slug TEXT NOT NULL UNIQUE,
	category TEXT NOT NULL,
	title TEXT NOT NULL,
	summary TEXT NOT NULL DEFAULT '',
	problem TEXT NOT NULL DEFAULT '',
	components_json TEXT NOT NULL DEFAULT '[]',
	cost_inr INTEGER NOT NULL DEFAULT 0,
	youtube_url TEXT NOT NULL DEFAULT '',
	repo_url TEXT NOT NULL DEFAULT '',
	cover_url TEXT NOT NULL DEFAULT '',
	body_md TEXT NOT NULL DEFAULT '',
	results TEXT NOT NULL DEFAULT '',
	status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
	featured INTEGER NOT NULL DEFAULT 0,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL,
	published_at INTEGER
);

CREATE INDEX IF NOT EXISTS lab_entries_status_published ON lab_entries(status, published_at);
CREATE INDEX IF NOT EXISTS lab_entries_cat_status_published ON lab_entries(category, status, published_at);
CREATE INDEX IF NOT EXISTS lab_entries_featured_status ON lab_entries(featured, status);
CREATE UNIQUE INDEX IF NOT EXISTS lab_entries_source_page_unique ON lab_entries(source_page_id) WHERE source_page_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS media_assets (
	id TEXT PRIMARY KEY,
	r2_key TEXT NOT NULL UNIQUE,
	filename TEXT NOT NULL,
	content_type TEXT NOT NULL,
	size_bytes INTEGER NOT NULL,
	kind TEXT NOT NULL CHECK (kind IN ('image', 'file')),
	optimized_via TEXT NOT NULL DEFAULT 'direct',
	created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS contact_messages (
	id TEXT PRIMARY KEY,
	name TEXT NOT NULL,
	email TEXT NOT NULL,
	topic TEXT NOT NULL DEFAULT 'general',
	message TEXT NOT NULL,
	created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS contact_messages_email_date ON contact_messages(email, created_at);

CREATE TABLE IF NOT EXISTS entry_likes (
	entry_id TEXT NOT NULL REFERENCES lab_entries(id) ON DELETE CASCADE,
	user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
	PRIMARY KEY (entry_id, user_id)
);

CREATE TABLE IF NOT EXISTS comments (
	id TEXT PRIMARY KEY,
	entry_id TEXT NOT NULL REFERENCES lab_entries(id) ON DELETE CASCADE,
	user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
	body TEXT NOT NULL,
	created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS comments_entry_date ON comments(entry_id, created_at);
