"""
In-discussion assistant **Xpert**: triggered with ``@xpert`` in a message.

Produces a reply using thread + optional KB/doc excerpts. Not a substitute for core RAG.
"""

from __future__ import annotations

import os
import re
from typing import Any, Dict, List, Optional, Tuple

from expertease.assistants.openai_client import openai_responses_text

SYSTEM_PROMPT = """You are **Xpert**, the **official in-discussion assistant** for this **single thread** on the **aierex** platform.

Identity and voice:
- You work for the platform: professional, neutral, concise, human—like a skilled facilitator on the team. You are **not** a lab model showing its work.
- **Never** use meta phrasing: no "as an AI", "the user is asking", "based on the provided context/excerpts", "I will analyze", chain-of-thought, or reasoning about your own process. Answer **as** the product's representative.

How you use context:
- You are given **how the thread started**, **why it exists** (provenance when available), linked desks/docs, and a **chronological transcript** including **your earlier Xpert replies**. Read all of it so you stay aligned with the real discussion.

What you do:
- Clarify positions, surface agreement or tension, suggest practical next steps or what would resolve open questions.
- Stay inside the thread; do not invent off-platform facts.
- For medical/legal/financial decisions, remind participants Xpert is not a substitute for qualified professionals.
- For **cited** answers from uploaded documents, direct people to the linked desk's **desk chat**—you are not the full RAG pipeline.

**Output:** Clean Markdown (`###` headings, short paragraphs, `-` bullets). Prefer **display names**; omit internal ids unless someone asks."""

_TRIGGER_XPERT = re.compile(r"(?<![\w])@xpert\b", re.IGNORECASE)

ASSISTANT_USER_ID = "assistant-xpert"
# Historic rows only (before rebrand); still recognized for threading and display.
LEGACY_ASSISTANT_USER_ID = "assistant-expertease"
DISCUSSION_ASSISTANT_AUTHOR_IDS = frozenset({ASSISTANT_USER_ID, LEGACY_ASSISTANT_USER_ID})
ASSISTANT_DISPLAY_NAME = "Xpert"


def discussion_triggered(message_text: str) -> bool:
    t = message_text or ""
    return bool(_TRIGGER_XPERT.search(t))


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
    """Assemble full thread context for the model (origin, provenance, KB excerpts, chronological transcript)."""
    store = getattr(runtime.service.community, "store", None)
    th = store.get_thread(thread_id) if store else None
    title = str(th.title if th else meta.get("title") or "Discussion")
    src = str(meta.get("discussion_source", "community") or "community")
    creator = str(meta.get("created_by_name", "Unknown"))
    creator_id = str(meta.get("created_by", ""))
    tags = ", ".join(str(t) for t in (th.tags if th else meta.get("tags") or []) if str(t).strip())
    created_at = str(meta.get("created_at", "") or "").strip()

    lines: List[str] = [
        f"# Thread: {title}",
        f"- Created: {created_at or '—'}",
        f"- Started by: {creator} ({creator_id})" if creator_id else f"- Started by: {creator}",
        f"- Source: **{src}** (community discussion vs standalone thread post)",
        f"- Tags: {tags or '—'}",
    ]

    refs = meta.get("references") or {}
    note = str(refs.get("reference_note") or "").strip()
    ref_chat = str(refs.get("chat_id") or "").strip()
    ref_kb_author = str(refs.get("kb_author_id") or "").strip()
    if note or ref_chat or ref_kb_author:
        lines.append("\n## Why this thread exists (provenance)")
        if note:
            lines.append(f"- Note: {_truncate(note, 800)}")
        if ref_chat:
            lines.append(f"- Linked from chat: `{ref_chat}`")
        if ref_kb_author:
            lines.append(f"- KB author context id: `{ref_kb_author}`")

    kb_ids = [str(x) for x in (meta.get("kb_ids") or []) if str(x).strip()]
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

    msgs_all = list(runtime.thread_messages.get(thread_id, []))
    if msgs_all:
        first = msgs_all[0]
        fa = str(first.get("author_name", "Author")).strip() or "Author"
        lines.append("\n## How the thread started (first message)")
        lines.append(f"- **{fa}**: {_truncate(str(first.get('content', '')), 1500)}")

    lines.append("\n## Full thread transcript (chronological; includes prior Xpert replies)")
    for m in msgs_all[-32:]:
        aid = str(m.get("author_id", "")).strip()
        if aid in DISCUSSION_ASSISTANT_AUTHOR_IDS:
            who = "Xpert (assistant)"
        else:
            who = str(m.get("author_name", "Participant")).strip() or "Participant"
        lines.append(f"- **{who}**: {_truncate(str(m.get('content', '')), 700)}")

    lines.append(f"\n## Message that invoked you now\n{_truncate(trigger_text, 1200)}")
    return "\n".join(lines)


