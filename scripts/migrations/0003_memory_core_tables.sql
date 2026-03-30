-- Memory-first core tables
CREATE TABLE IF NOT EXISTS core_chat_memory (
    chat_id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    memory_chunk_text TEXT NOT NULL DEFAULT '',
    last_followup_text TEXT NOT NULL DEFAULT '',
    token_estimate INT NOT NULL DEFAULT 0,
    version INT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS core_user_cross_chat_memory (
    user_id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    cross_chat_chunk_text TEXT NOT NULL DEFAULT '',
    source_chat_count INT NOT NULL DEFAULT 0,
    stale_after TIMESTAMPTZ,
    version INT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS core_memory_events (
    event_id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    user_id TEXT,
    chat_id TEXT,
    event_type TEXT NOT NULL,
    payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
