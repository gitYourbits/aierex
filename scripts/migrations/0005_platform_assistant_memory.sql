-- Rolling memory for authenticated platform assistant (per tenant + user, survives temp UI sessions).
CREATE TABLE IF NOT EXISTS core_platform_assistant_memory (
    tenant_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    memory_chunk_text TEXT NOT NULL DEFAULT '',
    token_estimate INT NOT NULL DEFAULT 0,
    version INT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_core_platform_assistant_memory_user_updated
ON core_platform_assistant_memory (user_id, updated_at DESC);
