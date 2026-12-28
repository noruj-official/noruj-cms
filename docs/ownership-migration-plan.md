# Lab & Contact Data Ownership Migration Plan (P0 · 15)

## Current state (Owner Mode)

Tables with `user_id` scoping today:
- `pages`, `db_rows`, `site_pages`, `site_page_revisions`, `site_settings`, `site_redirects`, `lab_entry_drafts`, `notifications`, `integrations`.

Global tables without `user_id` today:
- `lab_entries` (and its child `lab_entry_revisions`)
- `site_routes`
- `categories`
- `contact_messages`

Protection currently relies on application-level single-owner checks (`user.email.toLowerCase() === publicSiteOwnerEmail()`) across:
- REST APIs: `/api/lab`, `/api/lab/[id]/revisions`, `/api/lab/categories`, `/api/lab/inbox`, `/api/site/routes`
- Server loads: `/web/content`, `/web/inbox`, `/web/categories`
- MCP tools: `lab_entries_*`, `lab_categories_*`, `lab_inbox_*`, `site_routes_*`

## Target state (Multi-Tenant Ready)

Every row in the four global tables belongs explicitly to a single owner account (`user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE`).

| Table | Primary Key | Uniqueness |
| --- | --- | --- |
| `categories` | `(user_id, id)` | `(user_id, id)` |
| `site_routes` | `(user_id, id)` | `(user_id, slug)` |
| `lab_entries` | `id` | `(user_id, slug)` |
| `lab_entry_revisions` | `(user_id, entry_id, revision)` | inherits from `lab_entries` |
| `contact_messages` | `id` | scoped by `user_id` |

## Migration steps (when extending beyond owner mode)

1. **Backfill owner ID**: Resolve the canonical site owner `id` from `"user"` matching `publicSiteOwnerEmail()`. Abort migration if missing when any global rows exist.
2. **Rebuild tables** (SQLite cannot alter PKs or add `NOT NULL` unique constraints in place):
   - Disable foreign keys in migration transaction (`PRAGMA foreign_keys = OFF`).
   - Create `*_new` tables with `user_id` and composite constraints.
   - Copy existing rows assigning `user_id = <owner_id>`.
   - Swap tables, recreate indexes and triggers (`archive_lab_entry`, `clear_promoted_lab_drafts`).
   - Re-enable foreign keys and run `PRAGMA foreign_key_check`.
3. **Scope all queries**:
   - Require `userId` on every function in `apps/cms/src/lib/server/lab.ts`.
   - Resolve `ownerId` from `publicSiteOwnerEmail()` in `/api/public/*` endpoints before reading `lab_entries`, `site_routes`, `categories`, or inserting `contact_messages`.
4. **Verify**:
   - Run two-account SQLite isolation tests confirming zero cross-tenant reads, updates, deletes, or slug collisions.
   - Keep `apps/cms/src/lib/server/lab-isolation.test.ts` passing in CI.
5. **Rollback**:
   - Restore the pre-migration D1 backup before deploying application code if migration checks fail.
