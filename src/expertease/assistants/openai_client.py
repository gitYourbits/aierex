"""Shared OpenAI Responses API client for assistant modules.

Two callable surfaces:

- :func:`openai_responses_text` — non-streaming POST to ``/v1/responses``.
  Used by the platform/reader/author assistants (their prompts are short and
  results are needed as a single blob).

- :func:`openai_responses_text_streamed` — streaming POST to ``/v1/responses``
  with ``stream=true``. Used by the **core KB chat synthesis** path because its
  prompts are large (excerpts + memory + policy blocks) and outputs are long,
  which made the previous non-streaming 20s ceiling fail too often. Streaming
  lets us apply (a) a *per-chunk idle* deadline (the only reliable way to detect
  a stalled connection) and (b) a much longer total wall-clock budget while
  still aborting promptly when the upstream goes silent. The frontend SSE shape
  remains unchanged — the streaming output is reassembled into a single answer
  string that callers return to clients via the existing ``result`` event.
"""

from __future__ import annotations

import json
import logging
import os
import time
from typing import Any, Dict, Iterable, Optional, Tuple
from urllib import error as urllib_error
from urllib import request as urllib_request


logger = logging.getLogger("expertease.openai_client")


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


# --- Streaming helper used by core KB chat synthesis ---------------------------
#
# OpenAI's Responses streaming protocol emits ``data: <json>\n\n`` events with
# ``type`` field values like ``response.output_text.delta`` (the incremental
# chunks that build the final answer), ``response.completed`` (final), and
# ``response.error``. We accumulate ``output_text.delta`` and stop on
# ``completed`` or ``error``. The implementation deliberately uses urllib +
# raw line reads so we don't add a new runtime dependency and so this stays
# compatible with the rest of the codebase's stdlib-only HTTP usage.


def _iter_sse_events(resp: Any, idle_timeout_sec: float, deadline_ts: float) -> Iterable[Dict[str, Any]]:
    """Yield decoded JSON event payloads from an SSE response.

    Aborts (raises ``TimeoutError``) when no bytes have arrived for
    ``idle_timeout_sec`` seconds, or when the absolute ``deadline_ts`` passes.
    Caller is responsible for catching/handling the timeout.
    """
    buffer = ""
    last_data_ts = time.monotonic()
    while True:
        if time.monotonic() > deadline_ts:
            raise TimeoutError("total_budget_exceeded")
        if time.monotonic() - last_data_ts > idle_timeout_sec:
            raise TimeoutError("idle_timeout_exceeded")
        # Read one line at a time. urllib's HTTP response supports per-call socket
        # timeout via the underlying socket; we configure that on the request.
        try:
            chunk = resp.readline()
        except (TimeoutError, OSError) as exc:
            # Treat socket-level read timeouts as idle-timeout signals.
            raise TimeoutError("socket_idle") from exc
        if not chunk:
            return
        last_data_ts = time.monotonic()
        try:
            line = chunk.decode("utf-8", errors="replace")
        except Exception:
            line = ""
        if not line.strip():
            # Event delimiter (\n\n in SSE). Flush any buffered ``data:`` lines.
            if buffer:
                payload = buffer.strip()
                buffer = ""
                if payload:
                    for raw in payload.splitlines():
                        if raw.startswith("data:"):
                            data = raw[5:].strip()
                            if data and data != "[DONE]":
                                try:
                                    yield json.loads(data)
                                except json.JSONDecodeError:
                                    continue
            continue
        buffer += line


