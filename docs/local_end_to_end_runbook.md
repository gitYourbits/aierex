# Local End-to-End Runbook (API + Worker + Core RAG)

Use this runbook for a full local setup with async ingestion, Redis worker, PostgreSQL persistence, and readiness checks.

## 1) Prerequisites

- Python 3.12+
- Docker Desktop
- `pip` available

## 2) Start infra and services

From repo root:

```bash
docker compose -f docker-compose.production.yml --profile bundled-postgres up -d postgres redis
```

Optional (if you also need legacy graph/vector experiments):

```bash
docker compose -f docker-compose.production.yml up -d qdrant neo4j
```

## 3) Install dependencies

```bash
python -m pip install -e .
python -m pip install pytest
```

## 4) Export local env vars

Use `.env.production.example` as baseline, then ensure these are set:

- `PYTHONPATH=src`
- `EXPERTEASE_POSTGRES_DSN=postgresql://expertease:expertease@localhost:5433/expertease`
- `EXPERTEASE_REDIS_URL=redis://localhost:6379/0`
- `EXPERTEASE_ASYNC_INGESTION_ENABLED=true`
- `EXPERTEASE_QUERY_ROUTER_SPECIAL_FLOWS_ENABLED=true`
- `EXPERTEASE_OCR_ENABLED=true`
- `EXPERTEASE_OCR_PROVIDER=local_ocr` (or `paddle` or `http`)

Auth/dev policy (recommended local strict mode):

- `EXPERTEASE_REQUIRE_AUTH=true`
- `EXPERTEASE_SEED_AUTH_DEMO=false`
- `EXPERTEASE_SEED_DEMO_DATA=false`

## 5) Apply migrations

SQL migrations live under `scripts/migrations/` and are applied in **lexical filename order** by `scripts/run_migrations.py` (versions recorded in Postgres table `schema_migrations`). Current files:

- `0001_core_rag_foundation.sql` — core documents, jobs, query traces, notifications, retrieval artifacts
- `0002_core_rag_ops_indexes.sql` — operational indexes
- `0003_memory_core_tables.sql` — per-chat / cross-chat memory tables
- `0004_memory_indexes.sql` — memory indexes
- `0005_platform_assistant_memory.sql` — platform assistant rolling memory

**Profile avatars and KB thumbnails** are served from uploaded files under the API’s configured media roots (see `web_api` upload handlers); they are **not** separate SQL migrations. If you add new `.sql` files, bump the numeric prefix and re-run:

```bash
python scripts/run_migrations.py
```

## 5b) Optional: create an admin user (CLI)

When using the JSON runtime state file (same path as `EXPERTEASE_STATE_FILE`), operators can create or promote an admin account from the shell. See **[`admin_user_cli.md`](./admin_user_cli.md)** for `scripts/create_admin_user.py`, examples for Windows and Unix, and troubleshooting.

## 6) Start backend API

```bash
python -m uvicorn expertease.web_api:app --host 127.0.0.1 --port 8000
```

Preferred script-based backend startup (PowerShell):

1. Copy `.env.local.backend.example` -> `.env.local.backend`
2. Run:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/start_backend_strict.ps1
```

The script loads `.env.local.backend`, applies safe defaults, runs migrations, then starts uvicorn.

## 7) Start ingestion worker (second terminal)

The API accepts uploads and stores document text in Postgres immediately, and **queries** hydrate the in-process index from that store—so RAG can work even if you only restart the API. The **worker** is still required for the **async Redis queue**: it pulls each job, runs the distillation/ingest pipeline in its own process, and updates **`core_ingestion_jobs`** and **`core_documents.status`** (`queued` → `processing` → `indexed`, or `failed`). Without a running worker, jobs stay queued in Redis and the manage UI will keep showing “queued” until something consumes the queue.

Implementation note: the API and worker both build the in-process KB via **`expertease.core_rag_stack.create_indexed_core_rag_stack()`**—one canonical factory so ingest wiring matches and scales as multiple worker replicas (each with its own process-local KB; durable text remains in Postgres).

Keep it running in a dedicated terminal while you test uploads.

**Windows (recommended):** the API script only sets env in its own process; use the worker script so `EXPERTEASE_REDIS_URL` is loaded:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/start_ingestion_worker.ps1
```

**Any shell:** set `PYTHONPATH=src`, `EXPERTEASE_POSTGRES_DSN`, and `EXPERTEASE_REDIS_URL` (e.g. from `.env.local.backend`), then:

```bash
python -m expertease.workers.ingestion_worker --poll-interval-s 0.5
```

## 8) Validate health and readiness

```bash
curl http://127.0.0.1:8000/api/health/live
curl http://127.0.0.1:8000/api/health
curl http://127.0.0.1:8000/api/health/ready
```

Readiness should report `ready=true`.

## 9) Run deterministic smoke checks

```bash
python scripts/smoke_production_core.py
```

Then run targeted tests:

```bash
python -m pytest tests/test_query_router.py tests/test_document_extract_ocr.py tests/test_pageindex_engine.py
```

## 10) End-to-end usage flow

1. Create/authenticate a user (or use configured API key/session flow).
2. Create a KB.
3. Upload one doc (or bundle):
   - `POST /api/knowledgebases/{kb_id}/documents`
   - `POST /api/knowledgebases/{kb_id}/documents/bundle`
4. Confirm queued job and poll:
   - `GET /api/ingestion/jobs/{job_id}`
5. When indexed, query:
   - `POST /api/query/ask`
6. Validate metadata:
   - pageindex selected docs/sections for default retrieval
   - query router route for specialized query types

## 11) Common local issues

- `ready=false` for postgres:
  - verify DSN, container health, and migrations.
- `ready=false` for redis:
  - verify Redis container and `EXPERTEASE_REDIS_URL`.
- upload stays queued:
  - ingestion worker is not running or cannot access Redis/Postgres.
- OCR returns weak text:
  - install OCR engine binaries/language packs or switch provider.
