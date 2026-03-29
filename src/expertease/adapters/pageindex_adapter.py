from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import re
from typing import Any, Dict, List, Optional


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _tokenize(text: str) -> List[str]:
    return [part for part in "".join(ch.lower() if ch.isalnum() else " " for ch in text).split() if part]


def _sentence_split(text: str) -> List[str]:
    pieces = re.split(r"(?<=[\.\!\?])\s+", text.strip())
    return [item.strip() for item in pieces if item.strip()]


def _summarize(text: str, *, max_sentences: int = 2, max_chars: int = 280) -> str:
    sentences = _sentence_split(text)
    if not sentences:
        return text[:max_chars]
    summary = " ".join(sentences[:max_sentences]).strip()
    if len(summary) > max_chars:
        return summary[: max_chars - 1].rstrip() + "…"
    return summary


def _paragraphs(text: str) -> List[str]:
    parts = [part.strip() for part in re.split(r"\n\s*\n+", text) if part.strip()]
    if parts:
        return parts
    fallback = _sentence_split(text)
    if not fallback:
        return [text.strip()] if text.strip() else []
    groups: List[str] = []
    chunk: List[str] = []
    for sentence in fallback:
        chunk.append(sentence)
        if len(chunk) >= 4:
            groups.append(" ".join(chunk))
            chunk = []
    if chunk:
        groups.append(" ".join(chunk))
    return groups


@dataclass
class PageIndexAdapter:
    """Deterministic, local PageIndex-style artifact builder.

    This adapter mirrors the two-stage PageIndex idea for core-RAG integration:
    (1) doc-level catalog reasoning
    (2) in-doc section reasoning
    """

    max_sections: int = 10

    def build_artifact(
        self,
        *,
        doc_id: str,
        title: str,
        text: str,
        source: Optional[str] = None,
    ) -> Dict[str, Any]:
        normalized_text = text.strip()
        doc_summary = _summarize(normalized_text, max_sentences=2, max_chars=340)
        doc_description = _summarize(normalized_text, max_sentences=4, max_chars=700)
        catalog_text = f"{title}\nSummary: {doc_summary}\nDescription: {doc_description}".strip()

        sections: List[Dict[str, Any]] = []
        running_index = 1
        for idx, para in enumerate(_paragraphs(normalized_text), start=1):
            if idx > self.max_sections:
                break
            para_summary = _summarize(para, max_sentences=2, max_chars=220)
            token_count = len(_tokenize(para))
            # Full paragraph text for hybrid retrieval (vector uses chunks; PageIndex uses this span).
            span_cap = 50_000
            span_body = para if len(para) <= span_cap else para[: span_cap - 1].rstrip() + "…"
            sections.append(
                {
                    "node_id": str(idx).zfill(4),
                    "title": f"Section {idx}",
                    "summary": para_summary,
                    "span_text": span_body,
                    "start_index": running_index,
                    "end_index": running_index,
                    "text_token_count": token_count,
                }
            )
            running_index += 1

        return {
            "version": "expertease-pageindex-v1",
            "adapter": "local-pageindex-style",
            "generated_at": _now_iso(),
            "doc_id": doc_id,
            "source": source,
            "doc_summary": doc_summary,
            "doc_description": doc_description,
            "catalog_text": catalog_text,
            "tree": {
                "title": title,
                "node_id": "0000",
                "start_index": 1,
                "end_index": max(1, len(sections)),
                "summary": doc_summary,
                "nodes": sections,
            },
            "sections": sections,
        }

