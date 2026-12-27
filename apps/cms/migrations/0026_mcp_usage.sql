-- Thirty rolling UTC calendar days per user/client. No request bodies or credentials.
CREATE TABLE IF NOT EXISTS mcp_usage (
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    client_id TEXT NOT NULL,
    slot INTEGER NOT NULL,
    day INTEGER NOT NULL,
    requests INTEGER NOT NULL,
    failures INTEGER NOT NULL,
    last_request INTEGER NOT NULL,
    PRIMARY KEY (user_id, client_id, slot)
);
CREATE INDEX IF NOT EXISTS idx_mcp_tokens_owner_client ON mcp_oauth_tokens(user_id, client_id);
