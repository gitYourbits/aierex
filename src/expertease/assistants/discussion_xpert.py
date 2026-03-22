"""
In-discussion assistant **Xpert**: triggered with ``@xpert`` (legacy ``@expertease`` still works).

Produces a reply using thread + optional KB/doc excerpts. Not a substitute for core RAG.
"""

from __future__ import annotations

import os
import re
from typing import Any, Dict, List, Optional, Tuple

from expertease.assistants.openai_client import openai_responses_text

SYSTEM_PROMPT = """You are **Xpert**, the in-discussion helper on ExpertEase. You participate **inside a single thread**.

You receive:
- Thread title, starter, tags, and whether it started as a standalone "thread post" or a linked discussion.
- Recent human messages (most recent last).
- Optional excerpts from linked knowledge bases / documents (may be empty).

Your job:
- Summarize tension or consensus, clarify questions, suggest what evidence would resolve disagreements.
- Stay within the provided thread context; do not claim secret off-platform knowledge.
- Be concise (a few short paragraphs max). Use bullet lists when helpful.
- If the user asks for medical/legal/financial decisions, remind participants ExpertEase is not a substitute for professionals.

You are **not** the full KB RAG pipeline—if they need deep retrieval from documents, suggest using the KB's dedicated chat."""

_TRIGGER_XPERT = re.compile(r"(?<![\w])@xpert\b", re.IGNORECASE)
_TRIGGER_LEGACY = re.compile(r"(?<![\w])@expertease\b", re.IGNORECASE)

ASSISTANT_USER_ID = "assistant-xpert"
ASSISTANT_DISPLAY_NAME = "Xpert"


def discussion_triggered(message_text: str) -> bool:
    t = message_text or ""
    return bool(_TRIGGER_XPERT.search(t) or _TRIGGER_LEGACY.search(t))


def _truncate(s: str, n: int) -> str:
    s = str(s or "")
    return s if len(s) <= n else s[: n - 1] + "…"


def build_discussion_context_block(
    *,
    runtime: Any,
    thread_id: str,
    meta: Dict[str, Any],
    trigger_text: str,
) -> str:
    """Assemble markdown-style context for the model (and fallback)."""
    store = getattr(runtime.service.community, "store", None)
    th = store.get_thread(thread_id) if store else None
    title = str(th.title if th else meta.get("title") or "Discussion")
    src = str(meta.get("discussion_source", "community") or "community")
    creator = str(meta.get("created_by_name", "Unknown"))
    creator_id = str(meta.get("created_by", ""))
    tags = ", ".join(str(t) for t in (th.tags if th else meta.get("tags") or []) if str(t).strip())

    lines: List[str] = [
        f"# Thread: {title}",
        f"- Started by: {creator} ({creator_id})" if creator_id else f"- Started by: {creator}",
        f"- Source: {src}",
        f"- Tags: {tags or '—'}",
    ]

    kb_ids = [str(x) for x in (meta.get("kb_ids") or []) if str(x).strip()]
    refs = meta.get("references") or {}
    doc_ids = [str(x) for x in (refs.get("referenced_doc_ids") or []) if str(x).strip()]

    if kb_ids:
        lines.append("\n## Linked knowledge bases")
        for kb_id in kb_ids[:4]:
            kb = runtime.kb_records.get(kb_id) or {}
            lines.append(f"- **{kb.get('name', kb_id)}** (`{kb_id}`): {_truncate(str(kb.get('description', '')), 240)}")

    if doc_ids and kb_ids:
        lines.append("\n## Referenced document excerpts")
        pool = doc_ids[:3]
        for kb_id in kb_ids[:2]:
            for doc in runtime.documents.get(kb_id, []):
                did = str(doc.get("doc_id", ""))
                if did not in pool:
                    continue
                raw = str(doc.get("extracted_text", "") or "")
                lines.append(
                    f"### {doc.get('title', did)} ({did})\n{_truncate(raw, 1200)}",
                )

    lines.append("\n## Recent messages (human)")
    msgs = runtime.thread_messages.get(thread_id, [])[-16:]
    for m in msgs:
        aid = str(m.get("author_id", "")).strip()
        if aid in {ASSISTANT_USER_ID, "assistant-expertease"}:
            continue
        who = str(m.get("author_name", "User"))
        lines.append(f"- **{who}**: {_truncate(str(m.get('content', '')), 500)}")

    lines.append(f"\n## Trigger message\n{_truncate(trigger_text, 800)}")
    return "\n".join(lines)


def _fallback_reply(context_block: str, trigger: str) -> str:
    return (
        "**Xpert** (discussion helper)\n\n"
        + _truncate(context_block, 3500)
        + "\n\n---\nI'll keep this brief: use the thread context above. "
        "For deeper, cited answers from a linked KB, open that KB and use **KB chat**. "
        "Enable `EXPERTEASE_ENABLE_DISCUSSION_XPERT_LLM` for richer LLM replies.\n\n"
        f"Your note: {_truncate(trigger, 400)}"
    )


def reply_discussion_xpert(
    *,
    runtime: Any,
    thread_id: str,
    meta: Dict[str, Any],
    trigger_text: str,
) -> Tuple[str, Dict[str, Any]]:
    """
    Returns (reply_markdown, metadata dict).
    """
    block = build_discussion_context_block(
        runtime=runtime,
        thread_id=thread_id,
        meta=meta,
        trigger_text=trigger_text,
    )
    enabled = os.getenv("EXPERTEASE_ENABLE_DISCUSSION_XPERT_LLM", "").strip().lower() in ("1", "true", "yes", "on")
    meta_out: Dict[str, Any] = {"llm_used": False, "model": "expertease-core"}
    if not enabled:
        return _fallback_reply(block, trigger_text), meta_out

    prompt = f"{SYSTEM_PROMPT}\n\n---\n{block[:18000]}"
    text, ok, model = openai_responses_text(prompt=prompt)
    meta_out["model"] = model
    if ok and text:
        meta_out["llm_used"] = True
        return text, meta_out
    return _fallback_reply(block, trigger_text), meta_out
