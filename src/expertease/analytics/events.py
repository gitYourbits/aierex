from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Dict


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


@dataclass(frozen=True)
class AnalyticsEvent:
    event_id: str
    event_type: str
    tenant_id: str
    actor_id: str
    actor_role: str
    kb_id: str
    chat_id: str
    thread_id: str
    source: str
    metadata: Dict[str, Any]
    created_at: str


def build_event(payload: Dict[str, Any]) -> AnalyticsEvent:
    return AnalyticsEvent(
        event_id=str(payload.get("event_id") or ""),
        event_type=str(payload.get("event_type") or "").strip(),
        tenant_id=str(payload.get("tenant_id") or "").strip(),
        actor_id=str(payload.get("actor_id") or "").strip(),
        actor_role=str(payload.get("actor_role") or "").strip(),
        kb_id=str(payload.get("kb_id") or "").strip(),
        chat_id=str(payload.get("chat_id") or "").strip(),
        thread_id=str(payload.get("thread_id") or "").strip(),
        source=str(payload.get("source") or "api"),
        metadata=dict(payload.get("metadata") or {}),
        created_at=str(payload.get("created_at") or now_iso()),
    )
