from __future__ import annotations

import uuid
from typing import Iterable, List, Optional

from expertease.core.indices import VectorIndex
from expertease.core.models import Evidence, KnowledgeAtom, Query

try:
    from qdrant_client import QdrantClient
    from qdrant_client.http import models as qdrant_models
except ImportError:  # pragma: no cover - optional dependency
    QdrantClient = None
    qdrant_models = None


class QdrantVectorIndex(VectorIndex):
    """Qdrant-backed vector search adapter (requires qdrant-client)."""

    def __init__(self, url: str, collection: str, *, vector_size: Optional[int] = None) -> None:
        if QdrantClient is None:
            raise ImportError("qdrant-client is required for QdrantVectorIndex.")
        self._url = url
        self._collection = collection
        self._vector_size = vector_size
        self._client = QdrantClient(url=self._url)

    def add(self, atoms: Iterable[KnowledgeAtom]) -> None:
        points = []
        for atom in atoms:
            if not atom.embedding:
                raise ValueError("KnowledgeAtom.embedding is required for Qdrant indexing.")
            if self._vector_size is None:
                self._vector_size = len(atom.embedding)
            points.append(
                qdrant_models.PointStruct(
                    id=self._point_id(atom.atom_id),
                    vector=atom.embedding,
                    payload={
                        "atom_id": atom.atom_id,
                        "text": atom.text,
                        "source": atom.source,
                        "kind": atom.kind,
                        "metadata": atom.metadata,
                    },
                )
            )
        if points:
            self._ensure_collection(self._vector_size)
            self._client.upsert(collection_name=self._collection, points=points)

    def search(self, query: Query, *, limit: int = 8) -> List[Evidence]:
        embedding = query.metadata.get("embedding")
        if not embedding:
            raise ValueError("Query.metadata['embedding'] is required for Qdrant search.")
        self._ensure_collection(len(embedding))
        if hasattr(self._client, "search"):
            results = self._client.search(
                collection_name=self._collection,
                query_vector=embedding,
                limit=limit,
            )
        else:
            queried = self._client.query_points(
                collection_name=self._collection,
                query=embedding,
                limit=limit,
            )
            results = list(getattr(queried, "points", []))
        evidence = []
        for item in results:
            payload = item.payload or {}
            evidence.append(
                Evidence(
                    evidence_id=str(payload.get("atom_id", item.id)),
                    content=str(payload.get("text", "")),
                    source=str(payload.get("source", "qdrant")),
                    score=float(item.score),
                    metadata=payload,
                )
            )
        return evidence

    def save(self, path: str) -> None:
        raise NotImplementedError("QdrantVectorIndex is managed by Qdrant.")

    def load(self, path: str) -> None:
        raise NotImplementedError("QdrantVectorIndex is managed by Qdrant.")

    def _ensure_collection(self, vector_size: int) -> None:
        if qdrant_models is None:
            raise ImportError("qdrant-client is required for QdrantVectorIndex.")
        try:
            self._client.get_collection(self._collection)
        except Exception:
            self._client.create_collection(
                collection_name=self._collection,
                vectors_config=qdrant_models.VectorParams(
                    size=vector_size,
                    distance=qdrant_models.Distance.COSINE,
                ),
            )

    @staticmethod
    def _point_id(atom_id: str) -> str:
        return str(uuid.uuid5(uuid.NAMESPACE_DNS, f"expertease:{atom_id}"))
