"""
Canonical construction of the in-process **indexed core-RAG stack** (knowledge base + pipeline).

This module is the single place that wires ``IndexedKnowledgeBase`` with
``build_indexed_pipeline`` and the standard in-memory collaborators. The HTTP API,
async ingestion workers, and CLI all call :func:`create_indexed_core_rag_stack` so
distillation, graph/category wiring, and query engines cannot drift between entrypoints.

Deployment model
----------------
Each OS process holds its **own** stack instance. That is intentional and scales
horizontally: API replicas and worker replicas do not share RAM. Durable document text
lives in Postgres; the API hydrates its KB from there when serving queries. Worker
processes run ingest to advance jobs, update job/document rows, and (ephemerally)
exercise the same pipeline code path as sync ingest—without loading web session state
or persisting the monolithic ``WebApiState`` file from a worker.
"""

from __future__ import annotations

from dataclasses import dataclass

from expertease.impl import (
    IndexedKnowledgeBase,
    InMemoryCommunityStore,
    InMemoryMetadataStore,
    InMemoryThreadIndex,
    InMemoryTrustGraph,
    build_indexed_pipeline,
)
from expertease.pipeline import DefaultPipeline


@dataclass(frozen=True)
class IndexedCoreRagStack:
    """Immutable bundle: one KB + pipeline + in-memory stores used to build that pipeline."""

    kb: IndexedKnowledgeBase
    pipeline: DefaultPipeline
    thread_index: InMemoryThreadIndex
    trust_graph: InMemoryTrustGraph
    community_store: InMemoryCommunityStore
    metadata_store: InMemoryMetadataStore


def create_indexed_core_rag_stack() -> IndexedCoreRagStack:
    """Build the standard indexed stack (same wiring as production API core)."""
    kb = IndexedKnowledgeBase()
    thread_index = InMemoryThreadIndex()
    trust_graph = InMemoryTrustGraph()
    community_store = InMemoryCommunityStore()
    metadata_store = InMemoryMetadataStore()
    pipeline = build_indexed_pipeline(
        kb=kb,
        thread_index=thread_index,
        trust_graph=trust_graph,
        community_store=community_store,
        metadata_store=metadata_store,
    )
    return IndexedCoreRagStack(
        kb=kb,
        pipeline=pipeline,
        thread_index=thread_index,
        trust_graph=trust_graph,
        community_store=community_store,
        metadata_store=metadata_store,
    )
