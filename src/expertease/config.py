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
    openai_api_key: Optional[str] = None
    openai_embed_model: Optional[str] = None
    local_embed_model: Optional[str] = None


def load_adapter_config() -> AdapterConfig:
    return AdapterConfig(
        qdrant_url=os.getenv("EXPERTEASE_QDRANT_URL"),
        qdrant_collection=os.getenv("EXPERTEASE_QDRANT_COLLECTION"),
        neo4j_uri=os.getenv("EXPERTEASE_NEO4J_URI"),
        neo4j_user=os.getenv("EXPERTEASE_NEO4J_USER"),
        neo4j_password=os.getenv("EXPERTEASE_NEO4J_PASSWORD"),
        postgres_dsn=os.getenv("EXPERTEASE_POSTGRES_DSN"),
        openai_api_key=os.getenv("EXPERTEASE_OPENAI_API_KEY"),
        openai_embed_model=os.getenv("EXPERTEASE_OPENAI_EMBED_MODEL"),
        local_embed_model=os.getenv("EXPERTEASE_LOCAL_EMBED_MODEL"),
    )
