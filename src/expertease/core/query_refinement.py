"""
Stateless LLM query refinement for core RAG retrieval.

Runs once per user message; output is forwarded into PageIndex + vector retrieval only.
Not persisted. Complements last-turn chat context for vague follow-ups ("go ahead", etc.).
"""

from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass
from typing import Any, Dict, Optional, Tuple

from expertease.assistants.openai_client import openai_responses_text

# How downstream retrieval uses the query (keep in sync with web_api + PlanDrivenRetrieval).
RETRIEVER_INSTRUCTIONS = """
## How aierex retrieval uses your output

1) **PageIndex stage 1 (document routing)**  
   - Token overlap between your query string and each document's **catalog text**  
     (title + short doc summary/description derived at ingest).  
   - Documents with zero overlap are skipped for that stage.

2) **PageIndex stage 2 (section routing)**  
   - On shortlisted documents only: token overlap with each section's **title + summary**  
     and with the section's **stored span text** (full paragraph body, not just summary).  
   - Top sections per document are passed as structured hints into the pipeline.

3) **Vector index (hybrid)**  
   - The same natural-language query string (plus scoped markers) is embedded and matched  
     against **chunked document atoms** in the KB. Results are merged with PageIndex span
     evidence when sections match.

4) **Scope markers (do not remove)**  
   - The pipeline appends markers like `[kb: …]` and `[doc: …]` after your step.  
   - Your job is only the **best standalone search query** in clear, specific language.

5) **Goals**  
   - Expand pronouns and "go ahead" using the last assistant message.  
   - If the current user text is a continuation cue (e.g. "go ahead", "yes continue", "do it", "proceed"), infer
     that it may refer to the **assistant's last suggested next step** in the final lines of the previous reply,
     then rewrite as an explicit standalone retrieval query for that step.
   - Add missing keywords a lexical/PageIndex matcher would need.  
   - Prefer one or two short sentences; no bullet lists unless the user asked for a list.
"""


@dataclass(frozen=True)
class QueryRefinementResult:
    """Result of a single refinement call (never persisted)."""

    refined_query: str
    used_llm: bool
    model: str
    skipped_reason: str = ""
    api_usage: Optional[Dict[str, Any]] = None


# Cues that mean the user is rejecting / pivoting away from the prior assistant
# topic. On these turns the refiner must not "expand" the message against the
# last assistant reply (that's the very thing the user is trying to escape from)
# — we just hand the raw message through and tag the metadata so synthesis can
# react accordingly. Patterns are anchored at message start to avoid catching
# substrings inside unrelated wording.
_REDIRECT_PATTERN = re.compile(
    r"^\s*("
    r"no\b|not\b|nope\b|nah\b|stop\b|wait\b|hold on\b|"
    r"i\s*did\s*n[o']?t\s*(ask|mean|want|say|request)|"
    r"i\s*meant\b|i\s*was\s*(asking|saying)\b|"
    r"that'?s\s*not\b|that\s*was\s*n[o']?t\b|"
    r"you\s*(?:'?re|are)\s*wrong\b|you\s*misunderstood\b|"
    r"why\s*(did|are)\s*you\b|why\s*would\s*you\b|"
    r"forget\s*(that|it|this)\b|never\s*mind\b|"
    r"different\s*(question|topic|thing)\b"
    r")",
    re.IGNORECASE,
)

# Heuristic markers that the previous assistant message was the deterministic
# "raw evidence" fallback (see ``_synthesize_with_openai`` and
# ``SimpleAnalysis.evaluate``). We strip those out before showing them to the
# refiner so a single bad turn doesn't poison the next turn's rewrite.
_RAW_DUMP_MARKERS = ("Beginner-friendly:", "Expert-level detail:")


def detect_redirect_intent(message: str) -> bool:
    """Return True when the user message is a rejection / topic pivot cue.

    Stays conservative: only fires when the cue appears at message start, so
    "I didn't ask for X" matches but "you can ask X" does not.
    """
    text = (message or "").strip()
    if not text:
        return False
    return bool(_REDIRECT_PATTERN.search(text))


def _sanitise_last_assistant_for_refiner(text: str) -> str:
    raw = (text or "").strip()
    if not raw:
        return ""
    if any(raw.startswith(m) for m in _RAW_DUMP_MARKERS):
        # Replace the dump with a neutral marker so the refiner doesn't anchor
        # the next refined query to whatever happened to be in the chunks.
        return "(previous reply was a degraded answer; treat as low-signal context)"
    return raw


