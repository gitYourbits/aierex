from __future__ import annotations

import json
import sys
from urllib import error as urllib_error
from urllib import request as urllib_request


BASE_URL = "http://127.0.0.1:8000"


def _get_json(path: str) -> dict:
    req = urllib_request.Request(f"{BASE_URL}{path}", method="GET")
    with urllib_request.urlopen(req, timeout=10) as resp:
        body = resp.read().decode("utf-8")
    return json.loads(body)


def _assert(condition: bool, message: str) -> None:
    if not condition:
        raise AssertionError(message)


def main() -> int:
    try:
        live = _get_json("/api/health/live")
        _assert(str(live.get("status")) == "ok", "Live check failed")

        health = _get_json("/api/health")
        _assert(str(health.get("status")) == "ok", "Health check failed")

        ready = _get_json("/api/health/ready")
        _assert(bool(ready.get("ready")) is True, f"Readiness failed: {ready}")
        checks = dict(ready.get("checks") or {})
        for key in ("postgres_core_store", "redis_ingestion_queue", "trust_store", "notification_store"):
            _assert(key in checks, f"Missing readiness check: {key}")
            _assert(bool(checks[key].get("ok")), f"Readiness check {key} is not healthy: {checks[key]}")

        print(json.dumps({"status": "ok", "checks": checks}, indent=2))
        return 0
    except (AssertionError, urllib_error.URLError, json.JSONDecodeError) as exc:
        print(f"SMOKE FAILED: {exc}")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
