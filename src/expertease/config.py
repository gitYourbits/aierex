from __future__ import annotations

from dataclasses import dataclass
import os
from typing import Optional


@dataclass(frozen=True)
class AdapterConfig:
    qdrant_url: Optional[str] = None
    qdrant_collection: Optional[str] = None
    neo4j_uri: Optional[str] = None
    neo4j_user: Optional[str] = None
    neo4j_password: Optional[str] = None
    postgres_dsn: Optional[str] = None
    sqlite_path: Optional[str] = None
    openai_api_key: Optional[str] = None
    openai_embed_model: Optional[str] = None
    local_embed_model: Optional[str] = None
    local_embed_default: Optional[str] = "all-MiniLM-L6-v2"
    redis_url: Optional[str] = None
    redis_jobs_key: Optional[str] = "expertease:jobs:ingestion"
    redis_jobs_dlq_key: Optional[str] = "expertease:jobs:ingestion:dlq"
    ocr_provider: Optional[str] = "local_ocr"
    ocr_endpoint: Optional[str] = None
    ocr_api_key: Optional[str] = None


def load_adapter_config() -> AdapterConfig:
    return AdapterConfig(
        qdrant_url=os.getenv("EXPERTEASE_QDRANT_URL"),
        qdrant_collection=os.getenv("EXPERTEASE_QDRANT_COLLECTION"),
        neo4j_uri=os.getenv("EXPERTEASE_NEO4J_URI"),
        neo4j_user=os.getenv("EXPERTEASE_NEO4J_USER"),
        neo4j_password=os.getenv("EXPERTEASE_NEO4J_PASSWORD"),
        postgres_dsn=os.getenv("EXPERTEASE_POSTGRES_DSN"),
        sqlite_path=os.getenv("EXPERTEASE_SQLITE_PATH"),
        openai_api_key=os.getenv("EXPERTEASE_OPENAI_API_KEY"),
        openai_embed_model=os.getenv("EXPERTEASE_OPENAI_EMBED_MODEL"),
        local_embed_model=os.getenv("EXPERTEASE_LOCAL_EMBED_MODEL"),
        local_embed_default=os.getenv("EXPERTEASE_LOCAL_EMBED_DEFAULT", "all-MiniLM-L6-v2"),
        redis_url=os.getenv("EXPERTEASE_REDIS_URL"),
        redis_jobs_key=os.getenv("EXPERTEASE_REDIS_JOBS_KEY", "expertease:jobs:ingestion"),
        redis_jobs_dlq_key=os.getenv("EXPERTEASE_REDIS_JOBS_DLQ_KEY", "expertease:jobs:ingestion:dlq"),
        ocr_provider=os.getenv("EXPERTEASE_OCR_PROVIDER", "local_ocr"),
        ocr_endpoint=os.getenv("EXPERTEASE_OCR_ENDPOINT"),
        ocr_api_key=os.getenv("EXPERTEASE_OCR_API_KEY"),
    )
