"""
Publisher qualification applications: Postgres (when configured) or JSON runtime state fallback.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from uuid import uuid4

from expertease.adapters.postgres_core_store import PostgresCoreStore


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _memory_table(runtime: Any) -> Dict[str, Dict[str, Any]]:
    return runtime.publisher_applications


def upsert_application(
    runtime: Any,
    *,
    application_id: str,
    user_id: str,
    tenant_id: str,
    status: str,
    answers: Dict[str, Any],
    clear_review: bool = True,
) -> Dict[str, Any]:
    """Insert or replace the single application row per user."""
    store: Optional[PostgresCoreStore] = runtime.core_store
    if store is not None:
        store.upsert_publisher_application(
            application_id=application_id,
            user_id=user_id,
            tenant_id=tenant_id,
            status=status,
            answers=answers,
        )
        row = store.get_publisher_application_by_user(user_id)
        assert row is not None
        return row
    now = _now_iso()
    prev = _memory_table(runtime).get(user_id)
    rec = {
        "application_id": application_id,
        "user_id": user_id,
        "tenant_id": tenant_id,
        "status": status,
        "answers": dict(answers),
        "admin_remarks": None if clear_review else (prev or {}).get("admin_remarks"),
        "reviewed_by_user_id": None if clear_review else (prev or {}).get("reviewed_by_user_id"),
        "reviewed_at": None if clear_review else (prev or {}).get("reviewed_at"),
        "created_at": (prev or {}).get("created_at") or now,
        "updated_at": now,
    }
    _memory_table(runtime)[user_id] = rec
    return rec


def get_by_user(runtime: Any, user_id: str) -> Optional[Dict[str, Any]]:
    store: Optional[PostgresCoreStore] = runtime.core_store
    if store is not None:
        return store.get_publisher_application_by_user(user_id)
    return _memory_table(runtime).get(user_id)


def get_by_application_id(runtime: Any, application_id: str) -> Optional[Dict[str, Any]]:
    store: Optional[PostgresCoreStore] = runtime.core_store
    if store is not None:
        return store.get_publisher_application_by_id(application_id)
    for rec in _memory_table(runtime).values():
        if str(rec.get("application_id")) == application_id:
            return rec
    return None


def list_all(runtime: Any, *, status: Optional[str] = None) -> List[Dict[str, Any]]:
    store: Optional[PostgresCoreStore] = runtime.core_store
    if store is not None:
        return store.list_publisher_applications(status=status)
    rows = list(_memory_table(runtime).values())
    if status:
        rows = [r for r in rows if str(r.get("status")) == status]
    rows.sort(key=lambda r: str(r.get("created_at", "")), reverse=True)
    return rows


def update_review(
    runtime: Any,
    *,
    application_id: str,
    status: str,
    admin_remarks: Optional[str],
    reviewed_by_user_id: str,
) -> bool:
    store: Optional[PostgresCoreStore] = runtime.core_store
    if store is not None:
        return store.update_publisher_application_review(
            application_id=application_id,
            status=status,
            admin_remarks=admin_remarks,
            reviewed_by_user_id=reviewed_by_user_id,
        )
    for uid, rec in list(_memory_table(runtime).items()):
        if str(rec.get("application_id")) == application_id:
            rec["status"] = status
            rec["admin_remarks"] = admin_remarks
            rec["reviewed_by_user_id"] = reviewed_by_user_id
            rec["reviewed_at"] = _now_iso()
            rec["updated_at"] = _now_iso()
            _memory_table(runtime)[uid] = rec
            return True
    return False


def new_application_id() -> str:
    return f"pub-{uuid4().hex[:10]}"
