# PageIndex-Enhanced Core RAG Integration

> Current implementation details have evolved beyond this initial contract.
> Read `docs/core_rag_current.md` first for the latest end-to-end behavior,
> then use this document as focused PageIndex integration notes.

This document defines the implementation contract for integrating PageIndex-style
reasoning into Xpert core RAG only (no product-wide scope changes).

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

## Internal mechanics (how relevance is decided)

End-to-end, PageIndex does **not** replace the core retriever; it **narrows** which documents and which in-document **sections** are most likely to contain an answer, then the existing core stack still performs retrieval over the scoped KB substrate.

1. **Catalog signal (Stage 1)**  
   For each document under the resolved KB scope, the system uses PageIndex artifacts (`catalog_text`, summary/description) as a compact proxy for the full file. Stage 1 scores/ranks documents against the **query text** (after scope tags such as `[kb: …]` / `[doc: …]` are present). The goal is recall-friendly **doc-level** routing: pick a small set of candidate `doc_id`s before touching large extracted bodies.

2. **Section signal (Stage 2)**  
   For each Stage-1 winner, the engine inspects PageIndex **sections** (titles, summaries, optional spans). Sections are scored against the same query. The output is an ordered list of `{ doc_id, node_id, title, summary, start_index, end_index, score }` — discrete “where to read” hints, not the final answer text.

3. **Hint injection into the core query**  
   Selected sections are merged into `QueryRequest.metadata.pageindex` and corresponding **hints are appended to the textual query** passed into planning/retrieval (`_inject_pageindex_hints`). That keeps the planner, cache key, and retriever aligned on the same scoped story: “prefer material related to these spans.”

4. **What the retriever actually returns**  
   The core retrieval engine still returns an **evidence bundle** (atoms/chunks with `source` / `source_ref` strings, typically embedding `kb:` and `doc:` markers). Multiple documents can contribute evidence in one turn whenever Stage 1 selected multiple docs or the query scope spans several files.

5. **Citations vs chunks (transparency)**  
   Orchestrator citations are **source-level** strings (often one row per distinct source). For each displayed citation id `c-N`, the API builds `metadata.citation_retrieval.by_citation_id[c-N]` by **matching** bundle evidence items to that citation’s raw source string (`_evidence_matches_citation_raw`). That gives users chunk-level text for validation without writing retrieval dumps into rolling memory.

For the full pipeline narrative (ingestion, flags, router), see `docs/core_rag_current.md`.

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
- `citation_retrieval` (per-turn map from `citation_id` → retrieved chunks + optional `document_detail_path`; not merged into chat memory)

## Component Replacement Matrix

- Smart KB: keep existing representations, add PageIndex artifact layer.
- Retrieval Engine: hybridize with two-stage doc/section selection.
- Knowledge Graph: keep current conflict/supersession/trust checks.
- Query Understanding: keep current parser; pass PageIndex hints in plan metadata.
- Memory: keep existing model, can persist selected paths for follow-up.
- Analysis Orchestrator: extended only for **deterministic query-router** synthesis routes (rewrite/summarize/compare) and conflict policy; PageIndex remains a retrieval hint layer.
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

