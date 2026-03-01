# Production/Beta Setup (No Dummy Mode)

## 1) Start infrastructure

```bash
docker compose -f docker-compose.production.yml up -d
```

## 2) Install Python dependencies

```bash
pip install sentence-transformers psycopg2-binary qdrant-client neo4j requests
```

## 3) Configure environment

Copy `.env.production.example` and export variables in your shell.

Required strict settings:
- `EXPERTEASE_SEED_AUTH_DEMO=false`
- `EXPERTEASE_SEED_DEMO_DATA=false`
- `EXPERTEASE_STRICT_TRUST_READS=true`
- `EXPERTEASE_REQUIRE_AUTH=true`
- `EXPERTEASE_TRUST_DB_PATH=.tmp/expertease_trust.db`
- `EXPERTEASE_STATE_FILE=.tmp/expertease_state.json` (persists local users/KB/chat/thread state across backend restarts)
- `EXPERTEASE_ENABLE_LLM_SYNTHESIS=true` (optional, uses OpenAI for bounded final synthesis over retrieved evidence)
- `EXPERTEASE_OPENAI_MODEL=gpt-4.1-mini` (or your approved production model)
- `EXPERTEASE_LLM_CONTEXT_TOKEN_BUDGET=1100` (controls chat continuity context budget; keep bounded for latency/reliability)

Note: this setup maps Docker Postgres to host port `5433` to avoid conflict with any local Postgres already running on `5432`.

## 4) Run backend

```bash
PYTHONPATH=src python -m uvicorn expertease.web_api:app --host 127.0.0.1 --port 8000
```

## 5) Run full backend tests (includes external optional tests when env is configured)

```bash
PYTHONPATH=src python -m unittest discover -s tests -p "test_*.py" -v
```

## 6) Run UI and frontend checks

```bash
cd frontend
npm run test -- --run
npm run build
npm run dev
```

UI notes in strict mode:
- `/` is the public platform landing page.
- If no account exists yet, go to `/signup` first.
- Signup requires password length >= 8 and creates a secure workspace automatically.
- Signup account type supports `member` or `expert`.
- Users can create additional workspaces and switch tenant context from settings/topbar.
- After login/signup, app lands on `/dashboard`.
- Persistent query chats are under `/query` and chat rooms under `/query/chats/{chat_id}`.

## 7) Run beta smoke

```bash
PYTHONPATH=src python scripts/beta_smoke.py
```

This verifies:
- auth signup/login/me/logout
- workspace membership + tenant switch
- KB create + upload
- query + feedback + chat persistence
- thread create/message/resolve
- trust/admin APIs
- metering + webhook events

