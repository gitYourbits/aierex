# Core RAG Deployment Smoke Checklist

Use this checklist after deploying API + worker + Redis + PostgreSQL in production-like mode.

## 1) Boot Services

- Run infrastructure and services:
  - `docker compose -f docker-compose.production.yml --profile bundled-postgres up -d`
- Confirm containers are healthy:
  - `docker compose -f docker-compose.production.yml ps`

## 2) Apply Versioned Migrations

- Run DB migrations:
  - `python scripts/run_migrations.py`
- Confirm migration versions:
  - Query `schema_migrations` table and verify:
    - `0001_core_rag_foundation.sql`
    - `0002_core_rag_ops_indexes.sql`

## 3) Health and Readiness

- Liveness:
  - `GET /api/health/live` returns `status=ok`
- Service health:
  - `GET /api/health` returns `status=ok`
- Readiness:
  - `GET /api/health/ready` returns `ready=true`
  - Checks expected healthy:
    - `postgres_core_store`
    - `redis_ingestion_queue`
    - `trust_store`
    - `notification_store`

## 4) Deterministic Smoke Script

- Execute:
  - `python scripts/smoke_production_core.py`
- Expected:
  - exit code `0`
  - printed JSON with all readiness checks healthy

## 5) Ingestion Queue Path

- Upload one document to a KB (single-file endpoint).
- Verify response has `status=queued` and `job_id`.
- Poll `GET /api/ingestion/jobs/{job_id}` until `status=indexed`.
- Verify:
  - document appears in `GET /api/knowledgebases/{kb_id}/documents`
  - job attempts remain low
  - no DLQ growth under normal run

## 6) Bundle Upload Path

- Upload multiple docs to `/api/knowledgebases/{kb_id}/documents/bundle`.
- Verify response includes `queued/indexed/failed` counters.
- Confirm each file has deterministic status and no silent drops.

## 7) Query Path Determinism

- Run query type checks:
  - doc listing query ("list all docs and descriptions")
  - full-doc summarize query
  - full-doc rewrite query
  - default RAG fact query
- Verify route behavior in response metadata:
  - `query_router_route` appears for specialized flows
  - pageindex selected docs/sections present for default flow

## 8) Failure and Retry Behavior

- Stop worker temporarily, upload doc, ensure job remains queued.
- Restart worker, verify queued jobs drain and complete.
- Force one invalid ingestion payload and verify:
  - retries occur
  - terminal failure goes to DLQ
  - job status shows `failed` with `last_error`

## 9) Production Exit Criteria

- No failing readiness checks.
- Migrations applied and version table in sync.
- Async ingestion path stable for single and bundle uploads.
- Specialized query routing deterministic and repeatable.
- DLQ empty in normal conditions and actionable when non-empty.
