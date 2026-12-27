-- Page extras: version history snapshots and per-page appearance settings.
-- Both are owned by a user (every query MUST filter on user_id) and disappear with their page (ON DELETE CASCADE:
-- delete forever / empty trash). A trashed page keeps its history so restoring the page brings it back.

-- Snapshots of a DOCUMENT page (title + editor JSON). Taken automatically by the server (at most one per 5 minutes,
-- see src/lib/server/versions.ts), on request ("Save version"), and just before a restore so a restore can be undone.
-- The newest 30 per page are kept. `content` is bounded like a document (1.5 MB); `size` is its length in bytes.
CREATE TABLE page_versions (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  page_id     TEXT NOT NULL REFERENCES pages (id) ON DELETE CASCADE,
  title       TEXT NOT NULL DEFAULT '',
  content     TEXT NOT NULL,
  created_at  INTEGER NOT NULL,     -- unix ms
  size        INTEGER NOT NULL,     -- bytes of `content`
  reason      TEXT NOT NULL DEFAULT 'auto' CHECK (reason IN ('auto', 'manual', 'restore')),
  preview     TEXT NOT NULL DEFAULT '' -- first heading or first words, so listing versions never parses documents
);
CREATE INDEX page_versions_page ON page_versions (page_id, user_id, created_at DESC);

-- Appearance of one page (full width, small text, font, cover preset). `settings` is a JSON object validated by
-- src/lib/page-settings.ts; no row = defaults.
CREATE TABLE page_settings (
  page_id     TEXT PRIMARY KEY REFERENCES pages (id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  settings    TEXT NOT NULL DEFAULT '{}',
  updated_at  INTEGER NOT NULL
);
CREATE INDEX page_settings_user ON page_settings (user_id);
