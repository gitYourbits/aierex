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


@dataclass(frozen=True)
class ChatMemoryRecord:
    chat_id: str
    tenant_id: str
    user_id: str
    memory_chunk_text: str
    last_followup_text: str
    token_estimate: int
    version: int
    created_at: str
    updated_at: str


@dataclass(frozen=True)
class UserCrossChatMemoryRecord:
    """User-scoped cross-chat snapshot row (``core_user_cross_chat_memory``)."""

    user_id: str
    tenant_id: str
    chunk_text: str
    source_chat_count: int
    stale_after: Optional[str]
    version: int
    created_at: str
    updated_at: str


@dataclass(frozen=True)
class PlatformAssistantMemoryRecord:
    tenant_id: str
    user_id: str
    memory_chunk_text: str
    token_estimate: int
    version: int
    created_at: str
    updated_at: str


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
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS core_platform_assistant_memory (
                        tenant_id TEXT NOT NULL,
                        user_id TEXT NOT NULL,
                        memory_chunk_text TEXT NOT NULL DEFAULT '',
                        token_estimate INT NOT NULL DEFAULT 0,
                        version INT NOT NULL DEFAULT 1,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                        PRIMARY KEY (tenant_id, user_id)
                    );
                    """
                )
                cur.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_core_platform_assistant_memory_user_updated
                    ON core_platform_assistant_memory (user_id, updated_at DESC);
                    """
                )
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS core_publisher_applications (
                        application_id TEXT PRIMARY KEY,
                        user_id TEXT NOT NULL,
                        tenant_id TEXT NOT NULL,
                        status TEXT NOT NULL DEFAULT 'pending',
                        answers_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                        admin_remarks TEXT,
                        reviewed_by_user_id TEXT,
                        reviewed_at TIMESTAMPTZ,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                        CONSTRAINT core_publisher_applications_user_unique UNIQUE (user_id)
                    );
                    """
                )
                cur.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_core_publisher_apps_status_created
                    ON core_publisher_applications (status, created_at DESC);
                    """
                )
                cur.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_core_publisher_apps_user
                    ON core_publisher_applications (user_id);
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

    def update_document_status(self, *, doc_id: str, status: str) -> None:
        """Update indexing lifecycle status on core_documents (e.g. queued → indexed / failed)."""
        did = str(doc_id or "").strip()
        if not did:
            return
        st = str(status or "").strip() or "pending"
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE core_documents
                    SET status = %s, updated_at = NOW()
                    WHERE doc_id = %s
                    """,
                    (st, did),
                )
            conn.commit()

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

    def get_chat_memory(self, *, chat_id: str) -> Optional[ChatMemoryRecord]:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT chat_id, tenant_id, user_id, memory_chunk_text, last_followup_text,
                           token_estimate, version, created_at, updated_at
                    FROM core_chat_memory
                    WHERE chat_id = %s
                    LIMIT 1
                    """,
                    (chat_id,),
                )
                row = cur.fetchone()
                if not row:
                    return None
                return ChatMemoryRecord(
                    chat_id=str(row["chat_id"]),
                    tenant_id=str(row["tenant_id"]),
                    user_id=str(row["user_id"]),
                    memory_chunk_text=str(row.get("memory_chunk_text", "") or ""),
                    last_followup_text=str(row.get("last_followup_text", "") or ""),
                    token_estimate=int(row.get("token_estimate") or 0),
                    version=int(row.get("version") or 1),
                    created_at=str(row["created_at"]),
                    updated_at=str(row["updated_at"]),
                )

    def upsert_chat_memory(
        self,
        *,
        chat_id: str,
        tenant_id: str,
        user_id: str,
        memory_chunk_text: str,
        last_followup_text: str,
        token_estimate: int,
        expected_version: Optional[int] = None,
    ) -> bool:
        with self._conn() as conn:
            with conn.cursor() as cur:
                if expected_version is None:
                    cur.execute(
                        """
                        INSERT INTO core_chat_memory (
                            chat_id, tenant_id, user_id, memory_chunk_text, last_followup_text,
                            token_estimate, version, created_at, updated_at
                        ) VALUES (
                            %(chat_id)s, %(tenant_id)s, %(user_id)s, %(memory_chunk_text)s, %(last_followup_text)s,
                            %(token_estimate)s, 1, NOW(), NOW()
                        )
                        ON CONFLICT (chat_id) DO UPDATE SET
                            tenant_id = EXCLUDED.tenant_id,
                            user_id = EXCLUDED.user_id,
                            memory_chunk_text = EXCLUDED.memory_chunk_text,
                            last_followup_text = EXCLUDED.last_followup_text,
                            token_estimate = EXCLUDED.token_estimate,
                            version = core_chat_memory.version + 1,
                            updated_at = NOW();
                        """,
                        {
                            "chat_id": chat_id,
                            "tenant_id": tenant_id,
                            "user_id": user_id,
                            "memory_chunk_text": memory_chunk_text,
                            "last_followup_text": last_followup_text,
                            "token_estimate": max(0, int(token_estimate)),
                        },
                    )
                else:
                    cur.execute(
                        """
                        UPDATE core_chat_memory
                        SET memory_chunk_text = %s,
                            last_followup_text = %s,
                            token_estimate = %s,
                            version = version + 1,
                            updated_at = NOW()
                        WHERE chat_id = %s AND version = %s
                        """,
                        (
                            memory_chunk_text,
                            last_followup_text,
                            max(0, int(token_estimate)),
                            chat_id,
                            int(expected_version),
                        ),
                    )
                    if cur.rowcount == 0:
                        conn.rollback()
                        return False
                conn.commit()
                return True

    def get_user_cross_chat_memory(self, *, user_id: str) -> Optional[UserCrossChatMemoryRecord]:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT user_id, tenant_id, cross_chat_chunk_text, source_chat_count, stale_after, version, created_at, updated_at
                    FROM core_user_cross_chat_memory
                    WHERE user_id = %s
                    LIMIT 1
                    """,
                    (user_id,),
                )
                row = cur.fetchone()
                if not row:
                    return None
                return UserCrossChatMemoryRecord(
                    user_id=str(row["user_id"]),
                    tenant_id=str(row["tenant_id"]),
                    chunk_text=str(row.get("cross_chat_chunk_text", "") or ""),
                    source_chat_count=int(row.get("source_chat_count") or 0),
                    stale_after=str(row["stale_after"]) if row.get("stale_after") else None,
                    version=int(row.get("version") or 1),
                    created_at=str(row["created_at"]),
                    updated_at=str(row["updated_at"]),
                )

    def upsert_user_cross_chat_memory(
        self,
        *,
        user_id: str,
        tenant_id: str,
        chunk_text: str,
        source_chat_count: int,
        stale_after: Optional[str],
        expected_version: Optional[int] = None,
    ) -> bool:
        with self._conn() as conn:
            with conn.cursor() as cur:
                if expected_version is None:
                    cur.execute(
                        """
                        INSERT INTO core_user_cross_chat_memory (
                            user_id, tenant_id, cross_chat_chunk_text, source_chat_count, stale_after, version, created_at, updated_at
                        ) VALUES (
                            %(user_id)s, %(tenant_id)s, %(cross_chat_chunk_text)s, %(source_chat_count)s, %(stale_after)s, 1, NOW(), NOW()
                        )
                        ON CONFLICT (user_id) DO UPDATE SET
                            tenant_id = EXCLUDED.tenant_id,
                            cross_chat_chunk_text = EXCLUDED.cross_chat_chunk_text,
                            source_chat_count = EXCLUDED.source_chat_count,
                            stale_after = EXCLUDED.stale_after,
                            version = core_user_cross_chat_memory.version + 1,
                            updated_at = NOW();
                        """,
                        {
                            "user_id": user_id,
                            "tenant_id": tenant_id,
                            "cross_chat_chunk_text": chunk_text,
                            "source_chat_count": max(0, int(source_chat_count)),
                            "stale_after": stale_after,
                        },
                    )
                else:
                    cur.execute(
                        """
                        UPDATE core_user_cross_chat_memory
                        SET cross_chat_chunk_text = %s,
                            source_chat_count = %s,
                            stale_after = %s,
                            version = version + 1,
                            updated_at = NOW()
                        WHERE user_id = %s AND version = %s
                        """,
                        (
                            chunk_text,
                            max(0, int(source_chat_count)),
                            stale_after,
                            user_id,
                            int(expected_version),
                        ),
                    )
                    if cur.rowcount == 0:
                        conn.rollback()
                        return False
                conn.commit()
                return True

    def get_platform_assistant_memory(self, *, tenant_id: str, user_id: str) -> Optional[PlatformAssistantMemoryRecord]:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT tenant_id, user_id, memory_chunk_text, token_estimate, version, created_at, updated_at
                    FROM core_platform_assistant_memory
                    WHERE tenant_id = %s AND user_id = %s
                    LIMIT 1
                    """,
                    (tenant_id, user_id),
                )
                row = cur.fetchone()
                if not row:
                    return None
                return PlatformAssistantMemoryRecord(
                    tenant_id=str(row["tenant_id"]),
                    user_id=str(row["user_id"]),
                    memory_chunk_text=str(row.get("memory_chunk_text", "") or ""),
                    token_estimate=int(row.get("token_estimate") or 0),
                    version=int(row.get("version") or 1),
                    created_at=str(row["created_at"]),
                    updated_at=str(row["updated_at"]),
                )

    def upsert_platform_assistant_memory(
        self,
        *,
        tenant_id: str,
        user_id: str,
        memory_chunk_text: str,
        token_estimate: int,
        expected_version: Optional[int] = None,
    ) -> bool:
        with self._conn() as conn:
            with conn.cursor() as cur:
                if expected_version is None:
                    cur.execute(
                        """
                        INSERT INTO core_platform_assistant_memory (
                            tenant_id, user_id, memory_chunk_text, token_estimate, version, created_at, updated_at
                        ) VALUES (
                            %(tenant_id)s, %(user_id)s, %(memory_chunk_text)s, %(token_estimate)s, 1, NOW(), NOW()
                        )
                        ON CONFLICT (tenant_id, user_id) DO UPDATE SET
                            memory_chunk_text = EXCLUDED.memory_chunk_text,
                            token_estimate = EXCLUDED.token_estimate,
                            version = core_platform_assistant_memory.version + 1,
                            updated_at = NOW();
                        """,
                        {
                            "tenant_id": tenant_id,
                            "user_id": user_id,
                            "memory_chunk_text": memory_chunk_text,
                            "token_estimate": max(0, int(token_estimate)),
                        },
                    )
                else:
                    cur.execute(
                        """
                        UPDATE core_platform_assistant_memory
                        SET memory_chunk_text = %s,
                            token_estimate = %s,
                            version = version + 1,
                            updated_at = NOW()
                        WHERE tenant_id = %s AND user_id = %s AND version = %s
                        """,
                        (
                            memory_chunk_text,
                            max(0, int(token_estimate)),
                            tenant_id,
                            user_id,
                            int(expected_version),
                        ),
                    )
                    if cur.rowcount == 0:
                        conn.rollback()
                        return False
                conn.commit()
                return True

    def append_memory_event(
        self,
        *,
        event_id: str,
        tenant_id: str,
        event_type: str,
        payload: Optional[Dict[str, Any]] = None,
        user_id: Optional[str] = None,
        chat_id: Optional[str] = None,
    ) -> None:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO core_memory_events (
                        event_id, tenant_id, user_id, chat_id, event_type, payload_json, created_at
                    ) VALUES (
                        %s, %s, %s, %s, %s, %s::jsonb, NOW()
                    )
                    ON CONFLICT (event_id) DO NOTHING;
                    """,
                    (
                        event_id,
                        tenant_id,
                        user_id,
                        chat_id,
                        event_type,
                        json.dumps(payload or {}),
                    ),
                )
                conn.commit()

    def upsert_publisher_application(
        self,
        *,
        application_id: str,
        user_id: str,
        tenant_id: str,
        status: str,
        answers: Dict[str, Any],
    ) -> None:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO core_publisher_applications (
                        application_id, user_id, tenant_id, status, answers_json, updated_at
                    ) VALUES (
                        %(application_id)s, %(user_id)s, %(tenant_id)s, %(status)s, %(answers)s::jsonb, NOW()
                    )
                    ON CONFLICT ON CONSTRAINT core_publisher_applications_user_unique DO UPDATE SET
                        application_id = EXCLUDED.application_id,
                        tenant_id = EXCLUDED.tenant_id,
                        status = EXCLUDED.status,
                        answers_json = EXCLUDED.answers_json,
                        admin_remarks = NULL,
                        reviewed_by_user_id = NULL,
                        reviewed_at = NULL,
                        updated_at = NOW();
                    """,
                    {
                        "application_id": application_id,
                        "user_id": user_id,
                        "tenant_id": tenant_id,
                        "status": status,
                        "answers": json.dumps(answers or {}),
                    },
                )
                conn.commit()

    def get_publisher_application_by_user(self, user_id: str) -> Optional[Dict[str, Any]]:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT application_id, user_id, tenant_id, status, answers_json, admin_remarks,
                           reviewed_by_user_id,
                           reviewed_at::text, created_at::text, updated_at::text
                    FROM core_publisher_applications
                    WHERE user_id = %s
                    LIMIT 1;
                    """,
                    (user_id,),
                )
                row = cur.fetchone()
        if not row:
            return None
        return self._row_publisher_application(row)

    def get_publisher_application_by_id(self, application_id: str) -> Optional[Dict[str, Any]]:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT application_id, user_id, tenant_id, status, answers_json, admin_remarks,
                           reviewed_by_user_id,
                           reviewed_at::text, created_at::text, updated_at::text
                    FROM core_publisher_applications
                    WHERE application_id = %s
                    LIMIT 1;
                    """,
                    (application_id,),
                )
                row = cur.fetchone()
        if not row:
            return None
        return self._row_publisher_application(row)

    def list_publisher_applications(self, *, status: Optional[str] = None) -> List[Dict[str, Any]]:
        with self._conn() as conn:
            with conn.cursor() as cur:
                if status:
                    cur.execute(
                        """
                        SELECT application_id, user_id, tenant_id, status, answers_json, admin_remarks,
                               reviewed_by_user_id,
                               reviewed_at::text, created_at::text, updated_at::text
                        FROM core_publisher_applications
                        WHERE status = %s
                        ORDER BY created_at DESC;
                        """,
                        (status,),
                    )
                else:
                    cur.execute(
                        """
                        SELECT application_id, user_id, tenant_id, status, answers_json, admin_remarks,
                               reviewed_by_user_id,
                               reviewed_at::text, created_at::text, updated_at::text
                        FROM core_publisher_applications
                        ORDER BY created_at DESC;
                        """,
                    )
                rows = cur.fetchall()
        return [self._row_publisher_application(r) for r in rows]

    @staticmethod
    def _row_publisher_application(row: Dict[str, Any]) -> Dict[str, Any]:
        aj = row.get("answers_json")
        if isinstance(aj, str):
            try:
                aj = json.loads(aj)
            except Exception:
                aj = {}
        return {
            "application_id": str(row.get("application_id", "")),
            "user_id": str(row.get("user_id", "")),
            "tenant_id": str(row.get("tenant_id", "")),
            "status": str(row.get("status", "")),
            "answers": aj if isinstance(aj, dict) else {},
            "admin_remarks": row.get("admin_remarks"),
            "reviewed_by_user_id": row.get("reviewed_by_user_id"),
            "reviewed_at": row.get("reviewed_at"),
            "created_at": row.get("created_at"),
            "updated_at": row.get("updated_at"),
        }

    def update_publisher_application_review(
        self,
        *,
        application_id: str,
        status: str,
        admin_remarks: Optional[str],
        reviewed_by_user_id: str,
    ) -> bool:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE core_publisher_applications
                    SET status = %s,
                        admin_remarks = %s,
                        reviewed_by_user_id = %s,
                        reviewed_at = NOW(),
                        updated_at = NOW()
                    WHERE application_id = %s;
                    """,
                    (status, admin_remarks, reviewed_by_user_id, application_id),
                )
                updated = cur.rowcount > 0
                conn.commit()
        return updated
