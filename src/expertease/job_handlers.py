from __future__ import annotations

from expertease.core.kb import KnowledgeBase
from expertease.jobs import Job


class IngestionJobHandler:
    def __init__(self, kb: KnowledgeBase) -> None:
        self._kb = kb

    def __call__(self, job: Job) -> None:
        documents = job.payload.get("documents", [])
        source = job.payload.get("source")
        tenant_id = job.payload.get("tenant_id")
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