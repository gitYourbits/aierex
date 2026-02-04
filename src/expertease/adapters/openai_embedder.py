from __future__ import annotations

from typing import List

from expertease.core.embedder import Embedder


class OpenAIEmbedder(Embedder):
    """Placeholder adapter for OpenAI embeddings."""

    def __init__(self, api_key: str, model: str) -> None:
        self._api_key = api_key
        self._model = model
        raise NotImplementedError("OpenAIEmbedder requires a real implementation.")

    def embed(self, text: str) -> List[float]:
        raise NotImplementedError
