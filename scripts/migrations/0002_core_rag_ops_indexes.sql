-- Operational indexes and constraints for queue/retrieval observability
CREATE INDEX IF NOT EXISTS idx_core_ingestion_jobs_status_updated
ON core_ingestion_jobs (status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_core_ingestion_jobs_kb_created
ON core_ingestion_jobs (kb_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_core_retrieval_artifacts_query
ON core_retrieval_artifacts (query_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_core_retrieval_artifacts_kb_created
ON core_retrieval_artifacts (kb_id, created_at DESC);
