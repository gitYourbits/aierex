from __future__ import annotations

from abc import ABC, abstractmethod

from expertease.core.models import Query, Response


class BrainPolicy(ABC):
    """Policy and behavioral adaptation layer."""

    @abstractmethod
    def adapt(self, query: Query, response: Response) -> Response:
        raise NotImplementedError
