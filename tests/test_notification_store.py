"""SQLite notification store."""

from __future__ import annotations

from expertease.notification_store import SqliteNotificationStore


def test_notification_roundtrip() -> None:
    store = SqliteNotificationStore(":memory:")
    store.insert(
        user_id="u-1",
        kind="discussion_message",
        title="Alice · Hello",
        body="Preview text",
        href="/community/th-1",
        context={"thread_id": "th-1"},
    )
    assert store.unread_count("u-1") == 1
    rows = store.list_for_user("u-1", limit=10)
    assert len(rows) == 1
    assert rows[0]["title"] == "Alice · Hello"
    assert rows[0]["read"] is False
    nid = rows[0]["notification_id"]
    assert store.mark_read("u-1", nid) is True
    assert store.unread_count("u-1") == 0
    n2 = store.mark_all_read("u-1")
    assert n2 == 0
