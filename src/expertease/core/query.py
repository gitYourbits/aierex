from __future__ import annotations

from abc import ABC, abstractmethod

from expertease.core.models import Query, StructuredQueryPlan


class QueryParser(ABC):
    """Deterministic parsing into structured intent, scope, and constraints."""

    @abstractmethod
    def parse(self, query: Query) -> StructuredQueryPlan:
        raise NotImplementedError


class QueryUnderstandingEngine(ABC):
    """Deterministic-first query parsing into a structured plan."""

    @abstractmethod
    def plan(self, query: Query) -> StructuredQueryPlan:
        raise NotImplementedError
