from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Dict, List


class TrustGraph(ABC):
    """Tracks trust relationships between users, authors, and KBs."""

    @abstractmethod
    def update_trust(self, source_id: str, target_id: str, score: float) -> None:
        raise NotImplementedError

    @abstractmethod
    def get_trust(self, source_id: str, target_id: str) -> float:
        raise NotImplementedError

    @abstractmethod
    def save(self, path: str) -> None:
        raise NotImplementedError

    @abstractmethod
    def load(self, path: str) -> None:
        raise NotImplementedError


class ThreadIndex(ABC):
    """Maps knowledge atoms to community thread identifiers."""

    @abstractmethod
    def add_thread(self, atom_id: str, thread_id: str) -> None:
        raise NotImplementedError

    @abstractmethod
    def threads_for(self, atom_ids: List[str]) -> Dict[str, List[str]]:
        raise NotImplementedError

    @abstractmethod
    def save(self, path: str) -> None:
        raise NotImplementedError

    @abstractmethod
    def load(self, path: str) -> None:
        raise NotImplementedError
