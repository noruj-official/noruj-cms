-- Signed inbound webhook delivery log for declarative integrations.
-- Stores only metadata (event type, signature validity, payload size), never raw secrets.

CREATE TABLE IF NOT EXISTS integration_webhook_events (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
    integration_id TEXT NOT NULL,
    event_type TEXT NOT NULL DEFAULT 'unknown',
    payload_sha256 TEXT NOT NULL,
    payload_bytes INTEGER NOT NULL,
    signature_valid INTEGER NOT NULL CHECK (signature_valid IN (0, 1)),
    received_at INTEGER NOT NULL,
    FOREIGN KEY (user_id, integration_id)
        REFERENCES installed_integrations(user_id, integration_id)
        ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_integration_webhook_events_owner
    ON integration_webhook_events(user_id, integration_id, received_at DESC);
