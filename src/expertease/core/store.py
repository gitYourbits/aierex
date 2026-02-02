from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Iterable, List, Optional

from expertease.core.models import KnowledgeAtom


class KnowledgeAtomStore(ABC):
    """Stores and retrieves knowledge atoms with provenance."""

    @abstractmethod
    def put(self, atoms: Iterable[KnowledgeAtom]) -> None:
        raise NotImplementedError

    @abstractmethod
    def get(self, atom_id: str) -> Optional[KnowledgeAtom]:
        raise NotImplementedError

    @abstractmethod
    def list_ids(self) -> List[str]:
        raise NotImplementedError

    @abstractmethod
    def get_many(self, atom_ids: Iterable[str]) -> List[KnowledgeAtom]:
        raise NotImplementedError

    @abstractmethod
    def save(self, path: str) -> None:
        raise NotImplementedError

    @abstractmethod
    def load(self, path: str) -> None:
        raise NotImplementedError
