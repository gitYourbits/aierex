from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from enum import Enum
from typing import Any, Dict, Optional


class MemoryNamespace(str, Enum):
    USER = "user"
    SESSION = "session"
    KB = "kb"
    FEEDBACK = "feedback"


@dataclass(frozen=True)
class MemoryPolicy:
    namespace: MemoryNamespace
    max_entries: int = 500
    ttl_seconds: Optional[int] = None


class MemoryStore(ABC):
    """Base interface for memory layers."""

    @abstractmethod
    def get(self, key: str, *, namespace: Optional[str] = None) -> Optional[Dict[str, Any]]:
        raise NotImplementedError

    @abstractmethod
    def put(self, key: str, value: Dict[str, Any], *, namespace: Optional[str] = None) -> None:
        raise NotImplementedError
