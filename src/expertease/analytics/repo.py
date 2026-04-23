from __future__ import annotations

from typing import Any, Dict, List, Optional, Protocol


class AnalyticsRepo(Protocol):
    def record_event(self, payload: Dict[str, Any]) -> None:
        ...

    def list_events(
        self,
        *,
        start_iso: str,
        end_iso: str,
        event_types: Optional[List[str]] = None,
        limit: int = 50000,
    ) -> List[Dict[str, Any]]:
        ...
