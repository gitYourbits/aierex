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
                    ALTER TABLE core_documents ADD COLUMN IF NOT EXISTS ingestion_raw_pending BYTEA;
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
                    CREATE INDEX IF NOT EXISTS idx_core_ingestion_jobs_kb_updated
                    ON core_ingestion_jobs (kb_id, updated_at DESC);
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
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS core_billing_wallets (
                        user_id TEXT PRIMARY KEY,
                        purchased_credits INT NOT NULL DEFAULT 0,
                        purchased_credits_used INT NOT NULL DEFAULT 0,
                        trial_credits_daily INT NOT NULL DEFAULT 15,
                        trial_credits_used_today INT NOT NULL DEFAULT 0,
                        trial_credits_reset_date DATE NOT NULL DEFAULT ((NOW() AT TIME ZONE 'UTC')::date),
                        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    );
                    """
                )
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS core_billing_purchase_lots (
                        lot_id TEXT PRIMARY KEY,
                        user_id TEXT NOT NULL,
                        credits_added INT NOT NULL,
                        unit_price_cents INT NOT NULL,
                        subtotal_cents INT NOT NULL,
                        tax_cents INT NOT NULL DEFAULT 0,
                        gateway_fee_cents INT NOT NULL DEFAULT 0,
                        total_cents INT NOT NULL,
                        currency TEXT NOT NULL DEFAULT 'USD',
                        region_code TEXT NOT NULL DEFAULT 'GLOBAL',
                        status TEXT NOT NULL DEFAULT 'pending',
                        payment_provider TEXT NOT NULL DEFAULT 'coming_soon',
                        metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    );
                    """
                )
                cur.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_core_billing_lots_user_created
                    ON core_billing_purchase_lots (user_id, created_at DESC);
                    """
                )
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS core_billing_usage_debits (
                        debit_id TEXT PRIMARY KEY,
                        user_id TEXT NOT NULL,
                        tenant_id TEXT NOT NULL,
                        query_id TEXT NOT NULL,
                        chat_id TEXT,
                        kb_id TEXT,
                        owner_user_id TEXT,
                        debit_credits INT NOT NULL,
                        debit_source TEXT NOT NULL,
                        input_tokens INT NOT NULL DEFAULT 0,
                        output_tokens INT NOT NULL DEFAULT 0,
                        total_tokens INT NOT NULL DEFAULT 0,
                        idempotency_key TEXT NOT NULL,
                        metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                        CONSTRAINT core_billing_usage_debits_idempotency_unique UNIQUE (idempotency_key)
                    );
                    """
                )
                cur.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_core_billing_debits_user_created
                    ON core_billing_usage_debits (user_id, created_at DESC);
                    """
                )
                cur.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_core_billing_debits_owner_created
                    ON core_billing_usage_debits (owner_user_id, created_at DESC);
                    """
                )
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS core_billing_publisher_earnings (
                        earning_id TEXT PRIMARY KEY,
                        publisher_user_id TEXT NOT NULL,
                        consumer_user_id TEXT NOT NULL,
                        lot_id TEXT NOT NULL,
                        debit_id TEXT NOT NULL,
                        usage_share_pct DOUBLE PRECISION NOT NULL,
                        payout_rate_pct INT NOT NULL,
                        gross_cents INT NOT NULL,
                        payout_cents INT NOT NULL,
                        metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                        CONSTRAINT core_billing_publisher_earnings_unique UNIQUE (lot_id, debit_id, publisher_user_id)
                    );
                    """
                )
                cur.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_core_billing_earnings_publisher_created
                    ON core_billing_publisher_earnings (publisher_user_id, created_at DESC);
                    """
                )
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS core_billing_payout_profiles (
                        publisher_user_id TEXT PRIMARY KEY,
                        account_holder_name TEXT NOT NULL DEFAULT '',
                        bank_name TEXT NOT NULL DEFAULT '',
                        account_last4 TEXT NOT NULL DEFAULT '',
                        ifsc_or_routing_hint TEXT NOT NULL DEFAULT '',
                        country_code TEXT NOT NULL DEFAULT 'IN',
                        verification_status TEXT NOT NULL DEFAULT 'pending',
                        notes TEXT NOT NULL DEFAULT '',
                        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    );
                    """
                )
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS core_analytics_events (
                        event_id TEXT PRIMARY KEY,
                        event_type TEXT NOT NULL,
                        tenant_id TEXT NOT NULL,
                        actor_id TEXT NOT NULL,
                        actor_role TEXT NOT NULL DEFAULT '',
                        kb_id TEXT NOT NULL DEFAULT '',
                        chat_id TEXT NOT NULL DEFAULT '',
                        thread_id TEXT NOT NULL DEFAULT '',
                        source TEXT NOT NULL DEFAULT 'api',
                        metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    );
                    """
                )
                cur.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_core_analytics_events_created
                    ON core_analytics_events (created_at DESC);
                    """
                )
                cur.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_core_analytics_events_type_created
                    ON core_analytics_events (event_type, created_at DESC);
                    """
                )
                cur.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_core_analytics_events_tenant_created
                    ON core_analytics_events (tenant_id, created_at DESC);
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

    def delete_kb_document_cascade(self, *, kb_id: str, doc_id: str) -> None:
        """Remove core row, pending bytes, and ingestion jobs targeting this document."""
        kid = str(kb_id or "").strip()
        did = str(doc_id or "").strip()
        if not kid or not did:
            return
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    DELETE FROM core_ingestion_jobs
                    WHERE kb_id = %s
                      AND COALESCE(payload_json->>'doc_id', '') = %s
                    """,
                    (kid, did),
                )
                cur.execute(
                    "DELETE FROM core_documents WHERE kb_id = %s AND doc_id = %s",
                    (kid, did),
                )
            conn.commit()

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

    def set_document_pending_raw(self, *, doc_id: str, raw: bytes) -> None:
        """Store uploaded file bytes until the ingestion worker finishes OCR/extraction."""
        did = str(doc_id or "").strip()
        if not did:
            return
        data = raw if raw else b""
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE core_documents
                    SET ingestion_raw_pending = %s, updated_at = NOW()
                    WHERE doc_id = %s
                    """,
                    (data, did),
                )
            conn.commit()

    def get_document_pending_raw(self, *, doc_id: str) -> Optional[bytes]:
        """Read pending bytes without clearing (worker retries must be idempotent until success)."""
        did = str(doc_id or "").strip()
        if not did:
            return None
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT ingestion_raw_pending FROM core_documents WHERE doc_id = %s LIMIT 1",
                    (did,),
                )
                row = cur.fetchone()
                if not row:
                    return None
                val = row.get("ingestion_raw_pending")
                if val is None:
                    return None
                if isinstance(val, memoryview):
                    return val.tobytes()
                return bytes(val)

    def clear_document_pending_raw(self, *, doc_id: str) -> None:
        """Clear stored bytes after successful extraction and indexing."""
        did = str(doc_id or "").strip()
        if not did:
            return
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE core_documents
                    SET ingestion_raw_pending = NULL, updated_at = NOW()
                    WHERE doc_id = %s
                    """,
                    (did,),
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

    def list_ingestion_jobs_for_kb(self, kb_id: str, *, limit: int = 100) -> List[Dict[str, Any]]:
        """Jobs for this desk, oldest first (timeline order)."""
        kid = str(kb_id or "").strip()
        if not kid:
            return []
        lim = max(1, min(int(limit), 200))
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT job_id, kb_id, tenant_id, status, payload_json, idempotency_key,
                           attempts, last_error, created_at, updated_at
                    FROM core_ingestion_jobs
                    WHERE kb_id = %s
                    ORDER BY created_at ASC
                    LIMIT %s
                    """,
                    (kid, lim),
                )
                return list(cur.fetchall())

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

    def get_or_create_billing_wallet(self, *, user_id: str, trial_credits_daily: int = 15) -> Dict[str, Any]:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO core_billing_wallets (
                        user_id, purchased_credits, purchased_credits_used, trial_credits_daily,
                        trial_credits_used_today, trial_credits_reset_date, updated_at
                    ) VALUES (%s, 0, 0, %s, 0, ((NOW() AT TIME ZONE 'UTC')::date), NOW())
                    ON CONFLICT (user_id) DO NOTHING;
                    """,
                    (user_id, max(1, int(trial_credits_daily))),
                )
                cur.execute(
                    """
                    UPDATE core_billing_wallets
                    SET trial_credits_used_today = CASE WHEN trial_credits_reset_date <> ((NOW() AT TIME ZONE 'UTC')::date) THEN 0 ELSE trial_credits_used_today END,
                        trial_credits_reset_date = CASE WHEN trial_credits_reset_date <> ((NOW() AT TIME ZONE 'UTC')::date) THEN ((NOW() AT TIME ZONE 'UTC')::date) ELSE trial_credits_reset_date END,
                        updated_at = NOW()
                    WHERE user_id = %s
                    """,
                    (user_id,),
                )
                cur.execute(
                    """
                    SELECT user_id, purchased_credits, purchased_credits_used, trial_credits_daily,
                           trial_credits_used_today, trial_credits_reset_date::text, updated_at::text
                    FROM core_billing_wallets
                    WHERE user_id = %s
                    LIMIT 1
                    """,
                    (user_id,),
                )
                row = cur.fetchone() or {}
            conn.commit()
        return dict(row)

    def update_billing_wallet_balances(
        self,
        *,
        user_id: str,
        purchased_delta: int = 0,
        purchased_used_delta: int = 0,
        trial_used_delta: int = 0,
        trial_credits_daily: Optional[int] = None,
    ) -> Dict[str, Any]:
        _ = self.get_or_create_billing_wallet(user_id=user_id, trial_credits_daily=trial_credits_daily or 15)
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE core_billing_wallets
                    SET purchased_credits = GREATEST(0, purchased_credits + %s),
                        purchased_credits_used = GREATEST(0, purchased_credits_used + %s),
                        trial_credits_daily = COALESCE(%s, trial_credits_daily),
                        trial_credits_used_today = GREATEST(0, trial_credits_used_today + %s),
                        updated_at = NOW()
                    WHERE user_id = %s
                    """,
                    (
                        int(purchased_delta),
                        int(purchased_used_delta),
                        int(trial_credits_daily) if trial_credits_daily is not None else None,
                        int(trial_used_delta),
                        user_id,
                    ),
                )
                cur.execute(
                    """
                    SELECT user_id, purchased_credits, purchased_credits_used, trial_credits_daily,
                           trial_credits_used_today, trial_credits_reset_date::text, updated_at::text
                    FROM core_billing_wallets
                    WHERE user_id = %s
                    LIMIT 1
                    """,
                    (user_id,),
                )
                row = cur.fetchone() or {}
            conn.commit()
        return dict(row)

    def insert_billing_purchase_lot(self, **row: Any) -> Dict[str, Any]:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO core_billing_purchase_lots (
                        lot_id, user_id, credits_added, unit_price_cents, subtotal_cents, tax_cents, gateway_fee_cents,
                        total_cents, currency, region_code, status, payment_provider, metadata_json, created_at, updated_at
                    ) VALUES (
                        %(lot_id)s, %(user_id)s, %(credits_added)s, %(unit_price_cents)s, %(subtotal_cents)s, %(tax_cents)s, %(gateway_fee_cents)s,
                        %(total_cents)s, %(currency)s, %(region_code)s, %(status)s, %(payment_provider)s, %(metadata)s::jsonb, NOW(), NOW()
                    )
                    RETURNING lot_id, user_id, credits_added, unit_price_cents, subtotal_cents, tax_cents, gateway_fee_cents,
                              total_cents, currency, region_code, status, payment_provider, metadata_json,
                              created_at::text, updated_at::text;
                    """,
                    {
                        "lot_id": row["lot_id"],
                        "user_id": row["user_id"],
                        "credits_added": int(row.get("credits_added") or 0),
                        "unit_price_cents": int(row.get("unit_price_cents") or 0),
                        "subtotal_cents": int(row.get("subtotal_cents") or 0),
                        "tax_cents": int(row.get("tax_cents") or 0),
                        "gateway_fee_cents": int(row.get("gateway_fee_cents") or 0),
                        "total_cents": int(row.get("total_cents") or 0),
                        "currency": str(row.get("currency") or "USD"),
                        "region_code": str(row.get("region_code") or "GLOBAL"),
                        "status": str(row.get("status") or "pending"),
                        "payment_provider": str(row.get("payment_provider") or "coming_soon"),
                        "metadata": json.dumps(row.get("metadata") or {}),
                    },
                )
                out = cur.fetchone() or {}
            conn.commit()
        return {
            "lot_id": str(out.get("lot_id", "")),
            "user_id": str(out.get("user_id", "")),
            "credits_added": int(out.get("credits_added") or 0),
            "unit_price_cents": int(out.get("unit_price_cents") or 0),
            "subtotal_cents": int(out.get("subtotal_cents") or 0),
            "tax_cents": int(out.get("tax_cents") or 0),
            "gateway_fee_cents": int(out.get("gateway_fee_cents") or 0),
            "total_cents": int(out.get("total_cents") or 0),
            "currency": str(out.get("currency") or "USD"),
            "region_code": str(out.get("region_code") or "GLOBAL"),
            "status": str(out.get("status") or "pending"),
            "payment_provider": str(out.get("payment_provider") or "coming_soon"),
            "metadata": dict(out.get("metadata_json") or {}),
            "created_at": str(out.get("created_at") or ""),
            "updated_at": str(out.get("updated_at") or ""),
        }

    def list_billing_purchase_lots(self, *, user_id: str, limit: int = 100) -> List[Dict[str, Any]]:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT lot_id, user_id, credits_added, unit_price_cents, subtotal_cents, tax_cents, gateway_fee_cents,
                           total_cents, currency, region_code, status, payment_provider, metadata_json,
                           created_at::text, updated_at::text
                    FROM core_billing_purchase_lots
                    WHERE user_id = %s
                    ORDER BY created_at DESC
                    LIMIT %s
                    """,
                    (user_id, max(1, min(limit, 1000))),
                )
                rows = cur.fetchall()
        return [
            {
                "lot_id": str(r.get("lot_id", "")),
                "user_id": str(r.get("user_id", "")),
                "credits_added": int(r.get("credits_added") or 0),
                "unit_price_cents": int(r.get("unit_price_cents") or 0),
                "subtotal_cents": int(r.get("subtotal_cents") or 0),
                "tax_cents": int(r.get("tax_cents") or 0),
                "gateway_fee_cents": int(r.get("gateway_fee_cents") or 0),
                "total_cents": int(r.get("total_cents") or 0),
                "currency": str(r.get("currency") or "USD"),
                "region_code": str(r.get("region_code") or "GLOBAL"),
                "status": str(r.get("status") or "pending"),
                "payment_provider": str(r.get("payment_provider") or "coming_soon"),
                "metadata": dict(r.get("metadata_json") or {}),
                "created_at": str(r.get("created_at") or ""),
                "updated_at": str(r.get("updated_at") or ""),
            }
            for r in rows
        ]

    def list_billing_purchase_lots_global(self, *, limit: int = 50000) -> List[Dict[str, Any]]:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT lot_id, user_id, credits_added, unit_price_cents, subtotal_cents, tax_cents, gateway_fee_cents,
                           total_cents, currency, region_code, status, payment_provider, metadata_json,
                           created_at::text, updated_at::text
                    FROM core_billing_purchase_lots
                    ORDER BY created_at DESC
                    LIMIT %s
                    """,
                    (max(1, min(limit, 200000)),),
                )
                rows = cur.fetchall()
        return [
            {
                "lot_id": str(r.get("lot_id", "")),
                "user_id": str(r.get("user_id", "")),
                "credits_added": int(r.get("credits_added") or 0),
                "unit_price_cents": int(r.get("unit_price_cents") or 0),
                "subtotal_cents": int(r.get("subtotal_cents") or 0),
                "tax_cents": int(r.get("tax_cents") or 0),
                "gateway_fee_cents": int(r.get("gateway_fee_cents") or 0),
                "total_cents": int(r.get("total_cents") or 0),
                "currency": str(r.get("currency") or "USD"),
                "region_code": str(r.get("region_code") or "GLOBAL"),
                "status": str(r.get("status") or "pending"),
                "payment_provider": str(r.get("payment_provider") or "coming_soon"),
                "metadata": dict(r.get("metadata_json") or {}),
                "created_at": str(r.get("created_at") or ""),
                "updated_at": str(r.get("updated_at") or ""),
            }
            for r in rows
        ]

    def insert_billing_usage_debit(self, **row: Any) -> Dict[str, Any]:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO core_billing_usage_debits (
                        debit_id, user_id, tenant_id, query_id, chat_id, kb_id, owner_user_id, debit_credits,
                        debit_source, input_tokens, output_tokens, total_tokens, idempotency_key, metadata_json, created_at
                    ) VALUES (
                        %(debit_id)s, %(user_id)s, %(tenant_id)s, %(query_id)s, %(chat_id)s, %(kb_id)s, %(owner_user_id)s, %(debit_credits)s,
                        %(debit_source)s, %(input_tokens)s, %(output_tokens)s, %(total_tokens)s, %(idempotency_key)s, %(metadata)s::jsonb, NOW()
                    )
                    ON CONFLICT (idempotency_key) DO UPDATE SET metadata_json = EXCLUDED.metadata_json
                    RETURNING debit_id, user_id, tenant_id, query_id, chat_id, kb_id, owner_user_id, debit_credits,
                              debit_source, input_tokens, output_tokens, total_tokens, idempotency_key, metadata_json, created_at::text;
                    """,
                    {
                        "debit_id": str(row["debit_id"]),
                        "user_id": str(row["user_id"]),
                        "tenant_id": str(row["tenant_id"]),
                        "query_id": str(row.get("query_id") or ""),
                        "chat_id": row.get("chat_id"),
                        "kb_id": row.get("kb_id"),
                        "owner_user_id": row.get("owner_user_id"),
                        "debit_credits": int(row.get("debit_credits") or 0),
                        "debit_source": str(row.get("debit_source") or "purchased"),
                        "input_tokens": int(row.get("input_tokens") or 0),
                        "output_tokens": int(row.get("output_tokens") or 0),
                        "total_tokens": int(row.get("total_tokens") or 0),
                        "idempotency_key": str(row.get("idempotency_key") or ""),
                        "metadata": json.dumps(row.get("metadata") or {}),
                    },
                )
                out = cur.fetchone() or {}
            conn.commit()
        out["metadata"] = dict(out.pop("metadata_json", {}) or {})
        return dict(out)

    def list_billing_usage_debits(self, *, user_id: str, limit: int = 500) -> List[Dict[str, Any]]:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT debit_id, user_id, tenant_id, query_id, chat_id, kb_id, owner_user_id, debit_credits,
                           debit_source, input_tokens, output_tokens, total_tokens, idempotency_key, metadata_json, created_at::text
                    FROM core_billing_usage_debits
                    WHERE user_id = %s
                    ORDER BY created_at DESC
                    LIMIT %s
                    """,
                    (user_id, max(1, min(limit, 5000))),
                )
                rows = cur.fetchall()
        return [{**dict(r), "metadata": dict(r.get("metadata_json") or {})} for r in rows]

    def insert_billing_publisher_earning(self, **row: Any) -> Dict[str, Any]:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO core_billing_publisher_earnings (
                        earning_id, publisher_user_id, consumer_user_id, lot_id, debit_id, usage_share_pct,
                        payout_rate_pct, gross_cents, payout_cents, metadata_json, created_at
                    ) VALUES (
                        %(earning_id)s, %(publisher_user_id)s, %(consumer_user_id)s, %(lot_id)s, %(debit_id)s, %(usage_share_pct)s,
                        %(payout_rate_pct)s, %(gross_cents)s, %(payout_cents)s, %(metadata)s::jsonb, NOW()
                    )
                    ON CONFLICT (lot_id, debit_id, publisher_user_id) DO UPDATE SET
                        usage_share_pct = EXCLUDED.usage_share_pct,
                        payout_rate_pct = EXCLUDED.payout_rate_pct,
                        gross_cents = EXCLUDED.gross_cents,
                        payout_cents = EXCLUDED.payout_cents,
                        metadata_json = EXCLUDED.metadata_json
                    RETURNING earning_id, publisher_user_id, consumer_user_id, lot_id, debit_id, usage_share_pct,
                              payout_rate_pct, gross_cents, payout_cents, metadata_json, created_at::text;
                    """,
                    {
                        "earning_id": str(row["earning_id"]),
                        "publisher_user_id": str(row["publisher_user_id"]),
                        "consumer_user_id": str(row["consumer_user_id"]),
                        "lot_id": str(row.get("lot_id") or ""),
                        "debit_id": str(row.get("debit_id") or ""),
                        "usage_share_pct": float(row.get("usage_share_pct") or 0.0),
                        "payout_rate_pct": int(row.get("payout_rate_pct") or 0),
                        "gross_cents": int(row.get("gross_cents") or 0),
                        "payout_cents": int(row.get("payout_cents") or 0),
                        "metadata": json.dumps(row.get("metadata") or {}),
                    },
                )
                out = cur.fetchone() or {}
            conn.commit()
        out["metadata"] = dict(out.pop("metadata_json", {}) or {})
        return dict(out)

    def list_billing_publisher_earnings(self, *, publisher_user_id: str, limit: int = 1000) -> List[Dict[str, Any]]:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT earning_id, publisher_user_id, consumer_user_id, lot_id, debit_id, usage_share_pct,
                           payout_rate_pct, gross_cents, payout_cents, metadata_json, created_at::text
                    FROM core_billing_publisher_earnings
                    WHERE publisher_user_id = %s
                    ORDER BY created_at DESC
                    LIMIT %s
                    """,
                    (publisher_user_id, max(1, min(limit, 5000))),
                )
                rows = cur.fetchall()
        return [{**dict(r), "metadata": dict(r.get("metadata_json") or {})} for r in rows]

    def list_billing_publisher_earnings_global(self, *, limit: int = 100000) -> List[Dict[str, Any]]:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT earning_id, publisher_user_id, consumer_user_id, lot_id, debit_id, usage_share_pct,
                           payout_rate_pct, gross_cents, payout_cents, metadata_json, created_at::text
                    FROM core_billing_publisher_earnings
                    ORDER BY created_at DESC
                    LIMIT %s
                    """,
                    (max(1, min(limit, 200000)),),
                )
                rows = cur.fetchall()
        return [{**dict(r), "metadata": dict(r.get("metadata_json") or {})} for r in rows]

    def get_billing_payout_profile(self, *, publisher_user_id: str) -> Optional[Dict[str, Any]]:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT publisher_user_id, account_holder_name, bank_name, account_last4, ifsc_or_routing_hint,
                           country_code, verification_status, notes, updated_at::text
                    FROM core_billing_payout_profiles
                    WHERE publisher_user_id = %s
                    LIMIT 1
                    """,
                    (publisher_user_id,),
                )
                row = cur.fetchone()
        return dict(row) if row else None

    def upsert_billing_payout_profile(self, *, publisher_user_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO core_billing_payout_profiles (
                        publisher_user_id, account_holder_name, bank_name, account_last4, ifsc_or_routing_hint,
                        country_code, verification_status, notes, updated_at
                    ) VALUES (
                        %(publisher_user_id)s, %(account_holder_name)s, %(bank_name)s, %(account_last4)s, %(ifsc_or_routing_hint)s,
                        %(country_code)s, %(verification_status)s, %(notes)s, NOW()
                    )
                    ON CONFLICT (publisher_user_id) DO UPDATE SET
                        account_holder_name = EXCLUDED.account_holder_name,
                        bank_name = EXCLUDED.bank_name,
                        account_last4 = EXCLUDED.account_last4,
                        ifsc_or_routing_hint = EXCLUDED.ifsc_or_routing_hint,
                        country_code = EXCLUDED.country_code,
                        verification_status = EXCLUDED.verification_status,
                        notes = EXCLUDED.notes,
                        updated_at = NOW()
                    RETURNING publisher_user_id, account_holder_name, bank_name, account_last4, ifsc_or_routing_hint,
                              country_code, verification_status, notes, updated_at::text;
                    """,
                    {
                        "publisher_user_id": str(publisher_user_id),
                        "account_holder_name": str(payload.get("account_holder_name", "") or ""),
                        "bank_name": str(payload.get("bank_name", "") or ""),
                        "account_last4": str(payload.get("account_last4", "") or ""),
                        "ifsc_or_routing_hint": str(payload.get("ifsc_or_routing_hint", "") or ""),
                        "country_code": str(payload.get("country_code", "IN") or "IN").upper(),
                        "verification_status": str(payload.get("verification_status", "pending") or "pending"),
                        "notes": str(payload.get("notes", "") or ""),
                    },
                )
                row = cur.fetchone() or {}
            conn.commit()
        return dict(row)

    def insert_analytics_event(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        with self._conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO core_analytics_events (
                        event_id, event_type, tenant_id, actor_id, actor_role, kb_id, chat_id, thread_id, source, metadata_json, created_at
                    ) VALUES (
                        %(event_id)s, %(event_type)s, %(tenant_id)s, %(actor_id)s, %(actor_role)s, %(kb_id)s, %(chat_id)s, %(thread_id)s, %(source)s, %(metadata)s::jsonb, NOW()
                    )
                    ON CONFLICT (event_id) DO UPDATE SET
                        metadata_json = EXCLUDED.metadata_json
                    RETURNING event_id, event_type, tenant_id, actor_id, actor_role, kb_id, chat_id, thread_id, source, metadata_json, created_at::text;
                    """,
                    {
                        "event_id": str(payload.get("event_id") or ""),
                        "event_type": str(payload.get("event_type") or ""),
                        "tenant_id": str(payload.get("tenant_id") or ""),
                        "actor_id": str(payload.get("actor_id") or ""),
                        "actor_role": str(payload.get("actor_role") or ""),
                        "kb_id": str(payload.get("kb_id") or ""),
                        "chat_id": str(payload.get("chat_id") or ""),
                        "thread_id": str(payload.get("thread_id") or ""),
                        "source": str(payload.get("source") or "api"),
                        "metadata": json.dumps(payload.get("metadata") or {}),
                    },
                )
                row = cur.fetchone() or {}
            conn.commit()
        return {**dict(row), "metadata": dict(row.get("metadata_json") or {})}

    def list_analytics_events(
        self,
        *,
        start_iso: Optional[str] = None,
        end_iso: Optional[str] = None,
        event_types: Optional[List[str]] = None,
        limit: int = 50000,
    ) -> List[Dict[str, Any]]:
        with self._conn() as conn:
            with conn.cursor() as cur:
                params: Dict[str, Any] = {"limit": max(1, min(int(limit or 50000), 200000))}
                where: List[str] = ["1=1"]
                if start_iso:
                    where.append("created_at >= %(start_iso)s::timestamptz")
                    params["start_iso"] = str(start_iso)
                if end_iso:
                    where.append("created_at <= %(end_iso)s::timestamptz")
                    params["end_iso"] = str(end_iso)
                if event_types:
                    where.append("event_type = ANY(%(event_types)s)")
                    params["event_types"] = [str(x) for x in event_types]
                sql = f"""
                    SELECT event_id, event_type, tenant_id, actor_id, actor_role, kb_id, chat_id, thread_id, source, metadata_json, created_at::text
                    FROM core_analytics_events
                    WHERE {' AND '.join(where)}
                    ORDER BY created_at DESC
                    LIMIT %(limit)s
                """
                cur.execute(sql, params)
                rows = cur.fetchall()
        return [{**dict(r), "metadata": dict(r.get("metadata_json") or {})} for r in rows]
