from __future__ import annotations

import re
from typing import List


def estimate_tokens(text: str) -> int:
    return max(0, len((text or "").split()) * 2)


def extract_latest_followup(answer: str) -> str:
    lines = [ln.strip() for ln in (answer or "").splitlines() if ln.strip()]
    candidates: List[str] = []
    for ln in lines:
        lower = ln.lower()
        if "follow-up" in lower or "next step" in lower or lower.endswith("?"):
            candidates.append(ln)
    if not candidates:
        return ""
    return candidates[-1][:500]


def summarize_chunk(chunk_text: str, *, max_chars: int) -> str:
    text = (chunk_text or "").strip()
    if len(text) <= max_chars:
        return text
    # Deterministic summary fallback: keep intro + key bullet-like lines + recent tail.
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    first = lines[:10]
    key = [ln for ln in lines if re.search(r"\b(fact|issue|error|decision|resolved|action|todo|note)\b", ln, re.I)][:20]
    tail = lines[-16:]
    merged: List[str] = []
    merged.extend(first)
    merged.append("...")
    merged.extend(key)
    merged.append("...")
    merged.extend(tail)
    out = "\n".join(merged).strip()
    if len(out) > max_chars:
        out = out[: max_chars - 1].rstrip() + "…"
    return (
        "Memory recap (compressed):\n"
        + out
    )
