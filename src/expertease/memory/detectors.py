from __future__ import annotations

import re
from typing import Dict, List, Optional, Tuple

from expertease.assistants.openai_client import openai_responses_text


_CROSS_CHAT_PATTERNS = [
    re.compile(r"\b(other chat|another chat|previous chat|last chat|earlier chat)\b", re.I),
    re.compile(r"\b(in that chat|from another conversation|from prior conversation)\b", re.I),
]
_RETHINK_PATTERNS = [
    re.compile(r"\brethink\b", re.I),
    re.compile(r"\byou are wrong\b", re.I),
    re.compile(r"\btry again\b", re.I),
    re.compile(r"\bnot what i asked\b", re.I),
    re.compile(r"\bincorrect\b", re.I),
]


def detect_cross_chat_reference(query: str) -> Tuple[bool, str]:
    q = query or ""
    for pat in _CROSS_CHAT_PATTERNS:
        if pat.search(q):
            return True, "deterministic_cross_chat_reference"
    return False, "no_explicit_reference"


def detect_rethink_signal(query: str) -> bool:
    q = query or ""
    return any(p.search(q) for p in _RETHINK_PATTERNS)


def classify_cross_chat_with_llm(query: str) -> Tuple[bool, str]:
    prompt = (
        "Classify if the user query explicitly requires context from other chats/conversations. "
        "Return ONLY yes or no.\n\nQuery:\n" + (query or "")[:1000]
    )
    text, ok, _model, _usage = openai_responses_text(prompt=prompt)
    if not ok:
        return False, "llm_classifier_unavailable"
    ans = (text or "").strip().lower()
    return ans.startswith("y"), "llm_classifier"


def consecutive_rethink_streak(messages: List[Dict[str, str]], *, threshold: int = 2) -> bool:
    streak = 0
    for msg in reversed(messages):
        if str(msg.get("role", "")) != "user":
            continue
        if detect_rethink_signal(str(msg.get("content", ""))):
            streak += 1
            if streak >= threshold:
                return True
        else:
            break
    return False
