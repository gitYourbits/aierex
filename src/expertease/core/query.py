from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any, Dict

from expertease.core.models import Query, StructuredQueryPlan


class QueryParser(ABC):
    """Deterministic parsing into structured intent, scope, and constraints."""

    @abstractmethod
    def parse(self, query: Query) -> StructuredQueryPlan:
        raise NotImplementedError


class SubconsciousIntentDetector(ABC):
    """Optional LLM-assisted detector for latent intent and constraints."""

    @abstractmethod
    def detect(self, query: Query) -> Dict[str, Any]:
        """Return optional hints such as intent/depth/constraints."""
        raise NotImplementedError


class QueryUnderstandingEngine(ABC):
    """Deterministic-first query parsing into a structured plan."""

    @abstractmethod
    def plan(self, query: Query) -> StructuredQueryPlan:
        raise NotImplementedError
