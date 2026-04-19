"""
Per-user notifications persisted in SQLite (dedicated store).

Internal ``kind`` values (not shown in product UI): ``discussion_message``, ``discussion_resolution``, ``document_ready``, ``publisher_application``.
"""

from __future__ import annotations

import json
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional


class SqliteNotificationStore:
    def __init__(self, db_path: str) -> None:
        self._db_path = db_path
        self._lock = threading.RLock()
        if db_path != ":memory:":
            Path(db_path).parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(db_path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._init_schema()

    def _init_schema(self) -> None:
        with self._lock:
            cur = self._conn.cursor()
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS notifications (
                    notification_id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    read_at TEXT,
                    kind TEXT NOT NULL,
                    title TEXT NOT NULL,
                    body TEXT NOT NULL,
                    href TEXT NOT NULL,
                    context_json TEXT NOT NULL DEFAULT '{}'
                )
                """
            )
            cur.execute(
                "CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications (user_id, created_at DESC)"
            )
            cur.execute(
                "CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications (user_id, read_at)"
            )
            self._conn.commit()

    def insert(
        self,
        *,
        user_id: str,
        kind: str,
        title: str,
        body: str,
        href: str,
        context: Optional[Dict[str, Any]] = None,
        notification_id: Optional[str] = None,
    ) -> str:
        nid = notification_id or f"n-{uuid.uuid4().hex[:12]}"
        uid = str(user_id).strip()
        if not uid:
            return nid
        ctx = json.dumps(context or {}, ensure_ascii=False)
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO notifications (notification_id, user_id, created_at, read_at, kind, title, body, href, context_json)
                VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?)
                """,
                (nid, uid, now, str(kind), str(title)[:500], str(body)[:4000], str(href)[:1024], ctx),
            )
            self._conn.commit()
        return nid

    def list_for_user(
        self,
        user_id: str,
        *,
        limit: int = 50,
        unread_only: bool = False,
    ) -> List[Dict[str, Any]]:
        uid = str(user_id).strip()
        if not uid:
            return []
        lim = max(1, min(int(limit), 200))
        with self._lock:
            if unread_only:
                cur = self._conn.execute(
                    """
                    SELECT notification_id, user_id, created_at, read_at, kind, title, body, href, context_json
                    FROM notifications
                    WHERE user_id = ? AND read_at IS NULL
                    ORDER BY created_at DESC
                    LIMIT ?
                    """,
                    (uid, lim),
                )
            else:
                cur = self._conn.execute(
                    """
                    SELECT notification_id, user_id, created_at, read_at, kind, title, body, href, context_json
                    FROM notifications
                    WHERE user_id = ?
                    ORDER BY created_at DESC
                    LIMIT ?
                    """,
                    (uid, lim),
                )
            rows = cur.fetchall()
        out: List[Dict[str, Any]] = []
        for r in rows:
            ctx = {}
            try:
                ctx = json.loads(r["context_json"] or "{}")
            except json.JSONDecodeError:
                pass
            out.append(
                {
                    "notification_id": r["notification_id"],
                    "created_at": r["created_at"],
                    "read": r["read_at"] is not None,
                    "title": r["title"],
                    "detail": r["body"],
                    "href": r["href"],
                    "context": ctx,
                }
            )
        return out

    def unread_count(self, user_id: str) -> int:
        uid = str(user_id).strip()
        if not uid:
            return 0
        with self._lock:
            cur = self._conn.execute(
                "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND read_at IS NULL",
                (uid,),
            )
            row = cur.fetchone()
            return int(row[0]) if row else 0

    def mark_read(self, user_id: str, notification_id: str) -> bool:
        uid = str(user_id).strip()
        nid = str(notification_id).strip()
        if not uid or not nid:
            return False
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            cur = self._conn.execute(
                """
                UPDATE notifications SET read_at = ?
                WHERE notification_id = ? AND user_id = ? AND read_at IS NULL
                """,
                (now, nid, uid),
            )
            self._conn.commit()
            return cur.rowcount > 0

    def mark_all_read(self, user_id: str) -> int:
        uid = str(user_id).strip()
        if not uid:
            return 0
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            cur = self._conn.execute(
                """
                UPDATE notifications SET read_at = ?
                WHERE user_id = ? AND read_at IS NULL
                """,
                (now, uid),
            )
            self._conn.commit()
            return cur.rowcount
