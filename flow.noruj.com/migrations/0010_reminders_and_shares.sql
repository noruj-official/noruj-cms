-- Reminders (per-user) and opt-in read-only page sharing
CREATE TABLE IF NOT EXISTS reminders (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
	page_id TEXT REFERENCES pages(id) ON DELETE SET NULL,
	title TEXT NOT NULL,
	due_at INTEGER NOT NULL,
	done_at INTEGER,
	created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reminders_user_due ON reminders(user_id, due_at);

CREATE TABLE IF NOT EXISTS shared_pages (
	token TEXT PRIMARY KEY,
	page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
	user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
	created_at INTEGER NOT NULL,
	UNIQUE(page_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_shared_pages_user ON shared_pages(user_id);
