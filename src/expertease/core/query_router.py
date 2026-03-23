from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, List, Optional

from expertease.pageindex import PageIndexEngine


@dataclass(frozen=True)
class RoutedQuery:
    route: str
    payload: Dict[str, Any]


class DeterministicQueryRouter:
    """
    Deterministic high-priority query router for specialized KB flows.
    """

    def __init__(self, pageindex_engine: Optional[PageIndexEngine] = None) -> None:
        self._pageindex = pageindex_engine or PageIndexEngine()

    def route(
        self,
        *,
        query_text: str,
        docs: List[Dict[str, Any]],
        explicit_doc_ids: Optional[List[str]] = None,
    ) -> RoutedQuery:
        intent = self._pageindex.detect_intent(query_text)
        if intent.list_docs:
            items = []
            for doc in docs:
                meta = dict(doc.get("metadata") or {})
                items.append(
                    {
                        "doc_id": str(doc.get("doc_id", "")),
                        "title": str(doc.get("title") or doc.get("filename") or "Untitled"),
                        "description": str(meta.get("description") or doc.get("description") or ""),
                        "summary": str(meta.get("summary") or doc.get("summary") or ""),
                    }
                )
            return RoutedQuery(route="docs_metadata_listing", payload={"documents": items})

        selected = self._pageindex.select(
            query_text=query_text,
            docs=docs,
            explicit_doc_ids=explicit_doc_ids,
            doc_limit=6,
            per_doc_limit=5,
        )
        if intent.summarize_doc:
            return RoutedQuery(
                route="full_doc_summarize",
                payload={
                    "selected_doc_ids": selected.selected_doc_ids,
                    "instructions": "Summarize the complete selected document(s), not only snippets.",
                },
            )
        if intent.rewrite_doc:
            return RoutedQuery(
                route="full_doc_rewrite",
                payload={
                    "selected_doc_ids": selected.selected_doc_ids,
                    "instructions": (
                        "Rewrite the complete selected document(s) with user constraints. "
                        "Preserve factual fidelity and structure unless user asks otherwise."
                    ),
                },
            )
        if intent.compare_docs:
            return RoutedQuery(
                route="doc_compare",
                payload={
                    "selected_doc_ids": selected.selected_doc_ids,
                    "selected_sections": selected.selected_sections,
                },
            )
        return RoutedQuery(
            route="default_rag",
            payload={
                "selected_doc_ids": selected.selected_doc_ids,
                "selected_sections": selected.selected_sections,
                "selection_rationale": selected.rationale,
            },
        )