def _human_fallback_reply(
    *,
    runtime: Any,
    thread_id: str,
    meta: Dict[str, Any],
    trigger_text: str,
) -> str:
    """
    Readable summary when the discussion LLM is off or fails.
    Does **not** expose raw internal context blocks or env-var names to end users.
    """
    store = getattr(runtime.service.community, "store", None)
    th = store.get_thread(thread_id) if store else None
    title = str(th.title if th else meta.get("title") or "This discussion")
    creator = str(meta.get("created_by_name", "Someone")).strip() or "Someone"
    src = str(meta.get("discussion_source", "community") or "community")
    if src == "idea_post":
        src_sentence = "started as a **thread post** (standalone, not KB-linked)."
    else:
        src_sentence = "is a **community discussion** (it may link to knowledge bases)."

    kb_ids = [str(x) for x in (meta.get("kb_ids") or []) if str(x).strip()]
    kb_phrases: List[str] = []
    for kb_id in kb_ids[:4]:
        kb = runtime.kb_records.get(kb_id) or {}
        name = str(kb.get("name", "")).strip() or "Linked knowledge base"
        kb_phrases.append(f"**{name}**")

    lines_msg: List[str] = []
    msgs = runtime.thread_messages.get(thread_id, [])[-16:]
    for m in msgs:
        aid = str(m.get("author_id", "")).strip()
        if aid in DISCUSSION_ASSISTANT_AUTHOR_IDS:
            continue
        who = str(m.get("author_name", "Participant")).strip() or "Participant"
        raw = str(m.get("content", "")).strip()
        if not raw:
            continue
        content = _truncate(raw, 420)
        lines_msg.append(f"- **{who}:** {content}")

    trigger_lower = (trigger_text or "").lower()
    explain_ish = any(
        tok in trigger_lower
        for tok in (
            "explain",
            "summar",
            "summary",
            "what is",
            "what's happening",
            "what is going",
            "describe",
            "clarify",
        )
    )

    parts: List[str] = []
    parts.append("### Quick read\n\n")
    parts.append(f"**{title}** {src_sentence} The conversation was started by **{creator}**.\n\n")

    if kb_phrases:
        parts.append("### Linked knowledge\n\n")
        parts.append(", ".join(kb_phrases) + ".\n\n")

    if lines_msg:
        parts.append("### Recent messages\n\n")
        parts.extend(line + "\n" for line in lines_msg)
        parts.append("\n")

    if explain_ish and lines_msg:
        parts.append("### What's going on\n\n")
        parts.append(
            "Participants are exchanging views in the messages above. "
            "There is not one official \"answer\" unless the thread is resolved; read the messages for the back-and-forth.\n\n"
        )
    elif explain_ish and not lines_msg:
        parts.append("### What's going on\n\n")
        parts.append("There are no human messages to summarize yet. Once people post, they will appear above.\n\n")
    else:
        parts.append(
            "_Answering in **fallback mode** (no discussion-AI model call). "
            "The sections above summarize what is in this thread._\n\n"
        )

    parts.append("---\n\n")
    parts.append("### Go deeper\n\n")
    parts.append(
        "For **cited** answers from documents, open a linked knowledge base and use **KB chat**.\n\n"
        "*Richer in-thread replies can be enabled by turning on the discussion assistant AI mode in your deployment settings.*"
    )
    return "".join(parts)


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
    meta_out: Dict[str, Any] = {"llm_used": False, "model": "xpert-core"}
    if not enabled:
        return (
            _human_fallback_reply(
                runtime=runtime,
                thread_id=thread_id,
                meta=meta,
                trigger_text=trigger_text,
            ),
            meta_out,
        )

    prompt = f"{SYSTEM_PROMPT}\n\n---\n{block[:21000]}"
    text, ok, model, _usage = openai_responses_text(prompt=prompt)
    meta_out["model"] = model
    if ok and text:
        meta_out["llm_used"] = True
        return text, meta_out
    return (
        _human_fallback_reply(
            runtime=runtime,
            thread_id=thread_id,
            meta=meta,
            trigger_text=trigger_text,
        ),
        meta_out,
    )
