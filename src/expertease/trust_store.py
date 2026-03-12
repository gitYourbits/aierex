from __future__ import annotations

import json
import sqlite3
import threading
from pathlib import Path
from typing import Any, Dict, Iterable, List


class SqliteTrustStore:
    """Persisted trust/admin read models backed by SQLite."""

    def __init__(self, db_path: str) -> None:
        self._db_path = db_path
        self._lock = threading.RLock()
        if db_path != ":memory:":
            Path(db_path).parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(db_path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._init_schema()

    def _init_schema(self) -> None:
        with self._lock:
            cur = self._conn.cursor()
            cur.execute(
            """
            CREATE TABLE IF NOT EXISTS trust_events (
                event_id TEXT PRIMARY KEY,
                tenant_id TEXT NOT NULL,
                event_type TEXT NOT NULL,
                entity_type TEXT NOT NULL,
                entity_id TEXT NOT NULL,
                payload TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
            cur.execute(
            """
            CREATE TABLE IF NOT EXISTS trust_authors (
                tenant_id TEXT NOT NULL,
                author_id TEXT NOT NULL,
                name TEXT NOT NULL,
                trust_score INTEGER NOT NULL,
                trust_tier TEXT NOT NULL,
                domain TEXT NOT NULL,
                doc_count INTEGER NOT NULL,
                validated_claims INTEGER NOT NULL,
                contested_claims INTEGER NOT NULL,
                trend INTEGER NOT NULL,
                score_history TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY (tenant_id, author_id)
            )
            """
        )
            cur.execute(
            """
            CREATE TABLE IF NOT EXISTS trust_kbs (
                tenant_id TEXT NOT NULL,
                kb_id TEXT NOT NULL,
                kb_name TEXT NOT NULL,
                trust_score INTEGER NOT NULL,
                trust_tier TEXT NOT NULL,
                doc_count INTEGER NOT NULL,
                contested_count INTEGER NOT NULL,
                drift_alerts INTEGER NOT NULL,
                trend INTEGER NOT NULL,
                score_history TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY (tenant_id, kb_id)
            )
            """
        )
            cur.execute(
            """
            CREATE TABLE IF NOT EXISTS trust_users (
                tenant_id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                name TEXT NOT NULL,
                role TEXT NOT NULL,
                trust_tier TEXT NOT NULL,
                score INTEGER NOT NULL,
                trend INTEGER NOT NULL,
                accepted INTEGER NOT NULL,
                rejected INTEGER NOT NULL,
                total_validations INTEGER NOT NULL,
                expertise_domains TEXT NOT NULL,
                last_active TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY (tenant_id, user_id)
            )
            """
        )
            cur.execute(
            """
            CREATE TABLE IF NOT EXISTS drift_alerts (
                tenant_id TEXT NOT NULL,
                alert_id TEXT NOT NULL,
                kb_id TEXT NOT NULL,
                kb_name TEXT NOT NULL,
                claim_summary TEXT NOT NULL,
                drift_type TEXT NOT NULL,
                severity TEXT NOT NULL,
                detected_at TEXT NOT NULL,
                status TEXT NOT NULL,
                confidence_delta REAL NOT NULL,
                related_thread_ids TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY (tenant_id, alert_id)
            )
            """
        )
            cur.execute(
            """
            CREATE TABLE IF NOT EXISTS disputes (
                tenant_id TEXT NOT NULL,
                dispute_id TEXT NOT NULL,
                thread_id TEXT NOT NULL,
                title TEXT NOT NULL,
                status TEXT NOT NULL,
                severity TEXT NOT NULL,
                raised_by TEXT NOT NULL,
                raised_by_name TEXT NOT NULL,
                assigned_to TEXT NOT NULL,
                description TEXT NOT NULL,
                tags TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY (tenant_id, dispute_id)
            )
            """
        )
            cur.execute(
            """
            CREATE TABLE IF NOT EXISTS dashboard_kpis (
                tenant_id TEXT NOT NULL,
                label TEXT NOT NULL,
                value INTEGER NOT NULL,
                trend TEXT NOT NULL,
                icon TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY (tenant_id, label)
            )
            """
        )
            cur.execute(
            """
            CREATE TABLE IF NOT EXISTS dashboard_activity (
                tenant_id TEXT NOT NULL,
                activity_id TEXT NOT NULL,
                type TEXT NOT NULL,
                description TEXT NOT NULL,
                actor_name TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY (tenant_id, activity_id)
            )
            """
        )
            cur.execute("CREATE INDEX IF NOT EXISTS idx_trust_events_tenant_entity ON trust_events (tenant_id, entity_type, entity_id)")
            cur.execute("CREATE INDEX IF NOT EXISTS idx_trust_events_tenant_created ON trust_events (tenant_id, created_at DESC)")
            cur.execute("CREATE INDEX IF NOT EXISTS idx_drift_alerts_tenant_kb ON drift_alerts (tenant_id, kb_id)")
            cur.execute("CREATE INDEX IF NOT EXISTS idx_disputes_tenant_thread ON disputes (tenant_id, thread_id)")
            self._conn.commit()

    def record_event(self, row: Dict[str, Any]) -> None:
        with self._lock:
            self._conn.execute(
                """
                INSERT OR REPLACE INTO trust_events
                (event_id, tenant_id, event_type, entity_type, entity_id, payload, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    row["event_id"],
                    row["tenant_id"],
                    row["event_type"],
                    row["entity_type"],
                    row["entity_id"],
                    json.dumps(row.get("payload", {})),
                    row["created_at"],
                ),
            )
            self._conn.commit()

    def replace_rows(self, table: str, tenant_id: str, rows: Iterable[Dict[str, Any]]) -> None:
        with self._lock:
            self._conn.execute(f"DELETE FROM {table} WHERE tenant_id = ?", (str(tenant_id),))
            rows_list = list(rows)
            if not rows_list:
                self._conn.commit()
                return
            keys = list(rows_list[0].keys())
            placeholders = ", ".join(["?"] * len(keys))
            columns = ", ".join(keys)
            payload = [tuple(row.get(k) for k in keys) for row in rows_list]
            self._conn.executemany(
                f"INSERT OR REPLACE INTO {table} ({columns}) VALUES ({placeholders})",
                payload,
            )
            self._conn.commit()

    def list_rows(self, table: str, tenant_id: str, *, order_by: str = "updated_at DESC") -> List[Dict[str, Any]]:
        with self._lock:
            cur = self._conn.cursor()
            cur.execute(f"SELECT * FROM {table} WHERE tenant_id = ? ORDER BY {order_by}", (str(tenant_id),))
            result: List[Dict[str, Any]] = []
            for row in cur.fetchall():
                data = dict(row)
                for key in ("score_history", "expertise_domains", "related_thread_ids", "tags"):
                    if key in data and isinstance(data[key], str):
                        try:
                            data[key] = json.loads(data[key])
                        except Exception:
                            pass
                result.append(data)
            return result

    def upsert_row(self, table: str, row: Dict[str, Any]) -> None:
        with self._lock:
            keys = list(row.keys())
            placeholders = ", ".join(["?"] * len(keys))
            columns = ", ".join(keys)
            values = tuple(row[k] for k in keys)
            self._conn.execute(
                f"INSERT OR REPLACE INTO {table} ({columns}) VALUES ({placeholders})",
                values,
            )
            self._conn.commit()

