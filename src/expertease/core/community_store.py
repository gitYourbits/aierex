from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Dict, List

from expertease.core.community_models import Thread, ValidationRecord


class CommunityStore(ABC):
    """Stores community threads and validation records."""

    @abstractmethod
    def create_thread(self, thread: Thread) -> None:
        raise NotImplementedError

    @abstractmethod
    def get_thread(self, thread_id: str) -> Thread | None:
        raise NotImplementedError

    @abstractmethod
    def list_threads_for_atoms(self, atom_ids: List[str]) -> Dict[str, List[str]]:
        raise NotImplementedError

    @abstractmethod
    def add_validation(self, record: ValidationRecord) -> None:
        raise NotImplementedError

    @abstractmethod
    def update_thread(
        self,
        thread_id: str,
        *,
        title: str | None = None,
        status: str | None = None,
        tags: List[str] | None = None,
    ) -> None:
        raise NotImplementedError

    @abstractmethod
    def merge_threads(self, target_thread_id: str, source_thread_id: str) -> None:
        raise NotImplementedError

    @abstractmethod
    def reputation_for(self, user_id: str) -> Dict[str, int]:
        raise NotImplementedError

    @abstractmethod
    def reputation_all(self) -> Dict[str, Dict[str, int]]:
        raise NotImplementedError

    @abstractmethod
    def resolve_thread(self, thread_id: str) -> None:
        raise NotImplementedError

    @abstractmethod
    def save(self, path: str) -> None:
        raise NotImplementedError

    @abstractmethod
    def load(self, path: str) -> None:
        raise NotImplementedError
