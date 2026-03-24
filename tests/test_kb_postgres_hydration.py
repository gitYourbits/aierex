"""Postgres-backed document rows hydrate runtime + API KB index (async worker / API split)."""

from __future__ import annotations

from expertease.web_api import (
    _core_store_row_to_runtime_document,
    _ensure_scoped_documents_ingested_into_kb,
    _kb_has_atoms_for_doc,
    _merge_postgres_documents_into_runtime,
)


def test_core_store_row_to_runtime_document_extracted_text() -> None:
    row = {
        "doc_id": "d-abc123",
        "kb_id": "kb-1",
        "tenant_id": "t-1",
        "filename": "nda.pdf",
        "content_type": "application/pdf",
        "status": "queued",
        "metadata_json": {"title": "NDA", "file_type": "pdf", "file_size_kb": 12},
        "extraction_json": {"status": "ok", "char_count": 100, "extracted_text": "Confidential: secret terms here."},
        "pageindex_json": {"doc_summary": "NDA summary", "sections": [{"title": "S1", "summary": "x"}]},
        "created_at": "2025-01-01T00:00:00Z",
        "updated_at": "2025-01-01T00:00:00Z",
    }
    doc = _core_store_row_to_runtime_document(row)
    assert doc["doc_id"] == "d-abc123"
    assert "secret terms" in doc["extracted_text"]
    assert doc["pageindex"]["doc_summary"] == "NDA summary"


def test_merge_and_hydrate_idempotent() -> None:
    from expertease.web_api import WebApiState, _build_service

    state = _build_service()
    state.core_store = None  # type: ignore[assignment]

    class FakeStore:
        def list_documents(self, kb_id: str):
            return [
                {
                    "doc_id": "d-x",
                    "kb_id": kb_id,
                    "tenant_id": "u1",
                    "filename": "a.txt",
                    "content_type": "text/plain",
                    "status": "indexed",
                    "metadata_json": {"title": "A"},
                    "extraction_json": {"status": "ok", "char_count": 20, "extracted_text": "alpha beta gamma document content."},
                    "pageindex_json": {},
                    "created_at": "2025-01-01T00:00:00Z",
                    "updated_at": "2025-01-01T00:00:00Z",
                }
            ]

    state.core_store = FakeStore()  # type: ignore[assignment]
    state.kb_records["kb-test"] = {"kb_id": "kb-test", "tenant_id": "u1", "owner_id": "u1"}

    _merge_postgres_documents_into_runtime(state, ["kb-test"])
    assert any(d.get("doc_id") == "d-x" for d in state.documents.get("kb-test", []))

    _ensure_scoped_documents_ingested_into_kb(state, ["kb-test"])
    assert _kb_has_atoms_for_doc(state.service.kb, "d-x")

    _ensure_scoped_documents_ingested_into_kb(state, ["kb-test"])
    n1 = len(state.service.kb.atom_store.list_ids())
    _ensure_scoped_documents_ingested_into_kb(state, ["kb-test"])
    n2 = len(state.service.kb.atom_store.list_ids())
    assert n1 == n2
