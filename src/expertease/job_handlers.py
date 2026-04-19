from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from expertease.adapters.pageindex_adapter import PageIndexAdapter

_log = logging.getLogger("expertease.job_handlers")
from expertease.adapters.postgres_core_store import PostgresCoreStore
from expertease.core.kb import KnowledgeBase
from expertease.document_extract import extract_upload_text
from expertease.jobs import Job
from expertease.ocr_provider import build_ocr_provider

_PAGEINDEX_ADAPTER = PageIndexAdapter()


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class IngestionJobHandler:
    def __init__(self, kb: KnowledgeBase, *, core_store: Optional[PostgresCoreStore] = None) -> None:
        self._kb = kb
        self._core_store = core_store

    def __call__(self, job: Job) -> None:
        if job.payload.get("deferred_extraction"):
            self._ingest_deferred_upload(job)
            return

        documents = job.payload.get("documents", [])
        source = job.payload.get("source")
        tenant_id = job.payload.get("tenant_id")
        if self._core_store:
            self._core_store.update_ingestion_job_status(
                job_id=job.job_id,
                status="processing",
                attempts=job.attempts,
                last_error=None,
            )
            doc_id_proc = str(job.payload.get("doc_id") or "").strip()
            if doc_id_proc:
                self._core_store.update_document_status(doc_id=doc_id_proc, status="processing")
        if not documents:
            raise ValueError("Ingestion job missing documents")
        if tenant_id:
            source = f"{source or ''}tenant:{tenant_id}"
        self._kb.ingest(documents, source=source)
        if hasattr(self._kb, "metadata_store") and self._kb.metadata_store and tenant_id:
            self._kb.metadata_store.put_document(
                f"job-{job.job_id}",
                {"tenant_id": tenant_id, "source": source, "count": len(documents)},
            )
        if self._core_store:
            self._core_store.update_ingestion_job_status(
                job_id=job.job_id,
                status="indexed",
                attempts=job.attempts,
                last_error=None,
            )
            doc_id = str(job.payload.get("doc_id") or "").strip()
            if doc_id:
                self._core_store.update_document_status(doc_id=doc_id, status="indexed")

    def _ingest_deferred_upload(self, job: Job) -> None:
        """Extract text + OCR in the worker from stored bytes; then index (API returned immediately)."""
        payload: Dict[str, Any] = dict(job.payload or {})
        doc_id = str(payload.get("doc_id") or "").strip()
        kb_id = str(payload.get("kb_id") or "").strip()
        tenant_id = str(payload.get("tenant_id") or "").strip()
        source = str(payload.get("source") or "").strip()
        filename = str(payload.get("filename") or "uploaded")
        content_type = payload.get("content_type")
        title = str(payload.get("title") or filename.rsplit(".", 1)[0])
        file_type = str(payload.get("file_type") or (filename.rsplit(".", 1)[-1] if "." in filename else "file"))
        try:
            file_size_kb = max(1, int(payload.get("file_size_kb") or 1))
        except (TypeError, ValueError):
            file_size_kb = 1
        uploaded_at = str(payload.get("uploaded_at") or _now_iso())

        store = self._core_store
        if not store:
            raise ValueError("deferred extraction requires Postgres core store")

        store.update_ingestion_job_status(
            job_id=job.job_id,
            status="processing",
            attempts=job.attempts,
            last_error=None,
        )
        if doc_id:
            store.update_document_status(doc_id=doc_id, status="processing")

        raw = store.get_document_pending_raw(doc_id=doc_id)
        if not raw:
            raise ValueError(f"deferred ingestion missing pending file bytes for doc_id={doc_id}")

        ocr = build_ocr_provider()
        text = extract_upload_text(filename, raw, content_type=content_type, ocr_provider=ocr)
        extraction_status = "ok"
        extracted_char_count = len(text or "")
        if not text.strip():
            text = f"Uploaded file {filename} (text extraction unavailable)."
            extraction_status = "fallback_no_text"
            extracted_char_count = 0
            _log.warning(
                "deferred extraction produced no text: doc_id=%s filename=%s raw_bytes=%s "
                "(check Tesseract PATH, pytesseract, PyMuPDF page render, and EXPERTEASE_OCR_*)",
                doc_id,
                filename,
                len(raw) if raw else 0,
            )

        index_warning = (
            "No extractable text found in uploaded file. Retrieval quality will be low until OCR/text source is provided."
            if extraction_status == "fallback_no_text"
            else None
        )

        pageindex_artifact = _PAGEINDEX_ADAPTER.build_artifact(
            doc_id=doc_id,
            title=title,
            text=text,
            source=source,
        )
        metadata: Dict[str, Any] = {
            "title": title,
            "description": str(pageindex_artifact.get("doc_description") or ""),
            "summary": str(pageindex_artifact.get("doc_summary") or ""),
            "file_type": file_type,
            "file_size_kb": file_size_kb,
            "uploaded_at": uploaded_at,
        }
        extraction: Dict[str, Any] = {
            "status": extraction_status,
            "char_count": extracted_char_count,
            "warning": index_warning,
            "extracted_text": text,
        }
        store.upsert_document(
            doc_id=doc_id,
            kb_id=kb_id,
            tenant_id=tenant_id,
            filename=filename,
            content_type=str(content_type) if content_type is not None else None,
            status="processing",
            metadata=metadata,
            extraction=extraction,
            pageindex=pageindex_artifact,
        )

        src = source
        if tenant_id:
            src = f"{source or ''}tenant:{tenant_id}"
        self._kb.ingest([text], source=src)

        if hasattr(self._kb, "metadata_store") and self._kb.metadata_store and tenant_id:
            self._kb.metadata_store.put_document(
                f"job-{job.job_id}",
                {"tenant_id": tenant_id, "source": src, "count": 1},
            )

        store.clear_document_pending_raw(doc_id=doc_id)
        store.update_ingestion_job_status(
            job_id=job.job_id,
            status="indexed",
            attempts=job.attempts,
            last_error=None,
        )
        store.update_document_status(doc_id=doc_id, status="indexed")
