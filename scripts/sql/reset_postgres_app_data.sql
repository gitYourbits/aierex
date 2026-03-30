-- Wipe application data in Postgres while keeping schema and migration history.
-- Does NOT truncate schema_migrations (so `python scripts/run_migrations.py` stays idempotent).
--
-- Usage (from repo root, adjust DSN):
--   psql "postgresql://expertease:expertease@localhost:5433/expertease" -f scripts/sql/reset_postgres_app_data.sql
--
-- Also reset local file state used by the API:
--   Remove or empty EXPERTEASE_STATE_FILE (e.g. .tmp/expertease_state.json)
--   Remove or empty EXPERTEASE_TRUST_DB_PATH (e.g. .tmp/expertease_trust.db)
-- Redis (ingestion queue): redis-cli -u redis://localhost:6379/0 FLUSHDB

TRUNCATE TABLE
  core_retrieval_artifacts,
  core_query_traces,
  core_notifications,
  core_memory_events,
  core_platform_assistant_memory,
  core_user_cross_chat_memory,
  core_chat_memory,
  core_ingestion_jobs,
  core_documents
RESTART IDENTITY CASCADE;
