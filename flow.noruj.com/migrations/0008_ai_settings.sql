-- Per-user AI provider preferences (API keys stay in Worker secrets, never in D1)
CREATE TABLE IF NOT EXISTS ai_settings (
	user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
	provider TEXT NOT NULL DEFAULT 'off',
	model TEXT NOT NULL DEFAULT '',
	updated_at INTEGER NOT NULL
);
