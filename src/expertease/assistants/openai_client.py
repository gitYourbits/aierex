"""Shared OpenAI Responses API call for assistant modules (not core RAG)."""

from __future__ import annotations

import json
import os
from typing import Any, Dict, Optional, Tuple
from urllib import error as urllib_error
from urllib import request as urllib_request


def _sanitize(text: str) -> str:
    return "".join(c for c in text if c in "\n\t" or c.isprintable()).replace("\x00", "").strip()


def openai_responses_text(
    *,
    prompt: str,
    model: str | None = None,
    timeout_sec: float = 28.0,
) -> Tuple[str, bool, str, Optional[Dict[str, Any]]]:
    """
    Send a single combined prompt (system + user instructions embedded) to ``/v1/responses``.

    Returns ``(text, used_llm, model_name, usage_dict_or_none)``.
    """
    api_key = (os.getenv("OPENAI_API_KEY") or os.getenv("EXPERTEASE_OPENAI_API_KEY") or "").strip()
    if not api_key:
        return "", False, "xpert-core", None
    m = (model or os.getenv("EXPERTEASE_OPENAI_MODEL") or "gpt-4.1-mini").strip() or "gpt-4.1-mini"
    payload: Dict[str, Any] = {"model": m, "input": prompt[:24000]}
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
        with urllib_request.urlopen(req, timeout=timeout_sec) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
        text = ""
        for item in raw.get("output", []):
            for content in item.get("content", []):
                if content.get("type") == "output_text":
                    text += content.get("text", "")
        clean = _sanitize(text)
        usage = raw.get("usage") if isinstance(raw.get("usage"), dict) else None
        return (clean, bool(clean), m, usage)
    except (urllib_error.URLError, TimeoutError, ValueError, KeyError, OSError):
        return "", False, m, None
