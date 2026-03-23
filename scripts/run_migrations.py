from __future__ import annotations

import os
from pathlib import Path

import psycopg


def _ensure_migration_table(conn: psycopg.Connection) -> None:
    with conn.cursor() as cur:
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS schema_migrations (
                version TEXT PRIMARY KEY,
                applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
    conn.commit()


def _already_applied(conn: psycopg.Connection, version: str) -> bool:
    with conn.cursor() as cur:
        cur.execute("SELECT 1 FROM schema_migrations WHERE version = %s", (version,))
        return cur.fetchone() is not None


def _mark_applied(conn: psycopg.Connection, version: str) -> None:
    with conn.cursor() as cur:
        cur.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (%s, NOW()) ON CONFLICT (version) DO NOTHING",
            (version,),
        )
    conn.commit()


def main() -> int:
    dsn = os.getenv("EXPERTEASE_POSTGRES_DSN", "").strip()
    if not dsn:
        print("EXPERTEASE_POSTGRES_DSN is required")
        return 1
    migrations_dir = Path(__file__).resolve().parent / "migrations"
    sql_files = sorted(path for path in migrations_dir.glob("*.sql") if path.is_file())
    if not sql_files:
        print("No migration files found.")
        return 0
    with psycopg.connect(dsn) as conn:
        _ensure_migration_table(conn)
        for sql_path in sql_files:
            version = sql_path.name
            if _already_applied(conn, version):
                print(f"SKIP {version}")
                continue
            sql = sql_path.read_text(encoding="utf-8")
            with conn.cursor() as cur:
                cur.execute(sql)
            conn.commit()
            _mark_applied(conn, version)
            print(f"APPLIED {version}")
    print("Migrations complete.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
