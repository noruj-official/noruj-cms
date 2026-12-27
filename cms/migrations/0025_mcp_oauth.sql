-- OAuth 2.1 Authorization Server tables for the single Noruj CMS MCP server.
-- Stores dynamically registered OAuth clients, short-lived PKCE authorization codes,
-- and SHA-256 hashed access/refresh tokens strictly bound to user_id and resource URI.

CREATE TABLE IF NOT EXISTS mcp_oauth_clients (
	client_id TEXT PRIMARY KEY,
	client_name TEXT NOT NULL DEFAULT 'MCP Client',
	redirect_uris TEXT NOT NULL DEFAULT '[]',
	grant_types TEXT NOT NULL DEFAULT '["authorization_code","refresh_token"]',
	response_types TEXT NOT NULL DEFAULT '["code"]',
	token_endpoint_auth_method TEXT NOT NULL DEFAULT 'none'
		CHECK (token_endpoint_auth_method IN ('none', 'client_secret_post', 'client_secret_basic')),
	client_secret_hash TEXT,
	scope TEXT NOT NULL DEFAULT 'cms:all',
	created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS mcp_oauth_codes (
	code_hash TEXT PRIMARY KEY,
	client_id TEXT NOT NULL,
	user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
	redirect_uri TEXT NOT NULL,
	scope TEXT NOT NULL,
	resource TEXT NOT NULL,
	code_challenge TEXT NOT NULL,
	code_challenge_method TEXT NOT NULL DEFAULT 'S256'
		CHECK (code_challenge_method IN ('S256')),
	expires_at INTEGER NOT NULL,
	used_at INTEGER,
	created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mcp_oauth_codes_expires ON mcp_oauth_codes(expires_at);
CREATE INDEX IF NOT EXISTS idx_mcp_oauth_codes_user ON mcp_oauth_codes(user_id);

CREATE TABLE IF NOT EXISTS mcp_oauth_tokens (
	id TEXT PRIMARY KEY,
	token_hash TEXT NOT NULL UNIQUE,
	token_type TEXT NOT NULL CHECK (token_type IN ('access', 'refresh')),
	client_id TEXT NOT NULL,
	user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
	scope TEXT NOT NULL,
	resource TEXT NOT NULL,
	family_id TEXT NOT NULL,
	expires_at INTEGER NOT NULL,
	revoked_at INTEGER,
	created_at INTEGER NOT NULL,
	last_used_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_mcp_oauth_tokens_user ON mcp_oauth_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_mcp_oauth_tokens_family ON mcp_oauth_tokens(family_id);
CREATE INDEX IF NOT EXISTS idx_mcp_oauth_tokens_expires ON mcp_oauth_tokens(expires_at);
