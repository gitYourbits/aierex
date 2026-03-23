# PageIndex-Enhanced Core RAG Integration

> Current implementation details have evolved beyond this initial contract.
> Read `docs/core_rag_current.md` first for the latest end-to-end behavior,
> then use this document as focused PageIndex integration notes.

This document defines the implementation contract for integrating PageIndex-style
reasoning into Expertease core RAG only (no product-wide scope changes).

## Scope

- In scope:
  - Smart Knowledge Base enhancements for PageIndex artifacts.
  - Retrieval Engine two-stage selection for long documents.
  - Core query flow metadata and feature-flagged routing.
- Out of scope:
  - Auth, UI/UX, dashboard, community surface redesign.
  - Non-core platform workflow changes.

## Feature Flag

- Env var: `EXPERTEASE_PAGEINDEX_RETRIEVAL_MODE`
- Values:
  - `off` (default): baseline behavior.
  - `hybrid`: two-stage PageIndex-assisted doc/section selection plus existing retrieval engine.
  - `pageindex`: reserved for future stronger replacement mode, currently behaves like `hybrid`.

## Two-Stage Retrieval Contract

### Stage 1: Document Selection

Goal: choose best candidate docs for the query by reasoning over a doc catalog
containing each document's summary + description concatenated text.

Input:
- `query_text: str`
- `kb_ids: List[str]`
- `runtime.documents[kb_id][*].pageindex.catalog_text`

Output:
- `selected_docs: List[str]` (doc IDs)

### Stage 2: In-Document Section Selection

Goal: select most relevant sections from Stage-1 docs for context hints.

Input:
- `query_text: str`
- `selected_docs: List[str]`
- `runtime.documents[kb_id][*].pageindex.sections[*]`

Output:
- `selected_sections: List[Dict]` with:
  - `doc_id`
  - `node_id`
  - `title`
  - `summary`
  - `start_index`
  - `end_index`
  - `score`

## Data Contracts

### Uploaded Document Payload Extension

`/api/knowledgebases/{kb_id}/documents` now stores:
- `pageindex`: artifact object
  - `version`
  - `adapter`
  - `generated_at`
  - `doc_summary`
  - `doc_description`
  - `catalog_text`
  - `tree`
  - `sections`

### Query Metadata Extension

`QueryRequest.metadata.pageindex`:
- `mode`
- `selected_docs`
- `selected_sections`

### Query Response Metadata Extension

`/api/query/ask` response metadata includes:
- `retrieval_mode`
- `pageindex_selected_docs`
- `pageindex_selected_sections`

## Component Replacement Matrix

- Smart KB: keep existing representations, add PageIndex artifact layer.
- Retrieval Engine: hybridize with two-stage doc/section selection.
- Knowledge Graph: keep current conflict/supersession/trust checks.
- Query Understanding: keep current parser; pass PageIndex hints in plan metadata.
- Memory: keep existing model, can persist selected paths for follow-up.
- Analysis Orchestrator: unchanged.
- Brain/Policy: unchanged.

## Phased Prototype Path

1) Feature-flagged hybrid retrieval (implemented).
2) Compare baseline vs hybrid on long-document benchmark.
3) If quality improves and trust/policy behavior is stable, raise hybrid coverage.
4) Consider experimental KG replacement branch only after hybrid passes gates.

## Benchmark and Go/No-Go Gates

Run A/B (baseline `off` vs hybrid `hybrid`) and require:

- Accuracy: statistically significant gain on long-doc QA set.
- Faithfulness: citation/page-span alignment non-regression.
- Contradiction handling: no degradation in conflict-aware output behavior.
- Latency/Cost: acceptable p50/p95 and per-query spend.

Minimum promotion criteria:
- Quality up, or quality neutral with better faithfulness.
- No trust/policy regression.
- Operational latency/cost within agreed budget.

