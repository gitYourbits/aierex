# Remaining Plan (Living)

This document tracks the remaining work to complete Expertease as a
production‑grade Knowledge‑Executing Platform. Update it as milestones are
completed or priorities change.

## Phase 5 — Community & Trust

Goal: operationalize validation, trust, and drift.

Deliverables
- Thread model: create/tag/merge/lock/close. (done)
- Reputation system: user scores (accepted/rejected). (done)
- Trust graph propagation rules. (done)
- Validation workflows and dispute resolution. (done)
- Drift detection based on contested threads. (done)

Acceptance criteria
- Answers reference community threads when relevant. (done)
- Trust scores influence retrieval and policy gates. (done)
- Drift flags trigger contested responses. (done)

## Phase 6 — Production Data Layer

Goal: replace in‑memory stores with scalable persistence.

Deliverables
- Vector DB adapter (Qdrant/Pinecone/Weaviate). (stub + qdrant partial impl)
- Qdrant integration test (skippable). (added)
- Graph DB adapter (Neo4j/RedisGraph). (basic impl added)
- Metadata store (Postgres). (basic impl added)
- Metadata store (SQLite). (local impl added)
- Tenant-aware metadata storage approach documented in adapter stub.
- Background ingestion jobs with retries/batching. (scaffolded + CLI + tenant metadata)
- Snapshot/restore for all stores.
- Adapter configuration via env vars. (done)
- Production pipeline builder stub. (done)
- Tenant-scoped retrieval filtering. (done)
- Tenant guard in API service layer. (done)
- Tenant guard on ingestion. (done)
- Embedder interface + stub. (done)
- Configurable embedder selection. (local embedder defaulted)
- Environment variable documentation. (done)

Acceptance criteria
- End‑to‑end ingestion + retrieval at scale.
- No in‑memory dependency in production mode.
- Latency and throughput SLAs met.

## Phase 7 — Query Understanding Engine

Goal: upgrade query planning beyond heuristics.

Deliverables
- Deterministic parser for intent + constraints. (done)
- Constraint expansion for level/opposing views. (done)
- Step-by-step response formatting. (done)
- Dependency graph construction for multi‑part queries. (improved)
- Scope resolution by KB/author/time constraints. (done)
- Plan cache invalidation policies. (done)

Acceptance criteria
- SQP is stable, cached, and testable.
- Plan reuse reduces latency measurably.

## Phase 8 — Retrieval Orchestration

Goal: increase precision and reduce hallucinations.

Deliverables
- Hybrid ranking: graph traversal + vector recall + trust biasing. (in progress)
- Evidence bundle scoring and conflict clustering. (done)
- Temporal supersession handling and recency weighting. (done)
- Novelty detection to avoid redundancy. (done)

Acceptance criteria
- Answer quality improves on benchmark set.
- Contradiction handling yields comparisons when needed.

## Phase 9 — Analysis + Brain Policy

Goal: formalize control logic outside the LLM.

Deliverables
- Policy engine per‑tenant thresholds. (done)
- Adaptive behavior (tone, depth, certainty). (done)
- Human‑in‑the‑loop routing rules. (done)
- Subconscious intent detection (LLM‑assisted). (done: hook + deterministic fallback)

Acceptance criteria
- Predictable behavior across intents.
- Escalations triggered under defined conditions.

## Phase 10 — API & Enterprise Readiness

Goal: productize RAG‑as‑API.

Deliverables
- Auth, rate limits, tenant isolation.
- Usage metering and billing hooks.
- Webhooks for validation + drift events.
- SDKs (Python/TS).
- Companies/startups API-as-a-service docs hub (Phase 2 contracts + quickstarts). (in progress)

Acceptance criteria
- Multi‑tenant API passes security review.
- Usage metering validated.

## Phase 11 — UI & Product Layer

Goal: build the platform experience.

Deliverables
- Expert KB creation and management UI. (UI delivered + backend integration wired)
- Community threads + moderation tools. (UI delivered + backend integration wired)
- Trust dashboards (author/KB/user). (UI delivered + backend integration wired)
- Admin tools for disputes and drift. (UI delivered + backend integration wired)

Acceptance criteria
- Full user journey works end‑to‑end. (in progress: automated smoke checks passing)
- Experts can publish and monetize.

## Phase 12 — Testing & Evaluation

Goal: ship safely.

Deliverables
- Retrieval accuracy benchmarks.
- Load tests for ingestion/query.
- Regression tests for drift and conflict handling.
- Red‑team safety tests.

Acceptance criteria
- Meets performance and safety targets.
- No critical regressions.
