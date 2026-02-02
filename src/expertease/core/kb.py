from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Iterable, List, Optional

from expertease.core.models import Evidence, Query


class KnowledgeBase(ABC):
    """Precomputed semantic substrate with graph, vector, and category indices."""

    @abstractmethod
    def ingest(self, documents: Iterable[str], *, source: Optional[str] = None) -> None:
        raise NotImplementedError

    @abstractmethod
    def search(self, query: Query, *, limit: int = 8) -> List[Evidence]:
        raise NotImplementedError

    @abstractmethod
    def update_kb_memory(self, signals: dict) -> None:
        raise NotImplementedError
