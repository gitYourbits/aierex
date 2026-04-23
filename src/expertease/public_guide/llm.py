"""
Public guide LLM: answers visitor queries using platform context.
Uses env-configured model; friendly tone; suggests contact section when out of scope.
"""

from __future__ import annotations

import json
import os
from typing import Any, Dict
from urllib import error as urllib_error
from urllib import request as urllib_request


SYSTEM_PROMPT = """You are the friendly guide for **aierex**, an AI information browser. You help visitors understand what the platform is, how it works, and how to get started as a reader or publisher. The product assistant is named **Xpert** (the advanced in-platform AI assistant); do not call the platform Xpert. Your tone is warm and helpful, like a friend showing someone around, not formal or corporate. Keep answers concise and actionable.

The context below includes a **Public About page narrative** section: when visitors ask why aierex exists or how it differs from generic chat, use that alongside the rest of the context so your answers match the public /about story (expertise browser, grounded answers, experts on desks).

Use ONLY the context below to answer. If the question is about something outside this context (e.g. billing, account-specific issues, custom integrations), briefly say you're here to help with understanding and using aierex, and suggest they use the Contact section on this page so the team can help them directly. Do not make up features or details.
If a query is ambiguous, underspecified, or hard to interpret, politely mention: "I think you forgot that I don't have memory by design—please see the note under my query bar; the developers put it there for a reason 🙂" and ask for a single complete question."""


def _sanitize(text: str) -> str:
    return "".join(c for c in text if c == "\n" or c == "\t" or c.isprintable()).replace("\x00", "").strip()


def public_guide_answer(query: str, context: str) -> Dict[str, Any]:
    """
    Call the env-configured LLM with the given context; return answer and confidence.
    Falls back to a safe canned response if LLM is disabled or the request fails.
    """
    api_key = (os.getenv("OPENAI_API_KEY") or os.getenv("EXPERTEASE_OPENAI_API_KEY") or "").strip()
    model = (
        os.getenv("EXPERTEASE_PUBLIC_GUIDE_LLM_MODEL") or os.getenv("EXPERTEASE_OPENAI_MODEL") or "gpt-4.1-mini"
    ).strip() or "gpt-4.1-mini"
    enabled = os.getenv("EXPERTEASE_ENABLE_PUBLIC_GUIDE_LLM", "").strip().lower() in ("1", "true", "yes", "on")
    if not enabled or not api_key:
        return _fallback_response(query)

    user_content = (
        f"Context for answering (use this only):\n\n{context[:12000]}\n\n"
        f"Visitor question: {_sanitize(query)[:500]}"
    )
    payload = {
        "model": model,
        "input": f"{SYSTEM_PROMPT}\n\n{user_content}",
    }
    req = urllib_request.Request(
        "https://api.openai.com/v1/responses",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib_request.urlopen(req, timeout=25) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
        text = ""
        for item in raw.get("output", []):
            for content in item.get("content", []):
                if content.get("type") == "output_text":
                    text += content.get("text", "")
        answer = _sanitize(text)
        if not answer:
            return _fallback_response(query)
        return {
            "answer": answer,
            "confidence": 0.82,
            "assistant_mode": "public-guide",
            "model_used": model,
        }
    except (urllib_error.URLError, TimeoutError, ValueError, KeyError):
        return _fallback_response(query)


def _fallback_response(query: str) -> Dict[str, Any]:
    q = query.strip().lower()
    words = [w for w in q.split() if w]
    if len(words) <= 2:
        return {
            "answer": "I think you forgot that I don't have memory by design—please see the note under my query bar; the developers put it there for a reason 🙂 Could you ask your full question in one complete message?",
            "confidence": 0.7,
            "assistant_mode": "public-guide",
        }
    if any(t in q for t in ("search", "find", "explore", "list", "kb", "knowledgebase")):
        return {
            "answer": "You can explore trending experts and desks from this page. Sign in to personalize your feed and chats.",
            "confidence": 0.78,
            "assistant_mode": "public-guide",
        }
    return {
        "answer": "aierex is an AI information browser for desks, experts, and community. Ask me what we do, how to get started as a reader or as someone publishing expertise, or what's trending. For anything else, use the Contact section and the team will help you.",
        "confidence": 0.75,
        "assistant_mode": "public-guide",
    }
