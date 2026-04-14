from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, List, Optional

from expertease.memory.detectors import detect_rethink_signal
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
        intent_query_text: Optional[str] = None,
        docs: List[Dict[str, Any]],
        explicit_doc_ids: Optional[List[str]] = None,
        recent_messages: Optional[List[Dict[str, Any]]] = None,
    ) -> RoutedQuery:
        q_norm = (query_text or "").strip().lower()
        intent_text = (intent_query_text or query_text or "").strip()
        recent_user_msgs = [m for m in (recent_messages or []) if str(m.get("role", "")) == "user"]
        rethink_streak = False
        if len(recent_user_msgs) >= 2:
            rethink_streak = all(detect_rethink_signal(str(x.get("content", ""))) for x in recent_user_msgs[-2:])
        if detect_rethink_signal(intent_text) or rethink_streak:
            # Memory-first path, retriever optional depending on explicit ask.
            if any(tok in q_norm for tok in ("new evidence", "from docs", "search docs", "retrieve")):
                return RoutedQuery(route="memory_plus_retrieve", payload={"reason": "rethink_with_retrieval_hint"})
            return RoutedQuery(route="memory_only_rethink", payload={"reason": "rethink_signal"})

        intent = self._pageindex.detect_intent(
            intent_text,
            explicit_doc_ids=explicit_doc_ids,
            catalog_doc_count=len(docs),
        )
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
