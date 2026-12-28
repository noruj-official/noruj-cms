-- Typed issue relations ('blocks' / 'blocked_by') scoped per user.
-- Supports blocker -> blocked graph edges with self-loop prevention.

CREATE TABLE IF NOT EXISTS issue_relations (
	user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
	source_id TEXT NOT NULL REFERENCES db_rows(id) ON DELETE CASCADE,
	target_id TEXT NOT NULL REFERENCES db_rows(id) ON DELETE CASCADE,
	kind TEXT NOT NULL CHECK (kind IN ('blocks', 'blocked_by')),
	created_at INTEGER NOT NULL,
	PRIMARY KEY (user_id, source_id, target_id, kind),
	CHECK (source_id <> target_id)
);

CREATE INDEX IF NOT EXISTS issue_relations_user_target ON issue_relations(user_id, target_id);
