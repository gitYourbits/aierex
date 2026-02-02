from __future__ import annotations

from abc import ABC, abstractmethod

from expertease.core.models import Response, RetrievalResult, StructuredQueryPlan


class AnalysisOrchestrator(ABC):
    """Scores evidence and decides next action."""

    @abstractmethod
    def evaluate(self, plan: StructuredQueryPlan, result: RetrievalResult) -> Response:
        raise NotImplementedError
