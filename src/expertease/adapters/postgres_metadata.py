from __future__ import annotations

from typing import Dict, List, Optional

from expertease.core.metadata_store import MetadataStore


class PostgresMetadataStore(MetadataStore):
    """Postgres-backed metadata storage (requires psycopg2)."""

    def __init__(self, dsn: str, *, tenant_column: str = "tenant_id") -> None:
        try:
            import psycopg2
            import psycopg2.extras
        except ImportError as exc:
            raise ImportError("psycopg2 is required for PostgresMetadataStore.") from exc
        self._psycopg2 = psycopg2
        self._json = psycopg2.extras.Json
        self._dsn = dsn
        self._tenant_column = tenant_column
        self._conn = self._psycopg2.connect(self._dsn)
        self._init_schema()

    def put_document(self, doc_id: str, payload: Dict[str, object]) -> None:
        self._upsert("documents", doc_id, payload)

    def get_document(self, doc_id: str) -> Optional[Dict[str, object]]:
        return self._get("documents", doc_id)

    def list_documents(self) -> List[str]:
        return self._list("documents")

    def put_atom(self, atom_id: str, payload: Dict[str, object]) -> None:
        self._upsert("atoms", atom_id, payload)

    def get_atom(self, atom_id: str) -> Optional[Dict[str, object]]:
        return self._get("atoms", atom_id)

    def list_atoms(self) -> List[str]:
        return self._list("atoms")

    def put_author(self, author_id: str, payload: Dict[str, object]) -> None:
        self._upsert("authors", author_id, payload)

    def get_author(self, author_id: str) -> Optional[Dict[str, object]]:
        return self._get("authors", author_id)

    def list_authors(self) -> List[str]:
        return self._list("authors")

    def save(self, path: str) -> None:
        _ = path

    def load(self, path: str) -> None:
        _ = path

    def _init_schema(self) -> None:
        cursor = self._conn.cursor()
        cursor.execute(
            "CREATE TABLE IF NOT EXISTS documents (id TEXT PRIMARY KEY, payload JSONB)"
        )
        cursor.execute("CREATE TABLE IF NOT EXISTS atoms (id TEXT PRIMARY KEY, payload JSONB)")
        cursor.execute(
            "CREATE TABLE IF NOT EXISTS authors (id TEXT PRIMARY KEY, payload JSONB)"
        )
        self._conn.commit()

    def _upsert(self, table: str, item_id: str, payload: Dict[str, object]) -> None:
        cursor = self._conn.cursor()
        cursor.execute(
            f"INSERT INTO {table} (id, payload) VALUES (%s, %s) "
            "ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload",
            (item_id, self._json(payload)),
        )
        self._conn.commit()

    def _get(self, table: str, item_id: str) -> Optional[Dict[str, object]]:
        cursor = self._conn.cursor()
        cursor.execute(f"SELECT payload FROM {table} WHERE id = %s", (item_id,))
        row = cursor.fetchone()
        if not row:
            return None
        return row[0]

    def _list(self, table: str) -> List[str]:
        cursor = self._conn.cursor()
        cursor.execute(f"SELECT id FROM {table}")
        return [row[0] for row in cursor.fetchall()]
