from __future__ import annotations

from typing import Optional

from expertease.adapters.postgres_core_store import PostgresCoreStore
from expertease.core.kb import KnowledgeBase
from expertease.jobs import Job


class IngestionJobHandler:
    def __init__(self, kb: KnowledgeBase, *, core_store: Optional[PostgresCoreStore] = None) -> None:
        self._kb = kb
        self._core_store = core_store

    def __call__(self, job: Job) -> None:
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