from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any, Dict, Optional


class MemoryStore(ABC):
    """Base interface for memory layers."""

    @abstractmethod
    def get(self, key: str, *, namespace: Optional[str] = None) -> Optional[Dict[str, Any]]:
        raise NotImplementedError

    @abstractmethod
    def put(self, key: str, value: Dict[str, Any], *, namespace: Optional[str] = None) -> None:
        raise NotImplementedError