def _env_enabled() -> bool:
    """
    Refinement is on by default when an OpenAI key is configured (stateless, one call per ask).
    Set EXPERTEASE_ENABLE_QUERY_REFINEMENT=false to disable. Set to true to force on even without a key (no-op).
    """
    raw = os.getenv("EXPERTEASE_ENABLE_QUERY_REFINEMENT")
    if raw is not None and raw.strip().lower() in ("0", "false", "no", "off"):
        return False
    if raw is not None and raw.strip().lower() in ("1", "true", "yes", "on"):
        return True
    key = (os.getenv("OPENAI_API_KEY") or os.getenv("EXPERTEASE_OPENAI_API_KEY") or "").strip()
    return bool(key)


def _parse_refinement_json(raw: str) -> Optional[str]:
    """Accept either raw string query or a small JSON object with key refined_query."""
    text = (raw or "").strip()
    if not text:
        return None
    if text.startswith("{"):
        try:
            obj = json.loads(text)
            if isinstance(obj, dict):
                rq = obj.get("refined_query") or obj.get("query")
                if isinstance(rq, str) and rq.strip():
                    return rq.strip()
        except json.JSONDecodeError:
            pass
    # Strip accidental fences
    text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
    text = re.sub(r"\s*```$", "", text)
    return text.strip() or None


def refine_query_for_retrieval(
    *,
    current_user_message: str,
    last_user_message: str,
    last_assistant_message: str,
    force: bool = False,
) -> QueryRefinementResult:
    """
    Produce a retrieval-optimized query string. Falls back to ``current_user_message`` if disabled or on error.

    Special cases handled here so the rest of the pipeline can stay simple:

    - **Redirect / negation turns** ("no, I didn't ask for that", "I meant…"):
      we never expand the message against the previous assistant reply (that
      reply is precisely what the user is rejecting). Returning the raw
      message preserves retrieval intent and lets synthesis handle the redirect
      explicitly.
    - **Degraded-answer poisoning**: when the last assistant message is the
      deterministic raw-evidence fallback, we sanitise it before passing to
      the LLM refiner so a single bad turn doesn't anchor every subsequent
      refined query to the wrong topic.
    """
    base = (current_user_message or "").strip()
    if not base:
        return QueryRefinementResult(refined_query="", used_llm=False, model="xpert-core", skipped_reason="empty_query", api_usage=None)

    if detect_redirect_intent(base):
        # Don't let the refiner re-anchor the user's escape attempt against the
        # very topic they're trying to leave. Caller will read ``skipped_reason``
        # and propagate ``redirect_detected`` into synthesis.
        return QueryRefinementResult(
            refined_query=base,
            used_llm=False,
            model="xpert-core",
            skipped_reason="redirect_detected",
            api_usage=None,
        )

    if not force and not _env_enabled():
        return QueryRefinementResult(refined_query=base, used_llm=False, model="xpert-core", skipped_reason="disabled", api_usage=None)

    lu = (last_user_message or "").strip()[:4000]
    la = _sanitise_last_assistant_for_refiner(last_assistant_message)[:6000]

    prompt = f"""You are the aierex **query refinement** step (internal only). Your output is consumed by
search/indexing code — not shown to the user.

{RETRIEVER_INSTRUCTIONS}

---
### Last user message (previous turn)
{lu or "(none — first message in thread)"}

### Last assistant reply (previous turn)
{la or "(none)"}

### Current user message (this turn — refine for retrieval)
{base[:2000]}
---

Respond with **only** a JSON object on one line, no markdown:
{{"refined_query": "<your best retrieval query string>"}}

Rules: The refined_query must be self-contained English (or same language as the user) suitable for lexical + semantic search.
If the current message is already specific, you may return it unchanged inside the JSON.
"""
    text, ok, model, api_usage = openai_responses_text(prompt=prompt, timeout_sec=22.0)
    if not ok:
        return QueryRefinementResult(refined_query=base, used_llm=False, model=model, skipped_reason="llm_error", api_usage=api_usage)

    refined = _parse_refinement_json(text)
    if not refined:
        return QueryRefinementResult(refined_query=base, used_llm=False, model=model, skipped_reason="parse_failed", api_usage=api_usage)

    # Avoid runaway length
    if len(refined) > 1200:
        refined = refined[:1197] + "…"

    return QueryRefinementResult(refined_query=refined, used_llm=True, model=model, skipped_reason="", api_usage=api_usage)


def last_turn_pair_from_messages(messages: Optional[list]) -> Tuple[str, str]:
    """Return (last_user_text, last_assistant_text) before the current message."""
    if not messages or not isinstance(messages, list):
        return "", ""
    last_user = ""
    last_assistant = ""
    for msg in messages:
        if not isinstance(msg, dict):
            continue
        role = str(msg.get("role", "")).strip().lower()
        content = str(msg.get("content", "")).strip()
        if role == "user" and content:
            last_user = content
        elif role == "assistant" and content:
            last_assistant = content
    return last_user, last_assistant
