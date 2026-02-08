from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Optional

from expertease.core.models import PlanFeedback, StructuredQueryPlan


class PlanCache(ABC):
    """Caches structured query plans for near-constant-time reuse."""

    @abstractmethod
    def get(self, cache_key: str) -> Optional[StructuredQueryPlan]:
        raise NotImplementedError

    @abstractmethod
    def put(self, cache_key: str, plan: StructuredQueryPlan) -> None:
        raise NotImplementedError

    @abstractmethod
    def invalidate(self, cache_key: str) -> None:
        raise NotImplementedError

    @abstractmethod
    def invalidate_all(self) -> None:
        raise NotImplementedError


class FeedbackRefiner(ABC):
    """Refines plans using explicit/implicit feedback signals."""

    @abstractmethod
    def refine(self, plan: StructuredQueryPlan, feedback: PlanFeedback) -> StructuredQueryPlan:
        raise NotImplementedError
