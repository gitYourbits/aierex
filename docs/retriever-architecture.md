# Core RAG retriever architecture

This document describes how ExpertEase’s **core** retrieval path combines **PageIndex-style routing**, **dense vector search**, and **full paragraph spans**, and how those pieces stay deterministic and observable.

## End-to-end flow (ask → answer)

1. **Query refinement (stateless LLM)**  
   For `assistant_mode` `core-rag`, the current user message is sent—together with the **last user message** and **last assistant reply** from the chat—to a small planner that outputs a JSON `refined_query`. **Default:** runs when an OpenAI API key is configured; set `EXPERTEASE_ENABLE_QUERY_REFINEMENT=false` to turn off.  
   That string **replaces the raw user prefix** of the retrieval text (tone/router suffixes such as “opposing views” are preserved).  
   Nothing is persisted; the refined string is only forwarded into later stages.  
   Implementation: `expertease/core/query_refinement.py`, wired in `web_api.ask`.

2. **Scoped KB/doc markers**  
   The pipeline appends `[kb: …]` and `[doc: …]` markers so `DeterministicQueryParser` can populate `plan.scope` for tenant/KB/doc filtering.

3. **Memory in retrieval vs synthesis**  
   Neither **per-chat rolling memory** nor **cross-chat snapshot** text is appended to the retrieval query. Both are supplied only at **final inference** (`_build_chat_context_block` → optional LLM synthesis) so lexical/PageIndex/vector search stay anchored to the current message and KB scope. Cross-chat snapshot is still **built** when detectors fire (with agentic memory on) so it exists for that synthesis step.

4. **PageIndex stage 1 — document shortlist**  
   For each document in scope, token overlap is computed between the query and the document **catalog text** (title + doc summary/description from the PageIndex artifact).  
   Top documents become the doc scope when the user did not pin specific docs.  
   Implementation: `_pageindex_stage1_rank_docs` in `web_api.py`.

5. **PageIndex stage 2 — section shortlist**  
   For each shortlisted document, sections (paragraph-sized) are scored by token overlap on **title + summary + a prefix of `span_text`**.  
   Selected sections carry `doc_id`, `kb_id`, `node_id`, `summary`, and **`span_text`** (full paragraph body, capped at ingest).  
   Implementation: `_pageindex_stage2_select_sections`, artifacts from `PageIndexAdapter.build_artifact`.

6. **Deterministic query router (special intents)**  
   After PageIndex pre-selection, `DeterministicQueryRouter` classifies intents (list docs, full-doc summarize/rewrite, compare, default RAG, memory-first rethink). It uses the **same refined query string** as retrieval. For `default_rag`, `memory_plus_retrieve`, and `doc_compare`, router **selected doc ids** are merged into scope, and **selected sections** are merged with the web PageIndex section list; each section is **hydrated** with `span_text` and `kb_id` from the runtime document artifact when missing.

7. **Plan + vector retrieval**  
   `QueryRequest.text` (refined query + markers + optional cross-chat addon + pageindex hint tail) is planned by `SimpleQueryEngine` / `DeterministicQueryParser`.  
   `PlanDrivenRetrieval` in `impl/simple.py`:
   - Runs **vector search** on the embedded query (`InMemoryVectorIndex` or Qdrant when configured).
   - Applies scope filters (KB, doc, tenant, author).
   - Dedupes and novelty-filters vector hits.

8. **Hybrid merge — PageIndex spans**  
   For each selected section that has **`span_text`**, the retriever synthesizes additional `Evidence` rows with ids `pageindex-span:{kb}:{doc}:{node}` and high base score.  
   Vector chunks whose text is already **contained in** a span (or share a large prefix) are dropped to avoid redundancy.  
   The combined list is ranked with `_rank_hybrid` (vector + trust + graph neighbor boost + **PageIndex hint overlap** on title/summary/span prefix).  
   Environment: `EXPERTEASE_PAGEINDEX_SPAN_MAX_CHARS` (default `12000`) caps each injected span in the bundle.

9. **Analysis / policy / synthesis**  
   Core analysis consumes the `EvidenceBundle`.  
   Final user-facing wording may be rewritten by `_synthesize_with_openai`, which receives a **rich context block** including per-chat memory and explicit previous turn (see below).

## Why hybrid (vector + PageIndex spans)?

- **Vector** finds semantically related chunks even when keywords don’t match section titles.  
- **PageIndex stages** cheaply narrow to the right documents and sections when the query is lexical or entity-heavy.  
- **`span_text`** ensures verbatim and “full paragraph” needs are met: the model sees **actual source text**, not only short section summaries used for routing.

## Determinism

- PageIndex artifacts and section boundaries are produced **deterministically** from `extracted_text` in `PageIndexAdapter` (paragraph split + summarization).  
- Stage 1/2 ranking uses fixed tokenization and sort order.  
- Vector order depends on the embedder and index; merge rules (span injection, substring dedupe) are fixed and code-defined.  
- **Query refinement** defaults on when an API key is present (`EXPERTEASE_ENABLE_QUERY_REFINEMENT=false` to disable). **Synthesis** remains gated by `EXPERTEASE_ENABLE_LLM_SYNTHESIS` and a key; when off, the core answer is returned without the final rewrite.

## Observability

- **Structured log** (INFO) on each successful core ask: `query_id`, `query_router_route`, `memory_route`, `confidence`, `evidence_count`, `evidence_char_total`, `evidence_ids` (truncated list).  
- **Postgres artifact** `record_retrieval_artifact.stats` stores the same identifiers for offline debugging (alongside `retrieval_mode` and `confidence`).  
- **Response metadata** includes `query_refinement`, `pageindex_debug`, and LLM context stats (`llm_context_per_chat_memory_chars`, etc.).

## Related docs

- `docs/pageindex_core_rag_integration.md` — UI/feature-level PageIndex notes.  
- `docs/env.md` — flags such as `EXPERTEASE_PAGEINDEX_RETRIEVAL_MODE`, `EXPERTEASE_ENABLE_QUERY_REFINEMENT`, `EXPERTEASE_ENABLE_LLM_SYNTHESIS`.
