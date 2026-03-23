from __future__ import annotations

from expertease.adapters import (
    PostgresCoreStore,
    LocalSentenceTransformerEmbedder,
    Neo4jGraphIndex,
    OpenAIEmbedder,
    PostgresMetadataStore,
    QdrantVectorIndex,
    RedisJobQueue,
    SqliteMetadataStore,
)
from expertease.config import AdapterConfig
from expertease.core.embedder import Embedder, SimpleHashEmbedder
from expertease.core.indices import GraphIndex, VectorIndex
from expertease.core.metadata_store import MetadataStore
from expertease.impl.simple import (
    AdvancedIngestionPipeline,
    HeuristicDistiller,
    IndexedKnowledgeBase,
    PlanDrivenRetrieval,
    SimpleAnalysis,
    SimpleBrain,
    SimpleCommunity,
    SimpleFeedbackRefiner,
    SimplePlanCache,
    SimpleQueryEngine,
)
from expertease.pipeline import DefaultPipeline


def build_vector_index(config: AdapterConfig) -> VectorIndex:
    if config.qdrant_url and config.qdrant_collection:
        return QdrantVectorIndex(config.qdrant_url, config.qdrant_collection)
    raise NotImplementedError("No vector adapter configured.")


def build_graph_index(config: AdapterConfig) -> GraphIndex:
    if config.neo4j_uri and config.neo4j_user and config.neo4j_password:
        return Neo4jGraphIndex(config.neo4j_uri, config.neo4j_user, config.neo4j_password)
    raise NotImplementedError("No graph adapter configured.")


def build_metadata_store(config: AdapterConfig) -> MetadataStore:
    if config.postgres_dsn:
        return PostgresMetadataStore(config.postgres_dsn)
    if config.sqlite_path:
        return SqliteMetadataStore(config.sqlite_path)
    raise NotImplementedError("No metadata adapter configured.")


def build_embedder(config: AdapterConfig) -> Embedder:
    if config.openai_api_key and config.openai_embed_model:
        return OpenAIEmbedder(config.openai_api_key, config.openai_embed_model)
    model = config.local_embed_model or config.local_embed_default
    if model:
        return LocalSentenceTransformerEmbedder(model)
    return SimpleHashEmbedder()


def build_production_pipeline(config: AdapterConfig) -> DefaultPipeline:
    vector_index = build_vector_index(config)
    graph_index = build_graph_index(config)
    metadata_store = build_metadata_store(config)
    embedder = build_embedder(config)
    kb = IndexedKnowledgeBase(
        vector_index=vector_index,
        graph_index=graph_index,
        metadata_store=metadata_store,
    )
    if isinstance(kb.ingestion, AdvancedIngestionPipeline) and isinstance(
        kb.ingestion.distiller, HeuristicDistiller
    ):
        kb.ingestion.distiller.embedder = embedder
    refiner = SimpleFeedbackRefiner(kb=kb)
    return DefaultPipeline(
        query_engine=SimpleQueryEngine(cache=SimplePlanCache(), refiner=refiner, embedder=embedder),
        retrieval_engine=PlanDrivenRetrieval(kb=kb),
        analysis_engine=SimpleAnalysis(),
        brain=SimpleBrain(),
        community=SimpleCommunity(),
    )


def build_core_store(config: AdapterConfig) -> PostgresCoreStore:
    if not config.postgres_dsn:
        raise NotImplementedError("EXPERTEASE_POSTGRES_DSN is required for core store.")
    return PostgresCoreStore(config.postgres_dsn)


def build_ingestion_queue(config: AdapterConfig) -> RedisJobQueue:
    if not config.redis_url:
        raise NotImplementedError("EXPERTEASE_REDIS_URL is required for ingestion queue.")
    return RedisJobQueue(
        config.redis_url,
        queue_key=config.redis_jobs_key or "expertease:jobs:ingestion",
        dlq_key=config.redis_jobs_dlq_key or "expertease:jobs:ingestion:dlq",
    )
