-- User templates: a snapshot of one of the user's own pages (a document, or a database with its rows) that can be used
-- again to create new pages. Owned by a user (every query MUST filter on user_id) and removed with the user.
-- `payload` is JSON: { title, icon, content } for a document or { title, icon, schema, rows: [{ props, content? }] } for a
-- database, validated by src/lib/templates/payload.ts, at most 1.5 MB (the same bound as a document).
CREATE TABLE templates (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  kind        TEXT NOT NULL CHECK (kind IN ('doc', 'database')),
  payload     TEXT NOT NULL,
  created_at  INTEGER NOT NULL      -- unix ms
);
CREATE INDEX templates_user ON templates (user_id, created_at DESC);
