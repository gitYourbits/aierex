from __future__ import annotations

from dataclasses import dataclass
import re
from typing import Any, Dict, Iterable, List, Optional


def _tokenize(text: str) -> List[str]:
    return [x for x in re.sub(r"[^a-z0-9]+", " ", (text or "").lower()).split() if x]


def _score(query_tokens: List[str], text: str) -> float:
    if not query_tokens:
        return 0.0
    tset = set(_tokenize(text))
    if not tset:
        return 0.0
    overlap = sum(1 for t in query_tokens if t in tset)
    return overlap / max(1, len(set(query_tokens)))


@dataclass(frozen=True)
class PageIndexQueryIntent:
    list_docs: bool = False
    summarize_doc: bool = False
    rewrite_doc: bool = False
    compare_docs: bool = False


@dataclass(frozen=True)
class PageIndexSelection:
    selected_doc_ids: List[str]
    selected_sections: List[Dict[str, Any]]
    rationale: str


class PageIndexEngine:
    """
    KB-internal doc filtering and section selection.

    This module is vectorless and deterministic by default, designed to keep
    retrieval behavior predictable for production hardening.
    """

    def detect_intent(
        self,
        query_text: str,
        *,
        explicit_doc_ids: Optional[List[str]] = None,
        catalog_doc_count: int = 0,
    ) -> PageIndexQueryIntent:
        q = (query_text or "").strip().lower()
        explicit = [str(x).strip() for x in (explicit_doc_ids or []) if str(x).strip()]
        docish = "doc" in q or "document" in q or bool(explicit) or int(catalog_doc_count or 0) == 1
        # Guardrail: avoid accidental rewrite/summarize routing for broad conversational asks.
        doc_anchor = any(
            token in q
            for token in (
                "document",
                "doc",
                "clause",
                "agreement",
                "contract",
                "nda",
                "section",
                "text",
                "wording",
            )
        ) or bool(explicit)
        rewrite_verb = any(token in q for token in ("rewrite", "rephrase", "redraft", "reword", "word by word"))
        summarize_verb = any(token in q for token in ("summarize", "summary", "brief", "tl;dr"))
        return PageIndexQueryIntent(
            list_docs=(("list" in q and ("doc" in q or "document" in q)) or ("all docs" in q) or ("all documents" in q)),
            summarize_doc=summarize_verb and docish and doc_anchor,
            rewrite_doc=rewrite_verb and docish and doc_anchor,
            compare_docs=("compare" in q and "doc" in q),
        )

    def select_docs(
        self,
        *,
        query_text: str,
        docs: Iterable[Dict[str, Any]],
        limit: int = 5,
    ) -> List[Dict[str, Any]]:
        q_tokens = _tokenize(query_text)
        ranked: List[Dict[str, Any]] = []
        for doc in docs:
            doc_id = str(doc.get("doc_id", "")).strip()
            if not doc_id:
                continue
            meta = dict(doc.get("metadata") or {})
            title = str(doc.get("title") or doc.get("filename") or "")
            desc = str(meta.get("description") or doc.get("description") or "")
            summary = str(meta.get("summary") or doc.get("summary") or "")
            catalog = f"{title}\n{summary}\n{desc}"
            ranked.append(
                {
                    "doc_id": doc_id,
                    "score": _score(q_tokens, catalog),
                    "title": title,
                }
            )
        ranked.sort(key=lambda x: float(x.get("score", 0.0)), reverse=True)
        return ranked[: max(1, min(limit, 20))]

    def select_sections(
        self,
        *,
        query_text: str,
        docs: Iterable[Dict[str, Any]],
        selected_doc_ids: List[str],
        per_doc_limit: int = 4,
    ) -> List[Dict[str, Any]]:
        q_tokens = _tokenize(query_text)
        by_id = {str(d.get("doc_id", "")).strip(): d for d in docs}
        out: List[Dict[str, Any]] = []
        for doc_id in selected_doc_ids:
            doc = by_id.get(str(doc_id).strip())
            if not doc:
                continue
            pageindex = dict(doc.get("pageindex") or {})
            sections = list(pageindex.get("sections") or [])
            ranked: List[Dict[str, Any]] = []
            for sec in sections:
                title = str(sec.get("title", ""))
                summary = str(sec.get("summary", ""))
                span = str(sec.get("span_text", "") or "")[:1500]
                score = _score(q_tokens, f"{title}\n{summary}\n{span}")
                ranked.append(
                    {
                        "doc_id": doc_id,
                        "node_id": str(sec.get("node_id", "")),
                        "title": title,
                        "summary": summary,
                        "span_text": str(sec.get("span_text", "") or ""),
                        "start_index": sec.get("start_index"),
                        "end_index": sec.get("end_index"),
                        "score": score,
                    }
                )
            ranked.sort(key=lambda x: float(x.get("score", 0.0)), reverse=True)
            out.extend(ranked[: max(1, min(per_doc_limit, 12))])
        return out

    def select(
        self,
        *,
        query_text: str,
        docs: Iterable[Dict[str, Any]],
        explicit_doc_ids: Optional[List[str]] = None,
        doc_limit: int = 5,
        per_doc_limit: int = 4,
    ) -> PageIndexSelection:
        explicit = [str(x).strip() for x in (explicit_doc_ids or []) if str(x).strip()]
        if explicit:
            selected_docs = explicit
            rationale = "explicit_doc_scope"
        else:
            selected_docs = [x["doc_id"] for x in self.select_docs(query_text=query_text, docs=docs, limit=doc_limit)]
            rationale = "metadata_doc_filter"
        sections = self.select_sections(
            query_text=query_text,
            docs=docs,
            selected_doc_ids=selected_docs,
            per_doc_limit=per_doc_limit,
        )
        return PageIndexSelection(selected_doc_ids=selected_docs, selected_sections=sections, rationale=rationale)
