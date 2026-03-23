-- Core RAG production foundation
CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS core_documents (
    doc_id TEXT PRIMARY KEY,
    kb_id TEXT NOT NULL,
    tenant_id TEXT NOT NULL,
    filename TEXT NOT NULL,
    content_type TEXT,
    status TEXT NOT NULL,
    source_url TEXT,
    object_key TEXT,
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    extraction_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    pageindex_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_core_documents_kb
ON core_documents (kb_id, created_at DESC);

CREATE TABLE IF NOT EXISTS core_ingestion_jobs (
    job_id TEXT PRIMARY KEY,
    kb_id TEXT NOT NULL,
    tenant_id TEXT NOT NULL,
    status TEXT NOT NULL,
    payload_json JSONB NOT NULL,
    idempotency_key TEXT,
    attempts INT NOT NULL DEFAULT 0,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_core_ingestion_jobs_idempotency
ON core_ingestion_jobs (tenant_id, idempotency_key)
WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS core_query_traces (
    query_id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    session_id TEXT,
    request_json JSONB NOT NULL,
    plan_json JSONB,
    retrieval_json JSONB,
    response_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_core_query_traces_tenant_created
ON core_query_traces (tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS core_notifications (
    notification_id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    data_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_core_notifications_user_created
ON core_notifications (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS core_retrieval_artifacts (
    artifact_id TEXT PRIMARY KEY,
    query_id TEXT NOT NULL,
    tenant_id TEXT NOT NULL,
    kb_id TEXT NOT NULL,
    doc_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    sections_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    stats_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
