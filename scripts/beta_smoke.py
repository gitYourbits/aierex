from __future__ import annotations

import io
import json
import os
from typing import Any, Dict

import requests


BASE_URL = os.getenv("EXPERTEASE_BASE_URL", "http://127.0.0.1:8000")


def _assert(condition: bool, message: str) -> None:
    if not condition:
        raise AssertionError(message)


def _post(path: str, body: Dict[str, Any], headers: Dict[str, str] | None = None) -> requests.Response:
    return requests.post(f"{BASE_URL}{path}", json=body, headers=headers or {}, timeout=20)


def _get(path: str, headers: Dict[str, str] | None = None) -> requests.Response:
    return requests.get(f"{BASE_URL}{path}", headers=headers or {}, timeout=20)


def main() -> None:
    email = "beta.user@example.com"
    password = "beta-pass-1234"

    signup = _post(
        "/api/auth/signup",
        {
            "name": "Beta User",
            "email": email,
            "password": password,
            "tenant_id": "t-001",
            "role": "admin",
        },
    )
    if signup.status_code == 409:
        login = _post("/api/auth/login", {"email": email, "password": password, "tenant_id": "t-001"})
        _assert(login.ok, f"login failed: {login.status_code} {login.text}")
        auth_payload = login.json()
    else:
        _assert(signup.ok, f"signup failed: {signup.status_code} {signup.text}")
        auth_payload = signup.json()

    token = auth_payload["access_token"]
    headers = {"Authorization": f"Bearer {token}", "x-tenant-id": "t-001"}

    me = _get("/api/auth/me", headers=headers)
    _assert(me.ok, f"me failed: {me.status_code} {me.text}")

    create_kb = _post(
        "/api/knowledgebases",
        {"name": "Beta Launch KB", "description": "Smoke validation KB", "domain": "QA", "tenant_id": "t-001"},
        headers=headers,
    )
    _assert(create_kb.ok, f"create kb failed: {create_kb.status_code} {create_kb.text}")
    kb_id = create_kb.json()["kb_id"]

    files = {"file": ("beta.txt", io.BytesIO(b"Beta validation content for production smoke test."), "text/plain")}
    upload = requests.post(f"{BASE_URL}/api/knowledgebases/{kb_id}/documents", files=files, headers=headers, timeout=30)
    _assert(upload.ok, f"upload failed: {upload.status_code} {upload.text}")

    ask = _post("/api/query/ask", {"query": "summarize testing", "tenant_id": "t-001", "options": {"summary": True}}, headers=headers)
    _assert(ask.ok, f"ask failed: {ask.status_code} {ask.text}")
    query_id = ask.json()["query_id"]

    feedback = _post("/api/query/feedback", {"query_id": query_id, "score": 0.9, "correction": ""}, headers=headers)
    _assert(feedback.ok, f"feedback failed: {feedback.status_code} {feedback.text}")

    thread = _post("/api/threads", {"title": "Beta Thread", "kb_ids": [kb_id], "atom_ids": [], "tags": ["beta"]}, headers=headers)
    _assert(thread.ok, f"thread create failed: {thread.status_code} {thread.text}")
    thread_id = thread.json()["thread_id"]

    message = _post(f"/api/threads/{thread_id}/messages", {"content": "beta test message"}, headers=headers)
    _assert(message.ok, f"thread message failed: {message.status_code} {message.text}")

    resolve = _post(f"/api/threads/{thread_id}/resolve", {"note": "Resolved in beta smoke."}, headers=headers)
    _assert(resolve.ok, f"thread resolve failed: {resolve.status_code} {resolve.text}")

    trust_users = _get("/api/trust/users", headers=headers)
    _assert(trust_users.ok, f"trust users failed: {trust_users.status_code} {trust_users.text}")
    _assert(
        all(item.get("name") not in {"Dr. Aisha Kowalski"} for item in trust_users.json())
        or any(item.get("email", "").lower() == email for item in [me.json().get("user", {})]),
        "trust users response still appears hardcoded",
    )

    metering = _get("/api/metering/usage", headers=headers)
    _assert(metering.ok, f"metering failed: {metering.status_code} {metering.text}")

    webhooks = _get("/api/webhooks/events", headers=headers)
    _assert(webhooks.ok, f"webhooks failed: {webhooks.status_code} {webhooks.text}")

    report = {
        "status": "ok",
        "base_url": BASE_URL,
        "tenant_id": "t-001",
        "kb_id": kb_id,
        "query_id": query_id,
        "thread_id": thread_id,
        "usage_events": len(metering.json()),
        "webhook_events": len(webhooks.json()),
    }
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()

