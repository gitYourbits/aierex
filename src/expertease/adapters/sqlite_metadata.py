from __future__ import annotations

import sqlite3
from typing import Dict, List, Optional

from expertease.core.metadata_store import MetadataStore


class SqliteMetadataStore(MetadataStore):
    """SQLite-backed metadata storage (local/dev)."""

    def __init__(self, db_path: str) -> None:
        self._db_path = db_path
        self._conn = sqlite3.connect(self._db_path)
        self._init_schema()

    def _init_schema(self) -> None:
        cursor = self._conn.cursor()
        cursor.execute(
            "CREATE TABLE IF NOT EXISTS documents (id TEXT PRIMARY KEY, payload TEXT)"
        )
        cursor.execute("CREATE TABLE IF NOT EXISTS atoms (id TEXT PRIMARY KEY, payload TEXT)")
        cursor.execute(
            "CREATE TABLE IF NOT EXISTS authors (id TEXT PRIMARY KEY, payload TEXT)"
        )
        self._conn.commit()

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
        if path == self._db_path:
            return
        dest = sqlite3.connect(path)
        self._conn.backup(dest)
        dest.close()

    def load(self, path: str) -> None:
        self._conn.close()
        self._db_path = path
        self._conn = sqlite3.connect(self._db_path)
        self._init_schema()

    def _upsert(self, table: str, item_id: str, payload: Dict[str, object]) -> None:
        cursor = self._conn.cursor()
        cursor.execute(
            f"INSERT OR REPLACE INTO {table} (id, payload) VALUES (?, ?)",
            (item_id, _serialize(payload)),
        )
        self._conn.commit()

    def _get(self, table: str, item_id: str) -> Optional[Dict[str, object]]:
        cursor = self._conn.cursor()
        cursor.execute(f"SELECT payload FROM {table} WHERE id = ?", (item_id,))
        row = cursor.fetchone()
        if not row:
            return None
        return _deserialize(row[0])

    def _list(self, table: str) -> List[str]:
        cursor = self._conn.cursor()
        cursor.execute(f"SELECT id FROM {table}")
        return [row[0] for row in cursor.fetchall()]


def _serialize(payload: Dict[str, object]) -> str:
    import json

    return json.dumps(payload, ensure_ascii=False)


def _deserialize(payload: str) -> Dict[str, object]:
    import json

    return json.loads(payload)
