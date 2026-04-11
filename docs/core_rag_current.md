# Core RAG (Current Implementation)

This is the current end-to-end core KB-doc query system as implemented now.

## 1) Core Design Principles

- Deterministic-first pipeline: plan and retrieval happen before optional LLM wording.
- PageIndex-first, vectorless default retrieval path for KB doc selection and section targeting.
- Async ingestion for production via Redis workers.
- PostgreSQL-backed durability for core ingestion/query artifacts.
- Specialized deterministic query routing for common doc workflows.

## 2) Ingestion Pipeline (Upload -> Indexed)

### 2.1 Upload entrypoints

- Single doc: `POST /api/knowledgebases/{kb_id}/documents`
- Bundle docs: `POST /api/knowledgebases/{kb_id}/documents/bundle`

### 2.2 What happens on upload

1. File bytes are read and text extraction starts.
2. Extraction supports:
   - native text-like (`txt`, `md`, `csv`)
   - `docx`
   - `pptx`
   - `pdf` text layer
   - OCR fallback for scanned/image docs
3. PageIndex artifact is built with:
   - `doc_summary`
   - `doc_description`
   - `catalog_text`
   - `sections` and tree metadata
4. Core document and ingestion job records are persisted in PostgreSQL.
5. If async ingestion is enabled and Redis queue is configured, job is enqueued (`queued`).
6. Worker consumes the job, ingests to KB substrate, updates job status (`processing` -> `indexed` or `failed`).

### 2.3 Idempotency and status

- Upload accepts idempotency keys (`Idempotency-Key` / `X-Idempotency-Key`).
- Job status endpoint: `GET /api/ingestion/jobs/{job_id}`.
- Ingestion events remain available by KB owner endpoints.

## 3) Extraction and OCR Strategy

- Primary extraction uses format-aware parsers.
- OCR providers are modular:
  - local Tesseract provider
  - local PaddleOCR provider
  - optional HTTP OCR provider adapter
- For PDFs with no extractable text layer, OCR fallback is attempted by rendering pages and extracting text from page images.

## 4) PageIndex Retrieval Flow

## 4.1 Default path

- Query enters `/api/query/ask`.
- Scope is resolved (KB/doc constraints from user options/chat scope).
- Candidate docs under selected KB(s) are represented with summary/description metadata.
- PageIndex engine performs:
  - doc selection
  - section selection
- Selected docs/sections are injected into metadata and retrieval hints.

## 4.2 Response metadata (observability)

Query responses include retrieval fields such as:
- `retrieval_mode`
- `pageindex_selected_docs`
- `pageindex_selected_sections`
- pageindex debug details (reason, counts, selected scope)
- `citation_retrieval` (per assistant turn: maps each `citation_id` to matched evidence chunks and an optional document detail path; see `docs/pageindex_core_rag_integration.md` § Internal mechanics)

## 5) Deterministic Query Router (Special Workflows)

Before generic RAG retrieval, high-specificity queries can route to dedicated workflows:

- list docs + descriptions
- full-doc summarize
- full-doc rewrite
- document comparison

For summarize/rewrite routes, full document context is assembled for selected docs (bounded payload), then passed downstream with explicit instructions.

## 6) Plan/Retrieve/Answer Orchestration

- Core service now supports single retrieval pass orchestration using:
  - plan
  - retrieve
  - answer from existing plan+bundle (`answer_from_plan_bundle`)
- This avoids redundant repeated retrieval work in the request path.

## 7) Persistence and Multi-Instance Behavior

Primary durability for the new core path:

- PostgreSQL:
  - `core_documents`
  - `core_ingestion_jobs`
  - `core_query_traces`
  - `core_retrieval_artifacts`
  - `core_notifications`
- Redis:
  - ingestion queue
  - dead-letter queue

Readiness checks expose dependency health (`/api/health/ready`) for:
- core postgres store
- redis ingestion queue
- trust store
- notification store

## 8) Health, Readiness, and Operations

- `GET /api/health/live`: liveness
- `GET /api/health`: service health summary
- `GET /api/health/ready`: dependency readiness breakdown

Versioned migrations:
- `scripts/migrations/0001_core_rag_foundation.sql`
- `scripts/migrations/0002_core_rag_ops_indexes.sql`
- runner: `scripts/run_migrations.py`

## 9) Current Limits and Roadmap Notes

- PageIndex implementation is deterministic local integration; the external `PageIndex/` directory remains a reference source for further enhancement.
- OCR quality depends on deployed OCR engine and language packs.
- For strict production, keep async ingestion, migrations, readiness checks, and worker deployment mandatory.

See also:
- `docs/pageindex_core_rag_integration.md`
- `docs/core_rag_deployment_smoke_checklist.md`
- `docs/local_end_to_end_runbook.md`
