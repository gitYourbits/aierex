from __future__ import annotations

from typing import Dict, List, Optional

from expertease.core.metadata_store import MetadataStore


class PostgresMetadataStore(MetadataStore):
    """Placeholder adapter for Postgres-backed metadata storage."""

    def __init__(self, dsn: str, *, tenant_column: str = "tenant_id") -> None:
        self._dsn = dsn
        self._tenant_column = tenant_column
        raise NotImplementedError("PostgresMetadataStore requires a real implementation.")

    def put_document(self, doc_id: str, payload: Dict[str, object]) -> None:
        raise NotImplementedError

    def get_document(self, doc_id: str) -> Optional[Dict[str, object]]:
        raise NotImplementedError

    def list_documents(self) -> List[str]:
        raise NotImplementedError

    def put_atom(self, atom_id: str, payload: Dict[str, object]) -> None:
        raise NotImplementedError

    def get_atom(self, atom_id: str) -> Optional[Dict[str, object]]:
        raise NotImplementedError

    def list_atoms(self) -> List[str]:
        raise NotImplementedError

    def put_author(self, author_id: str, payload: Dict[str, object]) -> None:
        raise NotImplementedError

    def get_author(self, author_id: str) -> Optional[Dict[str, object]]:
        raise NotImplementedError

    def list_authors(self) -> List[str]:
        raise NotImplementedError

    def save(self, path: str) -> None:
        raise NotImplementedError

    def load(self, path: str) -> None:
        raise NotImplementedError
