from __future__ import annotations

import os
import sys

from expertease.adapters.postgres_core_store import PostgresCoreStore


def main() -> int:
    dsn = os.getenv("EXPERTEASE_POSTGRES_DSN")
    if not dsn:
        print("EXPERTEASE_POSTGRES_DSN is required")
        return 1
    PostgresCoreStore(dsn)
    print("Core postgres schema initialized.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
