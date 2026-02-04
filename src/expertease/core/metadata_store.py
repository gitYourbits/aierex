from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Dict, List, Optional


class MetadataStore(ABC):
    """Metadata persistence for documents, atoms, and authors."""

    @abstractmethod
    def put_document(self, doc_id: str, payload: Dict[str, object]) -> None:
        raise NotImplementedError

    @abstractmethod
    def get_document(self, doc_id: str) -> Optional[Dict[str, object]]:
        raise NotImplementedError

    @abstractmethod
    def list_documents(self) -> List[str]:
        raise NotImplementedError

    @abstractmethod
    def put_atom(self, atom_id: str, payload: Dict[str, object]) -> None:
        raise NotImplementedError

    @abstractmethod
    def get_atom(self, atom_id: str) -> Optional[Dict[str, object]]:
        raise NotImplementedError

    @abstractmethod
    def list_atoms(self) -> List[str]:
        raise NotImplementedError

    @abstractmethod
    def put_author(self, author_id: str, payload: Dict[str, object]) -> None:
        raise NotImplementedError

    @abstractmethod
    def get_author(self, author_id: str) -> Optional[Dict[str, object]]:
        raise NotImplementedError

    @abstractmethod
    def list_authors(self) -> List[str]:
        raise NotImplementedError

    @abstractmethod
    def save(self, path: str) -> None:
        raise NotImplementedError

    @abstractmethod
    def load(self, path: str) -> None:
        raise NotImplementedError
