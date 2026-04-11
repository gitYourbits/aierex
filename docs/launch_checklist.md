# Launch Confidence Checklist

## Preflight

- Docker Desktop is running.
- Ports are free:
  - Backend: `8000`
  - Frontend dev: `8080`
  - Postgres (container mapped): `5433`
  - Qdrant: `6333`
  - Neo4j: `7474` and `7687`
- Python and Node dependencies are installed.
- Strict production env is enabled (no seeded demo data, strict trust reads on).

## Start stack locally (beta mode)

1) Start infrastructure:

```bash
docker compose -f docker-compose.production.yml --profile bundled-postgres up -d
```

2) Verify containers:

```bash
docker ps
```

3) Start backend in strict mode:

```powershell
.\scripts\start_backend_strict.ps1
```

4) Start frontend:

```bash
cd frontend
npm run dev
```

5) Open app:

- `http://localhost:8080`
- Landing page is public (`/`), auth pages are `/login` and `/signup`.
- In strict mode, create a user first (no demo users are seeded).

## Automated confidence checks

In a separate terminal:

```bash
PYTHONPATH=src python -m unittest discover -s tests -p "test_*.py"
```

```bash
cd frontend
npm run test -- --run
npm run build
```

Run E2E smoke:

```bash
PYTHONPATH=src python scripts/beta_smoke.py
```

Expected smoke result includes:
- `"status": "ok"`
- non-empty `kb_id`, `query_id`, `thread_id`
- `usage_events >= 1`
- `webhook_events >= 1`

## Manual validations in UI

- Signup, login, logout work correctly.
- Signup auto-creates workspace (tenant id is not user-editable).
- Tenant switching works only across memberships of the logged-in user.
- Create KB works and appears in lists.
- File upload completes as `indexed`, and KB status moves from `draft` to `active`.
- Query returns answer, confidence, citations/evidence metadata, and respects KB scope.
- Chat list/room flow persists across refresh (`/query`, `/query/chats/{chat_id}`).
- Chat room supports create/continue/delete and history remains navigable.
- Community thread created from chat answer carries KB/chat references.
- Feedback call succeeds.
- Thread create/message/resolve flow works.
- Trust screens load with tenant-scoped data.
- In strict mode, no synthetic drift/dispute rows appear unless persisted.

## Security/Isolation checks

- Requests without credentials fail when `EXPERTEASE_REQUIRE_AUTH=true`.
- API key role rules enforced (`reader` cannot write).
- Tenant mismatch requests are rejected (`403`).
- Rate limiting returns `429` when threshold exceeded.

## Rollback/Safety plan

- Stop app servers.
- Keep DB volumes; only revert app code if needed.
- If migration behavior is unexpected, set:
  - `EXPERTEASE_STRICT_TRUST_READS=false` (temporary fallback mode for debugging)
- Re-run tests and smoke before restoring strict mode.

