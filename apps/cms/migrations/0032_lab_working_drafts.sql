-- Only staged changes to already published entries use this table.
-- The original row remains authoritative for all public APIs.
CREATE TABLE lab_entry_drafts (
  entry_id TEXT NOT NULL REFERENCES lab_entries(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  route_id TEXT NOT NULL REFERENCES site_routes(id) ON DELETE RESTRICT,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  base_updated_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(user_id, entry_id),
  UNIQUE(user_id, slug)
);

CREATE INDEX lab_draft_entry ON lab_entry_drafts(entry_id);
CREATE TRIGGER clear_promoted_lab_drafts AFTER UPDATE OF updated_at ON lab_entries
WHEN OLD.updated_at <> NEW.updated_at
BEGIN
  DELETE FROM lab_entry_drafts WHERE entry_id = NEW.id AND base_updated_at = OLD.updated_at;
END;
