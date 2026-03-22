"""
Authenticated **platform assistant** (personalized, not KB-grounded RAG).

Uses a user context bundle assembled by ``web_api`` and optional OpenAI completion.
"""

from __future__ import annotations

import os
from typing import Any, Dict, List, Optional

from expertease.assistants.openai_client import openai_responses_text

SYSTEM_PROMPT = """You are the ExpertEase **Platform Assistant** for a signed-in user. Your job:
- Explain how the product works (feeds, discussions, threads, KBs, author studio, trust).
- Interpret the user's **context bundle** (their subscriptions, activity hints, optional author workspace) to suggest sensible next steps.
- Stay role-aware: treat them primarily as a reader unless the bundle says they opted into authorship / have owned KBs.
- You are **not** the document-grounded KB RAG assistant. If they need citations from a specific knowledge base, tell them to open that KB and use **KB chat / query** there.
- Be concise, practical, and calm. Do not invent private platform data that is not in the bundle. If something is unknown, say so.
- For medical/legal/financial decisions, remind them ExpertEase does not replace qualified professionals.

Answer the user's latest message using the bundle and recent conversation turns."""

FALLBACK_INTRO = (
    "I'm your ExpertEase platform assistant—here to help you navigate the product and your activity on it. "
    "For answers **grounded in a specific knowledge base with citations**, open that KB and use its chat (core RAG).\n\n"
)


def run_personal_assistant_turn(
    *,
    query: str,
    user_context: str,
    session_key: str,
    memory_store: Any,
    now_iso: str,
) -> Dict[str, Any]:
    """
    Returns keys: answer, confidence, assistant_mode, session_id, suggested_kb_ids (optional list).
    """
    q = (query or "").strip()
    store = memory_store
    session_memory = store.get(session_key, namespace="session") if store else {}
    recent_turns: List[Dict[str, Any]] = list((session_memory or {}).get("recent_turn_summaries", []))[-6:]
    turns_lines = []
    for t in recent_turns:
        turns_lines.append(f"- User: {_truncate(t.get('q', ''), 200)}\n  Assistant: {_truncate(t.get('a', ''), 200)}")
    turns_block = "\n".join(turns_lines) if turns_lines else "(no prior turns in this session)"

    enabled = os.getenv("EXPERTEASE_ENABLE_PLATFORM_ASSISTANT_LLM", "").strip().lower() in ("1", "true", "yes", "on")
    full_prompt = (
        f"{SYSTEM_PROMPT}\n\n---\nUser & platform context bundle:\n{user_context[:16000]}\n\n"
        f"---\nRecent session turns:\n{turns_block}\n\n---\nLatest user message:\n{q[:800]}"
    )

    answer: str
    used_llm = False
    model = "expertease-core"
    if enabled:
        text, ok, model = openai_responses_text(prompt=full_prompt)
        if ok and text:
            answer = text
            used_llm = True
        else:
            answer = _fallback_answer(q, user_context)
    else:
        answer = _fallback_answer(q, user_context)

    if store:
        turns = list((session_memory or {}).get("recent_turn_summaries", []))
        turns.append({"q": _truncate(q, 120), "a": "platform-assistant", "at": now_iso})
        store.put(
            session_key,
            {**(session_memory or {}), "recent_turn_summaries": turns[-10:], "last_query": _truncate(q, 120)},
            namespace="session",
        )

    out: Dict[str, Any] = {
        "answer": answer,
        "confidence": 0.84 if used_llm else 0.76,
        "assistant_mode": "reader-guide",
        "session_id": session_key,
        "metadata": {"llm_used": used_llm, "model": model},
    }
    return out


def _truncate(s: str, n: int) -> str:
    s = str(s or "")
    return s if len(s) <= n else s[: n - 1] + "…"


def _fallback_answer(query: str, user_context: str) -> str:
    """Structured fallback when LLM is off or fails."""
    lines = [FALLBACK_INTRO.strip()]
    # Pull first few non-empty lines from bundle for a human touch
    snippet = []
    for line in (user_context or "").splitlines():
        t = line.strip()
        if t and not t.startswith("#") and len(snippet) < 4:
            snippet.append(t)
    if snippet:
        lines.append("Here's what I know about your workspace right now:\n" + "\n".join(f"• {s[:280]}" for s in snippet))
    lines.append(f"\nYou asked: {_truncate(query, 220)}")
    lines.append(
        "\nTip: Use **Home** to explore KBs, discussions, and authors; **Social** for threads and discussions you joined; "
        "**Chats** for KB-grounded Q&A. I can do more when `EXPERTEASE_ENABLE_PLATFORM_ASSISTANT_LLM` is enabled and an API key is set."
    )
    return "\n".join(lines)
