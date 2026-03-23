from __future__ import annotations

from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime, timezone
import json
from typing import Any, Dict, Iterable, Iterator, List, Optional

import psycopg
from psycopg.rows import dict_row


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


@dataclass(frozen=True)
class IngestionJobRecord:
    job_id: str
    kb_id: str
    tenant_id: str
    status: str
    payload: Dict[str, Any]
    created_at: str
    updated_at: str
    idempotency_key: Optional[str] = None
    attempts: int = 0
    last_error: Optional[str] = None


class PostgresCoreStore:
    """
    Postgres-backed source of truth for ingestion/runtime query state.

    This store is intentionally generic so web/api layers can migrate
    incrementally without requiring one giant rewrite.
    """

    def __init__(self, dsn: str) -> None:
        self._dsn = dsn
        self._init_schema()

    @contextmanager
    def _conn(self) -> Iterator[psycopg.Connection]:
        with psycopg.connect(self._dsn, row_factory=dict_row) as conn:
            yield conn

    def _init_schema(self) -> None:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS core_documents (
                        doc_id TEXT PRIMARY KEY,
                        kb_id TEXT NOT NULL,
                        tenant_id TEXT NOT NULL,
                        filename TEXT NOT NULL,
                        content_type TEXT,
                        status TEXT NOT NULL,
                        source_url TEXT,
                        object_key TEXT,
                        metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                        extraction_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                        pageindex_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    );
                    """
                )
                cur.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_core_documents_kb
                    ON core_documents (kb_id, created_at DESC);
                    """
                )
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS core_ingestion_jobs (
                        job_id TEXT PRIMARY KEY,
                        kb_id TEXT NOT NULL,
                        tenant_id TEXT NOT NULL,
                        status TEXT NOT NULL,
                        payload_json JSONB NOT NULL,
                        idempotency_key TEXT,
                        attempts INT NOT NULL DEFAULT 0,
                        last_error TEXT,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    );
                    """
                )
                cur.execute(
                    """
                    CREATE UNIQUE INDEX IF NOT EXISTS idx_core_ingestion_jobs_idempotency
                    ON core_ingestion_jobs (tenant_id, idempotency_key)
                    WHERE idempotency_key IS NOT NULL;
                    """
                )
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS core_query_traces (
                        query_id TEXT PRIMARY KEY,
                        tenant_id TEXT NOT NULL,
                        user_id TEXT NOT NULL,
                        session_id TEXT,
                        request_json JSONB NOT NULL,
                        plan_json JSONB,
                        retrieval_json JSONB,
                        response_json JSONB,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    );
                    """
                )
                cur.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_core_query_traces_tenant_created
                    ON core_query_traces (tenant_id, created_at DESC);
                    """
                )
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS core_notifications (
                        notification_id TEXT PRIMARY KEY,
                        tenant_id TEXT NOT NULL,
                        user_id TEXT NOT NULL,
                        kind TEXT NOT NULL,
                        title TEXT NOT NULL,
                        body TEXT NOT NULL,
                        data_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                        read_at TIMESTAMPTZ,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    );
                    """
                )
                cur.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_core_notifications_user_created
                    ON core_notifications (user_id, created_at DESC);
                    """
                )
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS core_retrieval_artifacts (
                        artifact_id TEXT PRIMARY KEY,
                        query_id TEXT NOT NULL,
                        tenant_id TEXT NOT NULL,
                        kb_id TEXT NOT NULL,
                        doc_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
                        sections_json JSONB NOT NULL DEFAULT '[]'::jsonb,
                        stats_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    );
                    """
                )
                conn.commit()

    def ping(self) -> bool:
        try:
            with self._conn() as conn:
                with conn.cursor() as cur:
                    cur.execute("SELECT 1 AS ok")
                    row = cur.fetchone()
            return bool(row and int(row.get("ok", 0)) == 1)
        except Exception:
            return False

    def upsert_document(
        self,
        *,
        doc_id: str,
        kb_id: str,
        tenant_id: str,
        filename: str,
        status: str,
        content_type: Optional[str] = None,
        source_url: Optional[str] = None,
        object_key: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None,
        extraction: Optional[Dict[str, Any]] = None,
        pageindex: Optional[Dict[str, Any]] = None,
    ) -> None:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO core_documents (
                        doc_id, kb_id, tenant_id, filename, content_type, status, source_url,
                        object_key, metadata_json, extraction_json, pageindex_json, created_at, updated_at
                    ) VALUES (
                        %(doc_id)s, %(kb_id)s, %(tenant_id)s, %(filename)s, %(content_type)s, %(status)s, %(source_url)s,
                        %(object_key)s, %(metadata)s::jsonb, %(extraction)s::jsonb, %(pageindex)s::jsonb, NOW(), NOW()
                    )
                    ON CONFLICT (doc_id) DO UPDATE SET
                        kb_id = EXCLUDED.kb_id,
                        tenant_id = EXCLUDED.tenant_id,
                        filename = EXCLUDED.filename,
                        content_type = EXCLUDED.content_type,
                        status = EXCLUDED.status,
                        source_url = EXCLUDED.source_url,
                        object_key = EXCLUDED.object_key,
                        metadata_json = EXCLUDED.metadata_json,
                        extraction_json = EXCLUDED.extraction_json,
                        pageindex_json = EXCLUDED.pageindex_json,
                        updated_at = NOW();
                    """,
                    {
                        "doc_id": doc_id,
                        "kb_id": kb_id,
                        "tenant_id": tenant_id,
                        "filename": filename,
                        "content_type": content_type,
                        "status": status,
                        "source_url": source_url,
                        "object_key": object_key,
                        "metadata": json.dumps(metadata or {}),
                        "extraction": json.dumps(extraction or {}),
                        "pageindex": json.dumps(pageindex or {}),
                    },
                )
                conn.commit()

    def list_documents(self, kb_id: str) -> List[Dict[str, Any]]:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT doc_id, kb_id, tenant_id, filename, content_type, status, source_url, object_key,
                           metadata_json, extraction_json, pageindex_json, created_at, updated_at
                    FROM core_documents
                    WHERE kb_id = %s
                    ORDER BY created_at DESC
                    """,
                    (kb_id,),
                )
                return list(cur.fetchall())

    def insert_ingestion_job(
        self,
        *,
        job_id: str,
        kb_id: str,
        tenant_id: str,
        payload: Dict[str, Any],
        status: str = "queued",
        idempotency_key: Optional[str] = None,
    ) -> None:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO core_ingestion_jobs (
                        job_id, kb_id, tenant_id, status, payload_json, idempotency_key,
                        attempts, last_error, created_at, updated_at
                    ) VALUES (
                        %(job_id)s, %(kb_id)s, %(tenant_id)s, %(status)s, %(payload)s::jsonb, %(idempotency_key)s,
                        0, NULL, NOW(), NOW()
                    )
                    ON CONFLICT (job_id) DO UPDATE SET
                        status = EXCLUDED.status,
                        payload_json = EXCLUDED.payload_json,
                        idempotency_key = EXCLUDED.idempotency_key,
                        updated_at = NOW();
                    """,
                    {
                        "job_id": job_id,
                        "kb_id": kb_id,
                        "tenant_id": tenant_id,
                        "status": status,
                        "payload": json.dumps(payload),
                        "idempotency_key": idempotency_key,
                    },
                )
                conn.commit()

    def try_get_job_by_idempotency(self, *, tenant_id: str, idempotency_key: str) -> Optional[IngestionJobRecord]:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT job_id, kb_id, tenant_id, status, payload_json, idempotency_key,
                           attempts, last_error, created_at, updated_at
                    FROM core_ingestion_jobs
                    WHERE tenant_id = %s AND idempotency_key = %s
                    ORDER BY created_at DESC
                    LIMIT 1
                    """,
                    (tenant_id, idempotency_key),
                )
                row = cur.fetchone()
                if not row:
                    return None
                return IngestionJobRecord(
                    job_id=str(row["job_id"]),
                    kb_id=str(row["kb_id"]),
                    tenant_id=str(row["tenant_id"]),
                    status=str(row["status"]),
                    payload=dict(row["payload_json"] or {}),
                    idempotency_key=row.get("idempotency_key"),
                    attempts=int(row.get("attempts") or 0),
                    last_error=row.get("last_error"),
                    created_at=str(row["created_at"]),
                    updated_at=str(row["updated_at"]),
                )

    def update_ingestion_job_status(
        self,
        *,
        job_id: str,
        status: str,
        attempts: Optional[int] = None,
        last_error: Optional[str] = None,
    ) -> None:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE core_ingestion_jobs
                    SET status = %s,
                        attempts = COALESCE(%s, attempts),
                        last_error = %s,
                        updated_at = NOW()
                    WHERE job_id = %s
                    """,
                    (status, attempts, last_error, job_id),
                )
                conn.commit()

    def get_ingestion_job(self, job_id: str) -> Optional[IngestionJobRecord]:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT job_id, kb_id, tenant_id, status, payload_json, idempotency_key,
                           attempts, last_error, created_at, updated_at
                    FROM core_ingestion_jobs
                    WHERE job_id = %s
                    LIMIT 1
                    """,
                    (job_id,),
                )
                row = cur.fetchone()
                if not row:
                    return None
                return IngestionJobRecord(
                    job_id=str(row["job_id"]),
                    kb_id=str(row["kb_id"]),
                    tenant_id=str(row["tenant_id"]),
                    status=str(row["status"]),
                    payload=dict(row["payload_json"] or {}),
                    idempotency_key=row.get("idempotency_key"),
                    attempts=int(row.get("attempts") or 0),
                    last_error=row.get("last_error"),
                    created_at=str(row["created_at"]),
                    updated_at=str(row["updated_at"]),
                )

    def record_query_trace(
        self,
        *,
        query_id: str,
        tenant_id: str,
        user_id: str,
        request_payload: Dict[str, Any],
        plan_payload: Optional[Dict[str, Any]] = None,
        retrieval_payload: Optional[Dict[str, Any]] = None,
        response_payload: Optional[Dict[str, Any]] = None,
        session_id: Optional[str] = None,
    ) -> None:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO core_query_traces (
                        query_id, tenant_id, user_id, session_id, request_json, plan_json,
                        retrieval_json, response_json, created_at
                    ) VALUES (
                        %(query_id)s, %(tenant_id)s, %(user_id)s, %(session_id)s, %(request_json)s::jsonb, %(plan_json)s::jsonb,
                        %(retrieval_json)s::jsonb, %(response_json)s::jsonb, NOW()
                    )
                    ON CONFLICT (query_id) DO UPDATE SET
                        plan_json = EXCLUDED.plan_json,
                        retrieval_json = EXCLUDED.retrieval_json,
                        response_json = EXCLUDED.response_json;
                    """,
                    {
                        "query_id": query_id,
                        "tenant_id": tenant_id,
                        "user_id": user_id,
                        "session_id": session_id,
                        "request_json": json.dumps(request_payload),
                        "plan_json": json.dumps(plan_payload or {}),
                        "retrieval_json": json.dumps(retrieval_payload or {}),
                        "response_json": json.dumps(response_payload or {}),
                    },
                )
                conn.commit()

    def insert_notification(
        self,
        *,
        notification_id: str,
        tenant_id: str,
        user_id: str,
        kind: str,
        title: str,
        body: str,
        data: Optional[Dict[str, Any]] = None,
    ) -> None:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO core_notifications (
                        notification_id, tenant_id, user_id, kind, title, body, data_json, created_at
                    ) VALUES (
                        %s, %s, %s, %s, %s, %s, %s::jsonb, NOW()
                    )
                    ON CONFLICT (notification_id) DO NOTHING;
                    """,
                    (notification_id, tenant_id, user_id, kind, title, body, json.dumps(data or {})),
                )
                conn.commit()

    def list_notifications(self, *, user_id: str, limit: int = 50) -> List[Dict[str, Any]]:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT notification_id, tenant_id, user_id, kind, title, body, data_json, read_at, created_at
                    FROM core_notifications
                    WHERE user_id = %s
                    ORDER BY created_at DESC
                    LIMIT %s
                    """,
                    (user_id, max(1, min(limit, 200))),
                )
                return list(cur.fetchall())

    def mark_notification_read(self, notification_id: str) -> None:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE core_notifications
                    SET read_at = NOW()
                    WHERE notification_id = %s
                    """,
                    (notification_id,),
                )
                conn.commit()

    def record_retrieval_artifact(
        self,
        *,
        artifact_id: str,
        query_id: str,
        tenant_id: str,
        kb_id: str,
        doc_ids: Iterable[str],
        sections: List[Dict[str, Any]],
        stats: Optional[Dict[str, Any]] = None,
    ) -> None:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO core_retrieval_artifacts (
                        artifact_id, query_id, tenant_id, kb_id, doc_ids_json, sections_json, stats_json, created_at
                    ) VALUES (
                        %s, %s, %s, %s, %s::jsonb, %s::jsonb, %s::jsonb, NOW()
                    )
                    ON CONFLICT (artifact_id) DO UPDATE SET
                        doc_ids_json = EXCLUDED.doc_ids_json,
                        sections_json = EXCLUDED.sections_json,
                        stats_json = EXCLUDED.stats_json;
                    """,
                    (
                        artifact_id,
                        query_id,
                        tenant_id,
                        kb_id,
                        json.dumps([str(item) for item in doc_ids]),
                        json.dumps(sections),
                        json.dumps(stats or {}),
                    ),
                )
                conn.commit()
