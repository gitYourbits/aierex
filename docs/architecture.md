# Architecture Overview

This document captures the initial modular architecture for Expertease. The
system is designed as a **knowledge-executing platform** with a bounded,
deterministic core and optional LLM synthesis.

## Reliability-first principle

Response accuracy and reasoning quality are the most critical system goals for
production reliability. Every major component is designed to protect this:

- Query handling is deterministic-first and plan-driven, so retrieval is scoped
  before synthesis.
- Retrieval returns evidence bundles with explicit provenance and contradiction
  signals, not opaque chunk dumps.
- Policy/analysis layers gate outcomes by confidence and risk, choosing
  `answer`, `clarify`, `defer`, or `escalate` when evidence is weak/conflicted.
- Community trust/validation feedback is used to improve confidence calibration
  and reduce repeated failure modes.
- Evaluation gates (accuracy benchmarks, regression packs, and safety tests)
  are release blockers, not optional checks.

## Core components

1. **Smart Knowledge Base (KB)**
   - Precomputed semantic substrate, not storage.
   - Multi-representation indices: vector, graph, category, temporal.
   - KB memory for derived knowledge and contradictions.
   - Ingestion pipeline for semantic distillation and precomputation.

2. **Memory System**
   - KB memory (system-level).
   - User memory (preferences, expertise, trust).
   - Session memory (active reasoning state).
   - Feedback memory (explicit/implicit signals).
   - Explicit layered memory namespaces with independent retention policy:
     `user`, `session`, `kb`, `feedback`.

3. **Query Understanding Engine**
   - Deterministic-first parsing into a Structured Query Plan (SQP).
   - Intent classification, decomposition, scope resolution.
   - Cached plans with feedback-aware refinement.
   - Productized intent router API for top-bar dual mode (`search` vs `question`).

4. **Retrieval Engine**
   - Plan-driven retrieval (graph -> vector -> memory).
   - Evidence bundles and confidence signals.
   - Contradiction and novelty checks.
   - Co-retrieval tracking for composite concept formation in KB memory evolution.

<!-- ## Modules (initial)

- `core/ingestion.py` distillation and ingestion interfaces.
- `core/indices.py` vector/graph/category/temporal index interfaces.
- `core/planning.py` plan cache and feedback refiners.
- `core/store.py` knowledge atom store abstraction.
- `core/policy.py` response policy thresholds.
- `core/community_graph.py` trust graph and thread index interfaces.
- `impl/simple.py` in-memory adapters and heuristic ingestion for local prototyping.
- `api.py` minimal service layer (ingest/plan/retrieve/answer).
- Persistence hooks are defined on indices and stores for future adapters.
- `serialization.py` provides API-safe output structures.
- `cli.py` demo CLI for ingestion and querying.
- `storage.py` saves/loads indices and atom store snapshots.
- Community graph persistence is supported via thread/trust snapshots.
- `community_store` snapshots include threads and validation records.
- `metadata_store` persists document/atom/author metadata.
- `adapters/` will hold production DB adapters (e.g., Postgres).
- `jobs.py` provides ingestion job queue scaffolding.
- `job_handlers.py` provides ingestion job handlers.
- `config.py` centralizes adapter configuration via env vars.
- `factory.py` builds adapter instances from config.
- `embedder.py` defines embedding interface and a deterministic stub.
- `adapters/openai_embedder.py` placeholder for production embeddings.
- `adapters/local_embedder.py` local sentence-transformers embedder.
- `adapters/sqlite_metadata.py` local SQLite metadata adapter. -->

5. **Analysis Orchestrator**
   - Evidence scoring, conflict detection, confidence estimation.
   - Decide: answer, clarify, defer, or escalate to community.

6. **Brain (Policy + Behavioral Layer)**
   - Adapt tone, depth, and assertiveness.
   - Detect subconscious intent.
   - Human-in-the-loop routing and attribution.
   - Bounded LLM synthesis (optional) runs only after deterministic retrieval and never bypasses policy gates.
   - Chat-context assembler feeds bounded continuity context (recent turns + inter-chat snapshots + layered memory summary) under strict token budget.

7. **Community & Validation**
   - Threads tied to KB concepts.
   - Reputation-weighted feedback.
   - Trust graph updates and drift detection.

## Pipeline (macro)

Ingestion -> Smart KB
User Query -> Query Understanding -> SQP
-> Plan-Driven Retrieval -> Analysis Orchestrator
-> Brain/Policy -> Response + Feedback
-> Memory + KB refinement

## Production Alignment Update

- Semantic distillation now emits richer semantic units (`claim`, `constraint`, `procedure`, `evidence`) in addition to base atoms.
- Memory separation is formalized with independent namespaces and retention behavior for user/session/KB/feedback.
- Top-bar intent router is productized via backend API and frontend routing behavior.
- KB memory evolution tracks co-retrieval pairs, derives composite concepts, and records drift lifecycle events.
- OpenAI integration is implemented as a bounded synthesis layer for final answer wording only; deterministic retrieval remains the source of truth.

## Trust And Reputation Mechanics (Plain Language)

- **Author workspace model:** the legacy `tenant` term maps to an internal author-owned workspace/subscription entity. It is not meant to be a reader access wall for published knowledge.
- **Public reader access:** published KBs and their linked discussions are discoverable and queryable platform-wide by readers; owner actions such as document management, ingestion, and moderation remain private to the owning author workspace.
- **Subscription-aware ranking:** reader personalization boosts subscribed authors/workspaces and prior interaction history, but never removes public KB access.
- **Workspace-scoped trust attribution:** trust/reputation is still attributed to the owning author workspace for analytics and governance, even when readers from elsewhere query or discuss that published knowledge.
- **Reputation source:** user reputation comes from validation outcomes (accepted/rejected contributions), not random scoring.
- **Trust projections:** dashboard rows are read models derived from persisted events and domain state for fast UI reads.
- **Drift alerts:** raised when contradictory or contested signals are persisted; no synthetic auto-created alerts/disputes in strict mode.
- **Community loop:** threads + validations feed back into trust signals, which then influence confidence and escalation behavior.
