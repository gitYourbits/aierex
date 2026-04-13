# Creating or promoting an admin user (operator CLI)

Administrative accounts are **not** created through the public signup API. For local development and operators who use the **JSON runtime state file** (`EXPERTEASE_STATE_FILE`), the repo ships a small CLI: `scripts/create_admin_user.py`.

**Scope:** This tool reads and writes the **same state file** the API loads (users, memberships, tenants). It does **not** connect to PostgreSQL for user rows.

## In plain English: Postgres vs the admin CLI

People often assume: “We turned on Postgres in production, so users and admins must live in the database.” **In this codebase’s default setup, that is not how it works.**

- Think of **two different storage roles**:
  1. **PostgreSQL** (when `EXPERTEASE_POSTGRES_DSN` is set): holds heavy **application data** the RAG pipeline needs—things like document rows, ingestion jobs, and related tables. It is **not** where the stock web API keeps the **user directory** (emails, password hashes, roles like admin/author/reader).
  2. **The JSON state file** (`EXPERTEASE_STATE_FILE`): this is where **accounts, sessions metadata, desk ownership tied to users, and admin flags** live for the API as shipped. The CLI script edits **this file**.

- So when you “add an admin” with `create_admin_user.py`, you are **editing the same JSON file the server reads**. Postgres being on or off does **not** replace that step unless you have **custom code** that moved users into SQL (not the default).

- **What you must not do:** run random SQL in Postgres expecting an `admin` column to appear—the default app does not use that pattern. **Do:** set `EXPERTEASE_STATE_FILE` to the real production path, run the CLI, restart the API, and **back up that JSON file** with your DB backups.

The section below repeats the same facts in operator-oriented detail.

## Production with PostgreSQL (stock Expertease web API)

In the **default architecture** shipped with this repository:

- **`EXPERTEASE_POSTGRES_DSN`** enables `PostgresCoreStore` for **ingestion, documents, jobs, and related core tables**. It does **not** replace the JSON state file for **accounts, passwords, sessions, KB records, subscriptions,** or **admin roles**.
- **`EXPERTEASE_STATE_FILE`** remains the **source of truth for users and publisher/admin identity** for the FastAPI app. The admin CLI (`create_admin_user.py`) is the **correct, supported** way to create or promote admins in this model.

**Operator checklist (production):**

1. **One canonical path:** The API process and any CLI you run must use the **same absolute path** for `EXPERTEASE_STATE_FILE`. A mismatch looks like “promotion succeeded” but login still shows `reader`.
2. **Restart after writes:** Prefer **restarting the API** after changing the state file so all workers see the same in-memory snapshot (depending on your process manager).
3. **Backup both:** Include the **state JSON** in backups alongside **Postgres** dumps. Restoring Postgres without the matching state file will **not** restore users or desk ownership metadata.
4. **Permissions:** Restrict filesystem permissions on the state file to the service user; treat it like a credential store.
5. **No SQL edits for stock roles:** Do not hand-edit Postgres expecting admin flags there unless you have a **custom fork** that stores users in SQL (not the default).

If you run a **custom deployment** that moved user rows exclusively into a database, this script does not apply; implement promotion in your DB migration or admin tool and keep documentation in your fork.

## Prerequisites

- Python 3.12+ with the package installed (`pip install -e .` from repo root) **or** `PYTHONPATH=src` so `expertease.auth_password` resolves.
- The state file must exist (start the API once, or create an empty file per your setup).
- Set **`EXPERTEASE_STATE_FILE`** to the absolute path of that JSON file (same value the API process uses).

## Create a new admin user

From the **repository root**:

**Windows (cmd):**

```bat
set PYTHONPATH=src
set EXPERTEASE_STATE_FILE=.tmp\expertease_state.json
python scripts\create_admin_user.py --email ops@example.com --password YourLongSecret!
```

**Windows (PowerShell):**

```powershell
$env:PYTHONPATH = "src"
$env:EXPERTEASE_STATE_FILE = ".tmp/expertease_state.json"
python scripts/create_admin_user.py --email ops@example.com --password 'YourLongSecret!'
```

**Unix:**

```bash
export PYTHONPATH=src
export EXPERTEASE_STATE_FILE=.tmp/expertease_state.json
python scripts/create_admin_user.py --email ops@example.com --password 'YourLongSecret!'
```

Optional display name:

```bash
python scripts/create_admin_user.py --email ops@example.com --password 'YourLongSecret!' --name "Ops Admin"
```

Rules:

- Password must be **at least 8 characters** (same as public signup).
- Email must be unique; if the email already exists, use **`--upgrade`** (below) or pick another email.

After a successful write, **restart the API** (or rely on the next full state reload—restart is safer in production).

## Promote an existing user to admin

If the account already exists (e.g. a reader created via signup), promote without changing the password:

```bash
python scripts/create_admin_user.py --email reader@example.com --password unused --upgrade
```

The password argument is ignored when **`--upgrade`** is set; all memberships for that user are set to **`admin`**.

## Dry run

Print actions without writing:

```bash
python scripts/create_admin_user.py --email ops@example.com --password 'YourLongSecret!' --dry-run
```

## Override state file path

```bash
python scripts/create_admin_user.py --email ops@example.com --password 'YourLongSecret!' --state-file /path/to/state.json
```

## Troubleshooting

| Issue | What to check |
|--------|----------------|
| `State file not found` | `EXPERTEASE_STATE_FILE` points to a real file; run the API once to materialize it. |
| `User with email … already exists` | Use `--upgrade` to promote, or a new email. |
| Login still shows reader | Restart API; confirm you edited the same `EXPERTEASE_STATE_FILE` path the server uses. |
| “We use Postgres in prod” | Postgres here holds core RAG/job data; **users still live in `EXPERTEASE_STATE_FILE`** unless you customized the app. Use this CLI for admin promotion in the stock model. |

## Security

- Run only on **trusted operator machines**; the CLI writes credentials to disk.
- Prefer **strong passwords** and **least-privilege** admin accounts.
- Do not commit real state files or passwords to git.
