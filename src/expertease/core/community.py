from __future__ import annotations

from abc import ABC, abstractmethod

from expertease.core.models import Response


class CommunityRouter(ABC):
    """Human-in-the-loop escalation and community surfacing."""

    @abstractmethod
    def route(self, response: Response) -> Response:
        raise NotImplementedError
