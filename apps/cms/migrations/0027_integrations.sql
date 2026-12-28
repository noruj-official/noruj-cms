-- Integration registry & encrypted secret vault (Phase 1 of extensible CMS architecture).
-- Every row is strictly scoped by user_id for tenant isolation.

CREATE TABLE IF NOT EXISTS installed_integrations (
    user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
    integration_id TEXT NOT NULL,
    name TEXT NOT NULL,
    version TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'builtin' CHECK (kind IN ('builtin', 'declarative')),
    enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
    manifest_json TEXT NOT NULL,
    config_json TEXT NOT NULL DEFAULT '{}',
    permissions_hash TEXT NOT NULL,
    installed_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, integration_id)
);

CREATE INDEX IF NOT EXISTS idx_installed_integrations_user_enabled
    ON installed_integrations(user_id, enabled);

-- AES-GCM encrypted per-user integration secrets (key derived from BETTER_AUTH_SECRET).
CREATE TABLE IF NOT EXISTS integration_secrets (
    user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
    integration_id TEXT NOT NULL,
    secret_key TEXT NOT NULL,
    ciphertext TEXT NOT NULL,
    iv TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, integration_id, secret_key),
    FOREIGN KEY (user_id, integration_id)
        REFERENCES installed_integrations(user_id, integration_id)
        ON DELETE CASCADE
);
