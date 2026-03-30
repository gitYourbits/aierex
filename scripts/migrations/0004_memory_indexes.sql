-- Memory operational indexes
CREATE INDEX IF NOT EXISTS idx_core_chat_memory_user_updated
ON core_chat_memory (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_core_chat_memory_tenant_updated
ON core_chat_memory (tenant_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_core_user_cross_chat_memory_tenant_updated
ON core_user_cross_chat_memory (tenant_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_core_memory_events_chat_created
ON core_memory_events (chat_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_core_memory_events_user_created
ON core_memory_events (user_id, created_at DESC);
