-- Shared per-user AI rate-limit counters (works across Cloudflare Worker instances)
CREATE TABLE IF NOT EXISTS ai_rate_limits (
	user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
	window_start INTEGER NOT NULL,
	count INTEGER NOT NULL,
	PRIMARY KEY (user_id, window_start)
);
