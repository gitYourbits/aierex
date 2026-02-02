from __future__ import annotations

from abc import ABC, abstractmethod

from expertease.core.models import RetrievalResult, StructuredQueryPlan


class RetrievalEngine(ABC):
    """Plan-driven retrieval orchestrator."""

    @abstractmethod
    def retrieve(self, plan: StructuredQueryPlan) -> RetrievalResult:
        raise NotImplementedError
