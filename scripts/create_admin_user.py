#!/usr/bin/env python3
"""
Operator-only: create or promote an admin user in the JSON runtime state file.

This is NOT exposed via HTTP. Use from a trusted shell on the host that holds
``EXPERTEASE_STATE_FILE`` (same path the API uses).

Examples (repo root, Windows or Unix)::

    set PYTHONPATH=src
    set EXPERTEASE_STATE_FILE=.tmp\\expertease_state.json
    python scripts/create_admin_user.py --email ops@example.com --password 'YourLongSecret!'

    export PYTHONPATH=src
    export EXPERTEASE_STATE_FILE=.tmp/expertease_state.json
    python scripts/create_admin_user.py --email ops@example.com --password 'YourLongSecret!' --name "Ops Admin"

Promote an existing account::

    python scripts/create_admin_user.py --email reader@example.com --password unused --upgrade

``--upgrade`` sets role ``admin`` on the user and all their memberships; password is unchanged.
For new accounts, password must be at least 8 characters (same rule as signup).
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict

# Allow `python scripts/create_admin_user.py` without installing the package.
_ROOT = Path(__file__).resolve().parents[1]
_SRC = _ROOT / "src"
if str(_SRC) not in sys.path:
    sys.path.insert(0, str(_SRC))

from expertease.auth_password import hash_password


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _default_state_path() -> Path:
    raw = os.getenv("EXPERTEASE_STATE_FILE", "").strip()
    if raw:
        return Path(raw).expanduser().resolve()
    return (_ROOT / ".tmp" / "expertease_state.json").resolve()


def _load_state(path: Path) -> Dict[str, Any]:
    if not path.is_file():
        raise SystemExit(
            f"State file not found: {path}\n"
            "Set EXPERTEASE_STATE_FILE to your runtime JSON (see .env.production.example), "
            "or run the API once so the file is created."
        )
    try:
        with open(path, "r", encoding="utf-8-sig") as f:
            return json.load(f)
    except json.JSONDecodeError as exc:
        raise SystemExit(f"Invalid JSON in {path}: {exc}") from exc


def _atomic_write_json(path: Path, payload: Dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(payload, ensure_ascii=False, indent=2, default=str)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    tmp.replace(path)


def _ensure_core_keys(store: Dict[str, Any]) -> None:
    store.setdefault("users", {})
    store.setdefault("memberships", {})
    store.setdefault("tenants", {})
    if not isinstance(store["users"], dict):
        raise SystemExit("Invalid state: 'users' must be an object")
    if not isinstance(store["memberships"], dict):
        raise SystemExit("Invalid state: 'memberships' must be an object")
    if not isinstance(store["tenants"], dict):
        raise SystemExit("Invalid state: 'tenants' must be an object")


def main() -> None:
    parser = argparse.ArgumentParser(description="Create or promote an admin user (operator CLI, state file only).")
    parser.add_argument("--email", required=True, help="Email (unique).")
    parser.add_argument(
        "--password",
        default="",
        help="Password (min 8 chars for new users). Omit or pass any value with --upgrade (password unchanged).",
    )
    parser.add_argument("--name", default="", help="Display name (default derived from email local part).")
    parser.add_argument(
        "--state-file",
        default="",
        help="Override EXPERTEASE_STATE_FILE (default: env or .tmp/expertease_state.json under repo).",
    )
    parser.add_argument(
        "--upgrade",
        action="store_true",
        help="If the email exists, set role to admin (do not create a new user; password unchanged).",
    )
    parser.add_argument("--dry-run", action="store_true", help="Print actions and exit without writing.")
    args = parser.parse_args()

    email = args.email.strip().lower()
    if not email or "@" not in email:
        raise SystemExit("Invalid --email")

    state_path = Path(args.state_file).expanduser().resolve() if args.state_file.strip() else _default_state_path()
    store = _load_state(state_path)
    _ensure_core_keys(store)

    users: Dict[str, Dict[str, Any]] = store["users"]
    memberships: Dict[str, Any] = store["memberships"]
    tenants: Dict[str, Dict[str, Any]] = store["tenants"]

    existing = next((u for u in users.values() if str(u.get("email", "")).lower() == email), None)

    if existing and not args.upgrade:
        raise SystemExit(
            f"User with email {email} already exists (user_id={existing.get('user_id')}). "
            "Use --upgrade to promote to admin, or choose another email."
        )

    if not existing and not args.upgrade and len(args.password) < 8:
        raise SystemExit("Password must be at least 8 characters (same as public signup).")

    if args.upgrade:
        if not existing:
            raise SystemExit(f"No user found with email {email}; cannot --upgrade.")
        uid = str(existing["user_id"])
        existing["role"] = "admin"
        mems = memberships.get(uid)
        if not isinstance(mems, list):
            raise SystemExit(f"Invalid memberships for {uid}")
        for m in mems:
            if isinstance(m, dict):
                m["role"] = "admin"
        print(f"Promoted to admin: {email} ({uid}), memberships={len(mems)}")
        if args.dry_run:
            print("Dry run: no file written.")
            return
        _atomic_write_json(state_path, store)
        print(f"Wrote {state_path}")
        return

    # Create new admin (same channel model as signup: tenant_id == user_id)
    name = args.name.strip() or email.split("@", 1)[0].replace(".", " ").title()
    user_id = f"u-{uuid.uuid4().hex[:8]}"
    tenant_id = user_id
    now = _now_iso()

    tenants[tenant_id] = {
        "tenant_id": tenant_id,
        "name": f"{name}'s channel",
        "domain": "",
        "plan": "starter",
    }
    users[user_id] = {
        "user_id": user_id,
        "name": name,
        "email": email,
        "role": "admin",
        "tenant_id": tenant_id,
        "reputation_score": 50,
        "trust_tier": "provisional",
        "bio": "",
        "location": "",
        "author_opted_in": False,
        "author_opted_in_at": "",
        "password_hash": hash_password(args.password),
        "created_at": now,
        "avatar_url": "",
    }
    memberships[user_id] = [
        {
            "tenant_id": tenant_id,
            "role": "admin",
            "joined_at": now,
        }
    ]

    print(f"Created admin user {email} ({user_id}), tenant {tenant_id}")
    if args.dry_run:
        print("Dry run: no file written.")
        return

    _atomic_write_json(state_path, store)
    print(f"Wrote {state_path}")
    print("Restart or rely on next API load if the server already cached state (prefer restart in production).")


if __name__ == "__main__":
    main()
