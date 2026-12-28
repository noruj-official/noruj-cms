-- In-app notifications generated from scheduled reminders, project tasks, and published posts.
CREATE TABLE IF NOT EXISTS notifications (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL,
	page_id TEXT,
	row_id TEXT,
	source_key TEXT,
	kind TEXT NOT NULL DEFAULT 'reminder',
	title TEXT NOT NULL,
	body TEXT NOT NULL DEFAULT '',
	due_at INTEGER,
	read_at INTEGER,
	emailed_at INTEGER,
	created_at INTEGER NOT NULL,
	UNIQUE (user_id, source_key)
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created
	ON notifications (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
	ON notifications (user_id, read_at)
	WHERE read_at IS NULL;
