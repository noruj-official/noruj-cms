-- Extend ai_settings with UI-configurable LLM endpoint, API key (never returned in plaintext),
-- custom system prompt, temperature, and workspace FTS5 RAG settings.

ALTER TABLE ai_settings ADD COLUMN base_url TEXT NOT NULL DEFAULT '';
ALTER TABLE ai_settings ADD COLUMN api_key TEXT NOT NULL DEFAULT '';
ALTER TABLE ai_settings ADD COLUMN system_prompt TEXT NOT NULL DEFAULT '';
ALTER TABLE ai_settings ADD COLUMN temperature REAL NOT NULL DEFAULT 0.3;
ALTER TABLE ai_settings ADD COLUMN rag_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_settings ADD COLUMN rag_top_k INTEGER NOT NULL DEFAULT 4;
