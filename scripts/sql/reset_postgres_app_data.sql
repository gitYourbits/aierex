-- Wipe application data in Postgres while keeping schema and migration history.
-- Does NOT truncate schema_migrations (so `python scripts/run_migrations.py` stays idempotent).
--
-- Truncates only tables that exist (safe if migrations 0003+ were not applied yet).
-- If you see a NOTICE that no tables matched, run: python scripts/run_migrations.py
--
-- Usage (from repo root, adjust DSN):
--   psql "postgresql://expertease:expertease@localhost:5433/expertease" -f scripts/sql/reset_postgres_app_data.sql
--
-- Also reset local file state used by the API:
--   Remove or empty EXPERTEASE_STATE_FILE (e.g. .tmp/expertease_state.json)
--   Remove or empty EXPERTEASE_TRUST_DB_PATH (e.g. .tmp/expertease_trust.db)
-- Redis (ingestion queue): redis-cli -u redis://localhost:6379/0 FLUSHDB

DO $$
DECLARE
  want TEXT[] := ARRAY[
    'core_retrieval_artifacts',
    'core_query_traces',
    'core_notifications',
    'core_memory_events',
    'core_platform_assistant_memory',
    'core_user_cross_chat_memory',
    'core_chat_memory',
    'core_ingestion_jobs',
    'core_documents'
  ];
  present TEXT[];
  stmt TEXT;
BEGIN
  SELECT array_agg(t.tablename ORDER BY t.tablename)
  INTO present
  FROM unnest(want) AS t(tablename)
  WHERE EXISTS (
    SELECT 1
    FROM information_schema.tables e
    WHERE e.table_schema = 'public'
      AND e.table_name = t.tablename
  );

  IF present IS NULL OR cardinality(present) = 0 THEN
    RAISE NOTICE 'reset_postgres_app_data: no matching public tables found; run python scripts/run_migrations.py first.';
    RETURN;
  END IF;

  SELECT string_agg(format('public.%I', tbl), ', ')
  INTO stmt
  FROM unnest(present) AS u(tbl);

  EXECUTE 'TRUNCATE TABLE ' || stmt || ' RESTART IDENTITY CASCADE';
  RAISE NOTICE 'reset_postgres_app_data: truncated %', present;
END $$;
