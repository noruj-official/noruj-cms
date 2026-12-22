-- Navigation state: the order of the favorites list and which pages a person has OPENED (not edited).
-- Both are owned by a user (every query MUST filter on user_id) and disappear with their page (ON DELETE CASCADE:
-- delete forever / empty trash). A trashed page keeps its rows so restoring the page brings its place back.

-- Manual order of the sidebar's Favorites section. One row per favorited page; `position` is a REAL so a future
-- re-order could insert between two rows, but today the server renumbers 1..n on every change (PUT /api/favorites/order).
-- Pages favorited without a row yet (the favorite flag is set by PATCH /api/pages/:id) are appended by
-- src/lib/server/navigation.ts the next time the list is read; rows of pages that are no longer favorites are removed then.
CREATE TABLE favorites_order (
  page_id   TEXT PRIMARY KEY REFERENCES pages (id) ON DELETE CASCADE,
  user_id   TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  position  REAL NOT NULL
);
CREATE INDEX favorites_order_user ON favorites_order (user_id, position);

-- When a user last opened a page (POST /api/pages/:id/visit). Drives "Recent" in the sidebar, on the home screen and in the
-- Ctrl+K dialog. Only the newest 200 per user are kept (pruned on every visit).
CREATE TABLE page_visits (
  page_id    TEXT NOT NULL REFERENCES pages (id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  opened_at  INTEGER NOT NULL,      -- unix ms; strictly increasing per user so the order is never ambiguous
  PRIMARY KEY (page_id, user_id)
);
CREATE INDEX page_visits_recent ON page_visits (user_id, opened_at DESC);