def openai_responses_text_streamed(
    *,
    prompt: str,
    model: str | None = None,
    idle_timeout_sec: float = 30.0,
    total_timeout_sec: float = 75.0,
    max_attempts: int = 2,
    on_delta: Optional[Any] = None,
    on_reset: Optional[Any] = None,
) -> Tuple[str, bool, str, Optional[Dict[str, Any]], Dict[str, Any]]:
    """
    Stream a single combined prompt to ``/v1/responses`` with ``stream=true``.

    Returns ``(text, used_llm, model_name, usage_dict_or_none, telemetry)``.

    - ``idle_timeout_sec`` aborts only if no bytes arrive for that many seconds
      (well-formed long replies still complete).
    - ``total_timeout_sec`` is the absolute wall-clock cap.
    - ``max_attempts`` retries once on transient (network/timeout) failures.
    - ``on_delta`` is an optional callback invoked with each incremental text
      delta (str). Caller-provided UI consumers use this to render tokens as
      they arrive. Errors raised by the consumer are caught and logged so
      synthesis itself is never broken by a flaky receiver.
    - ``on_reset`` is an optional callback invoked **before a retry** when the
      previous attempt had already forwarded one or more deltas to the
      consumer. It tells the consumer to discard whatever it accumulated for
      the failed attempt so the next attempt's deltas start from a clean
      slate. Without this, a frontend would render duplicate / overlapping
      text after a mid-stream failure + retry.

    Telemetry contains ``elapsed_ms``, ``attempts``, ``last_error``.
    """
    api_key = (os.getenv("OPENAI_API_KEY") or os.getenv("EXPERTEASE_OPENAI_API_KEY") or "").strip()
    if not api_key:
        return "", False, "xpert-core", None, {"attempts": 0, "elapsed_ms": 0, "last_error": "missing_api_key"}
    m = (model or os.getenv("EXPERTEASE_OPENAI_MODEL") or "gpt-4.1-mini").strip() or "gpt-4.1-mini"

    last_error: str = ""
    attempts = 0
    overall_started = time.monotonic()
    text = ""
    usage: Optional[Dict[str, Any]] = None

    while attempts < max(1, int(max_attempts)):
        attempts += 1
        attempt_started = time.monotonic()
        # Cap each attempt at the remaining total budget so retries don't run
        # past the caller's deadline.
        remaining = max(5.0, total_timeout_sec - (time.monotonic() - overall_started))
        attempt_total = min(total_timeout_sec, remaining)
        deadline_ts = time.monotonic() + attempt_total
        payload: Dict[str, Any] = {"model": m, "input": prompt[:32000], "stream": True}
        req = urllib_request.Request(
            "https://api.openai.com/v1/responses",
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
                "Accept": "text/event-stream",
            },
            method="POST",
        )
        # The socket-level timeout below applies per ``readline``: idle reads
        # surface as ``socket.timeout`` (TimeoutError in py3.10+) which our
        # iterator translates into a clean idle-timeout abort.
        try:
            collected = ""
            forwarded_any_delta = False
            with urllib_request.urlopen(req, timeout=idle_timeout_sec) as resp:
                for event in _iter_sse_events(resp, idle_timeout_sec=idle_timeout_sec, deadline_ts=deadline_ts):
                    etype = str(event.get("type") or "")
                    if etype == "response.output_text.delta":
                        delta = str(event.get("delta") or "")
                        if delta:
                            collected += delta
                            if on_delta is not None:
                                try:
                                    on_delta(delta)
                                    forwarded_any_delta = True
                                except Exception:
                                    logger.exception("on_delta callback failed")
                    elif etype == "response.completed":
                        resp_obj = event.get("response") or {}
                        if isinstance(resp_obj, dict):
                            maybe_usage = resp_obj.get("usage")
                            if isinstance(maybe_usage, dict):
                                usage = maybe_usage
                            # If the upstream provided a fully-formed output array
                            # (e.g. when no deltas were emitted), prefer that text.
                            if not collected:
                                for item in resp_obj.get("output", []) or []:
                                    for content in (item or {}).get("content", []) or []:
                                        if content.get("type") == "output_text":
                                            collected += str(content.get("text") or "")
                        break
                    elif etype == "response.error":
                        err = event.get("error") or {}
                        msg = str((err or {}).get("message") or "openai_response_error")
                        raise urllib_error.URLError(msg)
                    # All other event types (response.created, response.in_progress,
                    # response.output_item.added, etc.) are status frames; ignore.
            text = _sanitize(collected)
            if text:
                elapsed_ms = int((time.monotonic() - overall_started) * 1000)
                return (text, True, m, usage, {"attempts": attempts, "elapsed_ms": elapsed_ms, "last_error": ""})
            last_error = "empty_stream_output"
            # Empty output is rare but possible (e.g. content filter). Reset
            # any UI consumer before the next attempt for the same reason as
            # the network-error branch below.
            if forwarded_any_delta and on_reset is not None:
                try:
                    on_reset()
                except Exception:
                    logger.exception("on_reset callback failed")
        except (TimeoutError, urllib_error.URLError, OSError, ValueError) as exc:
            last_error = exc.__class__.__name__ + ":" + str(exc)
            logger.warning(
                "openai_responses_text_streamed attempt=%d failed in %.1fs: %s",
                attempts,
                time.monotonic() - attempt_started,
                last_error,
            )
            # Only retry on transient errors and only if we have budget left.
            if (time.monotonic() - overall_started) >= total_timeout_sec - 5.0:
                break
            # If the failed attempt had already forwarded deltas to a UI consumer,
            # tell the consumer to discard them before the next attempt starts —
            # otherwise the user would see overlapping / duplicated tokens.
            if forwarded_any_delta and on_reset is not None:
                try:
                    on_reset()
                except Exception:
                    logger.exception("on_reset callback failed")
            # Small backoff before retry to ride past pool blips.
            time.sleep(min(2.0, 0.5 + 0.5 * attempts))
            continue

    elapsed_ms = int((time.monotonic() - overall_started) * 1000)
    return ("", False, m, usage, {"attempts": attempts, "elapsed_ms": elapsed_ms, "last_error": last_error or "unknown"})
