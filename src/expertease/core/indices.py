from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Iterable, List, Optional, Sequence, Tuple

from expertease.core.models import Evidence, KnowledgeAtom, KnowledgeEdge, Query


class VectorIndex(ABC):
    """Semantic similarity index (concept/section/global embeddings)."""

    @abstractmethod
    def add(self, atoms: Iterable[KnowledgeAtom]) -> None:
        raise NotImplementedError

    @abstractmethod
    def search(self, query: Query, *, limit: int = 8) -> List[Evidence]:
        raise NotImplementedError

    @abstractmethod
    def save(self, path: str) -> None:
        raise NotImplementedError

    @abstractmethod
    def load(self, path: str) -> None:
        raise NotImplementedError


class GraphIndex(ABC):
    """Knowledge graph traversal index."""

    @abstractmethod
    def add_edges(self, edges: Iterable[KnowledgeEdge]) -> None:
        raise NotImplementedError

    @abstractmethod
    def neighbors(self, atom_ids: Sequence[str], *, hops: int = 1) -> List[str]:
        raise NotImplementedError

    @abstractmethod
    def edges_for(
        self, atom_ids: Sequence[str], *, relation: Optional[str] = None
    ) -> List[KnowledgeEdge]:
        raise NotImplementedError

    @abstractmethod
    def save(self, path: str) -> None:
        raise NotImplementedError

    @abstractmethod
    def load(self, path: str) -> None:
        raise NotImplementedError


class CategoryIndex(ABC):
    """Hierarchical, multi-label category index."""

    @abstractmethod
    def add(self, atom_id: str, categories: Iterable[str]) -> None:
        raise NotImplementedError

    @abstractmethod
    def filter(self, categories: Iterable[str]) -> List[str]:
        raise NotImplementedError

    @abstractmethod
    def save(self, path: str) -> None:
        raise NotImplementedError

    @abstractmethod
    def load(self, path: str) -> None:
        raise NotImplementedError


class TemporalIndex(ABC):
    """Temporal indexing for versioning and drift tracking."""

    @abstractmethod
    def add(self, atom_id: str, timestamp: float) -> None:
        raise NotImplementedError

    @abstractmethod
    def filter_range(self, start: Optional[float], end: Optional[float]) -> List[str]:
        raise NotImplementedError

    @abstractmethod
    def save(self, path: str) -> None:
        raise NotImplementedError

    @abstractmethod
    def load(self, path: str) -> None:
        raise NotImplementedError
