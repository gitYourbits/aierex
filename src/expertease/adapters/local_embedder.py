from __future__ import annotations

from typing import List

from expertease.core.embedder import Embedder

try:
    from sentence_transformers import SentenceTransformer
except ImportError:  # pragma: no cover - optional dependency
    SentenceTransformer = None


class LocalSentenceTransformerEmbedder(Embedder):
    """Local embedder using sentence-transformers."""

    def __init__(self, model_name: str) -> None:
        if SentenceTransformer is None:
            raise ImportError("sentence-transformers is required for LocalSentenceTransformerEmbedder.")
        self._model = SentenceTransformer(model_name)

    def embed(self, text: str) -> List[float]:
        values = self._model.encode([text])[0]
        return [float(x) for x in values]
