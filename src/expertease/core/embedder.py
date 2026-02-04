from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
import hashlib
from typing import List


class Embedder(ABC):
    """Produces embeddings for text."""

    @abstractmethod
    def embed(self, text: str) -> List[float]:
        raise NotImplementedError


@dataclass
class SimpleHashEmbedder(Embedder):
    """Deterministic embedder for prototyping (not semantic)."""

    dim: int = 8

    def embed(self, text: str) -> List[float]:
        digest = hashlib.sha256(text.encode("utf-8")).digest()
        values = [b / 255.0 for b in digest[: self.dim]]
        return values
