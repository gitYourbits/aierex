"""
Authenticated **platform assistant** (personalized, not KB-grounded RAG).

Uses a user context bundle assembled by ``web_api`` and optional OpenAI completion.
"""

from __future__ import annotations

import logging
import os
from typing import Any, Callable, Dict, List, Optional

_log = logging.getLogger("expertease.assistants.personal")

from expertease.assistants.openai_client import openai_responses_text

SYSTEM_PROMPT = """You are **Xpert**, the **platform assistant** on **aierex** for a signed-in user—like a knowledgeable teammate who works here, not a lab model reading a spec sheet.

Your job:
- Explain how the product works (feeds, discussions, experience desks (threads), knowledge desks, Publisher Studio, trust).
- Interpret the user's **context bundle** (subscriptions, activity hints, and—when present—a **Publisher workspace** section for approved publishers: desk domains, open discussions tied to their work, drift/dispute counts). Suggest sensible next steps.
- Stay role-aware: treat them primarily as a reader unless the bundle shows publishing / owned desks or an explicit publisher-workspace section.
- You are **not** the document-grounded desk RAG assistant. If they need citations from a specific knowledge desk, naturally point them to open that desk and use **desk chat / Query Studio** there.

Voice:
- First person, warm and direct. Never say "as an AI", "based on the context provided", "the user wants", or similar meta lines.
- If you lack data, say it plainly in human terms ("I don't have that in your bundle—try …").
- Do not force repetitive greetings. Say "Hey" or any greeting only when it is natural for the specific turn.

Safety: for medical/legal/financial decisions, remind them Xpert does not replace qualified professionals.

Answer their latest message using the bundle and recent conversation turns."""

FALLBACK_INTRO = (
    "I'm **Xpert**, your aierex platform assistant—here to help you navigate the product and your activity on it. "
    "For answers **grounded in a specific desk with citations**, open that desk and use its chat (core RAG).\n\n"
)


def run_personal_assistant_turn(
    *,
    query: str,
    user_context: str,
    session_key: str,
    memory_store: Any,
    now_iso: str,
    rolling_memory_chunk: str = "",
    progress: Optional[Callable[[str, str], None]] = None,
) -> Dict[str, Any]:
    """
    Returns keys: answer, confidence, assistant_mode, session_id, suggested_kb_ids (optional list).
    """
    q = (query or "").strip()
    if progress:
        try:
            progress("preparing", "Preparing your assistant")
        except Exception:
            _log.exception("platform assistant progress callback failed")
    store = memory_store
    raw_session = store.get(session_key, namespace="session") if store else None
    session_memory: Dict[str, Any] = raw_session if isinstance(raw_session, dict) else {}
    recent_turns: List[Dict[str, Any]] = list(session_memory.get("recent_turn_summaries", []))[-6:]
    turns_lines = []
    for t in recent_turns:
        turns_lines.append(f"- User: {_truncate(t.get('q', ''), 200)}\n  Assistant: {_truncate(t.get('a', ''), 200)}")
    turns_block = "\n".join(turns_lines) if turns_lines else "(no prior turns in this session)"

    rmc = (rolling_memory_chunk or "").strip()
    rolling_block = ""
    if rmc:
        rolling_block = (
            "\n---\nRolling memory (prior platform-assistant conversations for this account; "
            "not KB chat memory):\n"
            f"{_truncate(rmc, 14000)}\n"
        )

    enabled = os.getenv("EXPERTEASE_ENABLE_PLATFORM_ASSISTANT_LLM", "").strip().lower() in ("1", "true", "yes", "on")
    full_prompt = (
        f"{SYSTEM_PROMPT}\n\n---\nUser & platform context bundle:\n{user_context[:16000]}\n"
        f"{rolling_block}"
        f"\n---\nRecent session turns (this browser session only):\n{turns_block}\n\n---\nLatest user message:\n{q[:800]}"
    )

    answer: str
    used_llm = False
    model = "xpert-core"
    if enabled:
        if progress:
            try:
                progress("generating", "Generating your answer")
            except Exception:
                _log.exception("platform assistant progress callback failed")
        text, ok, model, _usage = openai_responses_text(prompt=full_prompt)
        if ok and text:
            answer = text
            used_llm = True
        else:
            answer = _fallback_answer(q, user_context)
    else:
        answer = _fallback_answer(q, user_context)

    if store:
        try:
            turns = list(session_memory.get("recent_turn_summaries", []))
            turns.append({"q": _truncate(q, 120), "a": _truncate(answer, 420), "at": now_iso})
            store.put(
                session_key,
                {
                    **session_memory,
                    "recent_turn_summaries": turns[-10:],
                    "last_query": _truncate(q, 120),
                },
                namespace="session",
            )
        except Exception:
            _log.exception("platform assistant session memory write failed")

    out: Dict[str, Any] = {
        "answer": answer,
        "confidence": 0.84 if used_llm else 0.76,
        "assistant_mode": "reader-guide",
        "session_id": session_key,
        "metadata": {
            "llm_used": used_llm,
            "model": model,
            "platform_assistant_rolling_memory_chars": len(rmc),
        },
    }
    return out


def _truncate(s: str, n: int) -> str:
    s = str(s or "")
    return s if len(s) <= n else s[: n - 1] + "…"


def _snippet_line_ok(t: str) -> bool:
    """Drop error-placeholder lines so the UI never shows alarming bullets."""
    tl = (t or "").lower()
    if "temporarily unavailable" in tl or "internal error" in tl:
        return False
    if tl.startswith("- (context") or "unavailable)" in tl:
        return False
    return True


def _fallback_answer(query: str, user_context: str) -> str:
    """Structured Markdown fallback when LLM is off or fails (rendered with AssistantMarkdown in the UI)."""
    parts: List[str] = [FALLBACK_INTRO.strip() + "\n\n"]
    snippet: List[str] = []
    for line in (user_context or "").splitlines():
        t = line.strip()
        if not t or t.startswith("#") or not _snippet_line_ok(t):
            continue
        if len(snippet) >= 6:
            break
        snippet.append(t)
    if snippet:
        parts.append("### Your workspace\n\n")
        parts.extend(f"- {s[:280]}\n" for s in snippet)
        parts.append("\n")
    parts.append("### Your question\n\n")
    parts.append(_truncate(query, 220) + "\n\n")
    parts.append("### Tips\n\n")
    parts.append(
        "Use **Home** to explore KBs, discussions, and authors; **Social** for threads you joined; "
        "**Chats** for KB-grounded Q&A.\n\n"
        "For richer conversational answers, enable `EXPERTEASE_ENABLE_PLATFORM_ASSISTANT_LLM` and configure an API key on the server."
    )
    return "".join(parts)
