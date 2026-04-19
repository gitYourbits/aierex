# VPS Production Deployment Guide (Linux, End-to-End)

This is the full, production-grade deployment runbook for Xpert on a Linux VPS.

It covers:
- OS choice
- Docker + service layout
- Backend API + ingestion worker + Redis, and **Postgres placement: exactly one of** (a) Docker `postgres` on this VPS **or** (b) Postgres hosted elsewhere — see §3.5–§3.6
- Frontend static hosting
- Reverse proxy (Nginx), with and without domain
- TLS, firewall, health checks, backups, redeploy, rollback
- MVP / beta sizing notes (**§16**, e.g. 2 vCPU / 4 GB RAM)

---

## 0) Recommended Linux version

Use **Ubuntu 24.04 LTS** (recommended) or **Ubuntu 22.04 LTS**.

Why:
- Long security support window
- Stable Docker and Nginx packages
- Broad community support and straightforward hardening

Assumptions below:
- Fresh Ubuntu 24.04 VPS
- Non-root sudo user (example: `deploy`)
- App path: `/opt/expertease`

---

## 1) Architecture (recommended production shape)

**Core on the VPS (typical):**

- `redis` (Docker volume: persistent queue state)
- `api` (`uvicorn expertease.web_api:app`)
- `ingestion-worker` (`python -m expertease.workers.ingestion_worker`)
- `nginx` on host:
  - serves frontend static files from `frontend/dist`
  - optional static docs
  - reverse-proxies `/api/*` to backend

**Postgres — choose exactly one (mutually exclusive):**

You will run **either** the Postgres **container** on this app VPS **or** Postgres **outside** that Compose stack (managed provider *or* Postgres you install on **another** VPS/VM). You do **not** combine both: do not start the bundled `postgres` container while `EXPERTEASE_POSTGRES_DSN` points at a different server (one database is the source of truth; mixing both is unnecessary and easy to misconfigure).

1. **Option A — Postgres in Docker on this VPS:** enable Compose profile `bundled-postgres` and start the `postgres` service (§4). Use a DSN with hostname `postgres`. Data lives in a Docker volume on **this** machine.
2. **Option B — Postgres hosted elsewhere:** set `EXPERTEASE_POSTGRES_DSN` to that host (TLS, firewall rules in §3.6). **Do not** pass `--profile bundled-postgres` and **do not** start the `postgres` service. “Elsewhere” includes managed RDS-style services **or** a Postgres instance on a **separate** VPS — still Option B, not Option A + something else.

Optional containers in the same compose file (Qdrant, Neo4j) only if you enable those integrations in env.

Important production rule:
- Do **not** expose backend directly to internet. Bind backend to localhost only, and expose only `80/443` from Nginx.
- Do **not** expose Postgres or Redis publicly from this VPS. For **Option B**, use TLS and **IP allowlisting** (or private connectivity) on the database side, not open `0.0.0.0/0` on port 5432.

---

## 2) Server bootstrap

```bash
sudo apt update && sudo apt -y upgrade
sudo apt -y install git curl ca-certificates gnupg lsb-release jq unzip ufw nginx
```

Install Docker Engine + Compose plugin:

```bash
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo $VERSION_CODENAME) stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt update
sudo apt -y install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker "$USER"
```

Log out and back in once so Docker group membership applies.

---

## 3) Clone and prepare app

```bash
sudo mkdir -p /opt/expertease
sudo chown -R "$USER":"$USER" /opt/expertease
cd /opt/expertease
git clone <YOUR_REPO_URL> .
```

Create backend env file (never commit secrets):

```bash
cp .env.local.backend.example .env.production.backend
```

Edit `.env.production.backend` for production values:
- `EXPERTEASE_EXPOSE_OPENAPI=false` (disables public `/docs`, `/redoc`, `/openapi.json`; see `docs/security_reference.md` §8 and `docs/env.md`)
- `EXPERTEASE_REQUIRE_AUTH=true`
- `EXPERTEASE_SEED_AUTH_DEMO=false`
- `EXPERTEASE_SEED_DEMO_DATA=false`
- `EXPERTEASE_STRICT_TRUST_READS=true`
- **Postgres DSN (must match the single option you chose — §3.5):**
  - **Option A — Postgres in Docker on this VPS** (`--profile bundled-postgres`, `postgres` service running):  
    `EXPERTEASE_POSTGRES_DSN=postgresql://expertease:strong_password@postgres:5432/expertease`
  - **Option B — Postgres not in this Compose stack** (managed service **or** Postgres on another server/VPS): use that host in the DSN (see §3.6), e.g.  
    `EXPERTEASE_POSTGRES_DSN=postgresql://expertease_app:YOUR_PASSWORD@db.your-provider.com:5432/expertease?sslmode=require`
- `EXPERTEASE_REDIS_URL=redis://redis:6379/0`
- Set real `OPENAI_API_KEY` only if LLM paths are desired
- Set state file path to persistent location, e.g. `/app/.runtime/expertease_state.json`
- Set trust sqlite path similarly, e.g. `/app/.runtime/expertease_trust.db`
- Billing mode toggle:
  - `EXPERTEASE_BILLING_ENFORCE_CHAT_CREDITS=true` -> **live enforcement mode** (insufficient credits can block billable chat requests).
  - `EXPERTEASE_BILLING_ENFORCE_CHAT_CREDITS=false` -> **beta simulation mode** (chat is not blocked for insufficiency; monetization ledgers and dashboards still compute simulated spend/earnings; credits are displayed as unlimited in UI).

Create runtime directory:

```bash
mkdir -p /opt/expertease/.runtime
```

---

## 3.5) Database topology: Option A vs Option B (pick one)

These are **two alternatives**, not a hybrid. Pick **Option A** *or* **Option B** for the lifetime of that environment (or until you execute a deliberate migration from one to the other).

| Topic | **Option A** — Postgres in Docker on **this** app VPS | **Option B** — Postgres **outside** this Compose stack |
|--------|-----------------------------------|----------------------------------------|
| **Examples** | `postgres` service in `docker-compose.production.yml` | Neon, RDS, DigitalOcean Managed DB, **or** `apt install postgresql` on a **second** VPS |
| **When it fits** | Single-node beta, minimal moving parts | You want provider backups/HA, or you want DB RAM isolated from the app VPS |
| **Compose** | Use profile `bundled-postgres` and start `postgres` (§4) | Omit that profile; do **not** start the `postgres` service |
| **DSN hostname** | `postgres` (Docker service name on the compose network) | Real hostname or IP of the **remote** instance, **never** `postgres` unless that is truly the remote’s DNS name |
| **Network** | DB only on Docker network; bind to localhost if you must publish a port | TLS + firewall; **allowlist this VPS’s egress IP** on the DB (or private link / VPC) |
| **Backups** | You run `pg_dump` / volume backups (§12) | Provider PITR / snapshots **or** your own `pg_dump` from the DB host / bastion |

The application code path is the same: API and ingestion worker read `EXPERTEASE_POSTGRES_DSN` and run `scripts/run_migrations.py` against **that one** database.

---

## 3.6) Option B — PostgreSQL outside the app Compose stack (step-by-step)

Use this **only** when you are **not** using Option A (no bundled `postgres` container on this machine). Postgres may be a **managed** service **or** a server you operate (e.g. Postgres on **another** VPS with a private or allowlisted connection). The app VPS still runs Redis, API, worker, and Nginx as in the rest of this guide.

### A) Choose a provider and region

Examples of managed or installable Postgres (pick what matches your ops model): **AWS RDS / Aurora**, **Google Cloud SQL**, **Azure Database for PostgreSQL**, **DigitalOcean Managed Databases**, **Neon**, **Supabase**, **Crunchy Bridge**, **Aiven**, **Render Postgres**, or Postgres on a **second VPS** you harden yourself.

**Region:** create the database in the **same region** (or as close as possible) to the app VPS so round-trip latency stays low (single-digit ms is ideal for interactive queries).

### B) Create database objects (once)

In the provider console or with `psql` as an admin:

1. Create a **database** for the app, e.g. `expertease`.
2. Create a **dedicated role** for the application (not the superuser). Example names: `expertease_app`.
3. Grant minimum privileges that your migrations need (typically `CREATE` on schema where applicable, `USAGE` on schema, `SELECT/INSERT/UPDATE/DELETE` on tables). Many teams start with `GRANT ALL PRIVILEGES ON DATABASE expertease TO expertease_app` and tighten later; avoid using `postgres` superuser in `EXPERTEASE_POSTGRES_DSN`.
4. Set a **strong password** and store it in a secret manager or password vault.

### C) TLS and connection string

Require TLS to the provider:

- Prefer **`sslmode=require`** at minimum in the DSN query string.
- If the provider publishes a CA certificate and you want stronger verification, use **`sslmode=verify-full`** (or equivalent) and install the CA inside the API/worker image or mount it—follow the provider’s docs.

**Example DSN** (adjust user, host, db name, password):

```text
postgresql://expertease_app:REPLACE_ME@db.example.provider.com:5432/expertease?sslmode=require
```

Put the full value in **`EXPERTEASE_POSTGRES_DSN`** inside `.env.production.backend` on the VPS (same file the `api` and `ingestion-worker` services load via `env_file`).

**Password encoding:** if the password contains `@`, `:`, `/`, or spaces, URL-encode it in the DSN or change the password to avoid special characters.

### D) Network access from the VPS

1. **Discover egress IP:** from the VPS, run `curl -4 ifconfig.me` (or your provider’s “what is my IP” metadata) and note the **public IPv4** used for outbound connections. If you use **IPv6**, allow that too if the DB accepts it.
2. In the database firewall / “trusted sources”, **allowlist only that IP** on port **5432** (or the provider’s custom port). Do **not** open Postgres to the entire internet.
3. If the provider offers **private networking** (VPC peering, PrivateLink, tailscale subnet, etc.), prefer that over public IP + allowlist for defense in depth.

### E) Docker Compose on this VPS (Option B — no `postgres` container here)

In `docker-compose.production.yml`, the `postgres` service exists only for **Option A** and is gated by profile **`bundled-postgres`**. For **Option B**:

- **Do not** set `COMPOSE_PROFILES=bundled-postgres` and **do not** pass `--profile bundled-postgres`.
- **Do not** list `postgres` in `docker compose up …` service names.
- Start only the app stack, for example:

```bash
cd /opt/expertease
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml up -d redis api ingestion-worker
```

If your `docker-compose.prod.override.yml` still contains a `postgres:` service block (ports, env), **remove that entire `postgres:` section** for Option B so this machine does not run or publish a second Postgres.

The `api` and `ingestion-worker` services use `depends_on` with `required: false` for Postgres so they can start when the `postgres` service is not part of the project (Option B).

### F) Migrations and health checks

Run migrations the same way as for Option A (the API container reads `EXPERTEASE_POSTGRES_DSN` from the env file):

```bash
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml exec -T api python scripts/run_migrations.py
```

Then:

```bash
curl -sS http://127.0.0.1:8000/api/health/live
curl -sS http://127.0.0.1:8000/api/health/ready
```

If `ready` fails, check API logs: most issues are wrong DSN, TLS, firewall allowlist, or clock skew.

### G) Optional connectivity test from the VPS

If `psql` is installed on the host (not required):

```bash
psql "postgresql://expertease_app:PASSWORD@db.example.provider.com:5432/expertease?sslmode=require" -c 'select 1'
```

Or run a one-off container on the same Docker network as `api` using the same DSN as in `.env.production.backend`.

### H) Backups (Option B)

- Rely on the **provider’s or your DB host’s automated backups** and point-in-time recovery (PITR) as the primary safety net where available.
- Optionally schedule a **logical dump** from a trusted machine (or a cron job in a minimal sidecar) using `pg_dump` against `EXPERTEASE_POSTGRES_DSN`; store artifacts in object storage with retention policy.
- The VPS paths under `/opt/expertease/.runtime` (state JSON, trust SQLite, etc.) are still **your** responsibility to back up (§12).

### I) What stays on the VPS

Redis, uploaded document processing, OCR, and API state files still use the VPS (or other services you configure). With Option B, only the **relational metadata / core store** lives on the remote Postgres instance described by `EXPERTEASE_POSTGRES_DSN`.

---

## 4) Compose file for production networking

Use `docker-compose.production.yml` as base, and add an override so API is not publicly exposed (define ports only in one of them and not for internal docker services)

Create `docker-compose.prod.override.yml`:

```yaml
services:
  api:
    ports:
      - "127.0.0.1:8000:8000"
    env_file:
      - .env.production.backend
    volumes:
      - ./.runtime:/app/.runtime

  ingestion-worker:
    env_file:
      - .env.production.backend
    volumes:
      - ./.runtime:/app/.runtime

  postgres:
    environment:
      POSTGRES_USER: expertease
      POSTGRES_PASSWORD: strong_password
      POSTGRES_DB: expertease
    ports:
      - "127.0.0.1:5433:5432"

  redis:
    ports:
      - "127.0.0.1:6379:6379"
```

**Compatibility with `Dockerfile.ocr`:** The base `docker-compose.production.yml` builds **`api`** and **`ingestion-worker`** from **`Dockerfile.ocr`** and tags the image **`expertease/app:3.12-ocr`** (Tesseract is installed in the image). This override should add **`ports`**, **`env_file`**, and **`volumes`** only — do **not** set `image: python:3.12-slim` (or any other base image) under **`api`** or **`ingestion-worker`** here, or Compose will use that image instead and **drop** the baked-in Tesseract. After changing the base file, run **`docker compose … build api ingestion-worker`** once before **`up`**.

For **Option B** only: **delete the entire `postgres:` block** from this override so nothing on this VPS binds or runs a duplicate Postgres process.

**Compose profile `bundled-postgres` (Option A only):** the base `docker-compose.production.yml` starts the `postgres` container **only** when this profile is active. For Option A, pick **one** convention:

- **CLI:** pass `--profile bundled-postgres` on every `docker compose … up` that should include Postgres.
- **systemd:** set `Environment=COMPOSE_PROFILES=bundled-postgres` in the unit (§8) so `up` lines can stay explicit with `postgres` in the service list.

For **Option B**, never set `COMPOSE_PROFILES=bundled-postgres` and never list `postgres` in `up`.

Start core services:

**Option A — Postgres in Docker on this VPS:**

```bash
cd /opt/expertease
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml --profile bundled-postgres up -d postgres redis api ingestion-worker
```

**Option B — Postgres on a different host (managed or other VPS):**

```bash
cd /opt/expertease
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml up -d redis api ingestion-worker
```

Apply migrations explicitly once:

```bash
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml exec -T api python scripts/run_migrations.py
```

Check health:

```bash
curl -sS http://127.0.0.1:8000/api/health/live
curl -sS http://127.0.0.1:8000/api/health/ready
```

---

## 5) Build and serve frontend (production static)

Install Node (LTS 20/22 recommended):

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt -y install nodejs
```

Build:

```bash
cd /opt/expertease/frontend
npm ci
npm run build
```

Dist output:
- `/opt/expertease/frontend/dist`

---

## 6) Nginx reverse proxy + static files

### 6.1 With domain (recommended)

Create `/etc/nginx/sites-available/expertease.conf`:

```nginx
server {
    listen 80;
    server_name your-domain.com www.your-domain.com;

    root /opt/expertease/frontend/dist;
    index index.html;

    # Frontend SPA
    location / {
        try_files $uri $uri/ /index.html;
    }

    # Backend API
    location /api/ {
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_pass http://127.0.0.1:8000;
    }

    # Optional: static docs path
    location /docs-static/ {
        alias /opt/expertease/docs/;
        autoindex on;
    }
}
```

Enable and reload:

```bash
sudo ln -sf /etc/nginx/sites-available/expertease.conf /etc/nginx/sites-enabled/expertease.conf
sudo nginx -t
sudo systemctl reload nginx
```

TLS with Let’s Encrypt:

```bash
sudo apt -y install certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com -d www.your-domain.com
```

Verify auto-renew:

```bash
systemctl status certbot.timer
sudo certbot renew --dry-run
```

### 6.2 Without domain (IP-only)

Use same Nginx config but:
- `server_name _;`
- no TLS cert issuance unless you use self-signed cert

Access via `http://<VPS_IP>`.

If you require HTTPS without domain, use internal PKI/self-signed and trust it on clients; this is operationally heavier and usually not recommended for public apps.

---

## 7) Firewall and basic hardening

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status
```

Also recommended:
- Disable password SSH auth (keys only)
- Disable root SSH login
- Install fail2ban
- Keep OS packages patched regularly

---

## 8) Systemd service for compose stack

Use **one** unit file matching your Postgres choice (Option A **or** B). Do not point `ExecStart` at `postgres` while using Option B, and do not set `COMPOSE_PROFILES=bundled-postgres` for Option B.

### Option A — bundled `postgres` on this VPS

Create `/etc/systemd/system/expertease-stack.service`:

```ini
[Unit]
Description=Expertease Docker Compose Stack (Postgres in Docker on this host)
After=docker.service
Requires=docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=/opt/expertease
Environment=COMPOSE_PROFILES=bundled-postgres
ExecStart=/usr/bin/docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml up -d postgres redis api ingestion-worker
ExecStop=/usr/bin/docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml down
TimeoutStartSec=0

[Install]
WantedBy=multi-user.target
```

### Option B — Postgres on another host (no local `postgres` container)

Create `/etc/systemd/system/expertease-stack.service` (same path; **do not** reuse Option A’s `Environment` or `postgres` in `ExecStart`):

```ini
[Unit]
Description=Expertease Docker Compose Stack (remote Postgres only)
After=docker.service
Requires=docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=/opt/expertease
ExecStart=/usr/bin/docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml up -d redis api ingestion-worker
ExecStop=/usr/bin/docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml down
TimeoutStartSec=0

[Install]
WantedBy=multi-user.target
```

Enable (either variant):

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now expertease-stack.service
```

---

## 9) First production validation

```bash
cd /opt/expertease
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml ps
curl -sS http://127.0.0.1:8000/api/health/live
curl -sS http://127.0.0.1:8000/api/health/ready
python scripts/smoke_production_core.py
```

Frontend checks:
- Open `/`
- Login/signup flows
- Create KB, upload doc, query, thread, trust pages

Billing checks:
- Open Billing -> Plans/Credits/Usage and confirm expected mode banner:
  - Enforcement `true`: normal finite balances and enforcement behavior.
  - Enforcement `false`: simulation banner + unlimited credit display (`∞`) while usage rows still accumulate.
- If testing publisher flows, open Publisher -> Earnings and confirm beta dummy notice appears.

---

## 10) Redeploy / update procedure

```bash
cd /opt/expertease
git fetch --all
git checkout main
git pull --ff-only

# Backend: Option A → include --profile bundled-postgres. Option B → omit that flag.
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml --profile bundled-postgres up -d --build api ingestion-worker

# Run migrations on new code
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml exec -T api python scripts/run_migrations.py

# Rebuild frontend static
cd /opt/expertease/frontend
npm ci
npm run build

# Reload nginx for static changes/config updates
sudo nginx -t && sudo systemctl reload nginx
```

Post-deploy:
- health endpoints
- smoke script
- a quick manual user flow

If you use **Option B**, use the same `docker compose … up -d --build api ingestion-worker` line **without** `--profile bundled-postgres`.

---

## 11) Rollback strategy

Code rollback (**Option A** — add `--profile bundled-postgres`; **Option B** — omit it):

```bash
cd /opt/expertease
git log --oneline -n 10
git checkout <known_good_commit>
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml --profile bundled-postgres up -d --build api ingestion-worker
cd /opt/expertease/frontend && npm ci && npm run build
sudo systemctl reload nginx
```

Data rollback:
- Restore Postgres from backup
- Restore `.runtime` files if needed
- Redis typically not source-of-truth for durable history, but back up if required by your ops policy

---

## 12) Backup policy (minimum production baseline)

### Option A — Postgres in Docker on this VPS

Daily logical backup:

```bash
docker exec expertease-postgres pg_dump -U expertease -d expertease | gzip > /opt/backups/expertease/expertease-$(date +%F).sql.gz
```

### Option B — Postgres on another host

Use the **provider’s or your own** automated backups and PITR where available. Optionally run `pg_dump` from a trusted host using `EXPERTEASE_POSTGRES_DSN` and store dumps off-site (S3-compatible bucket, etc.).

### Always

Also back up:
- `/opt/expertease/.runtime/` (state/trust sqlite if used)
- `.env.production.backend` (secure secret manager preferred)
- Nginx site config

Keep retention policy (e.g. 7 daily, 4 weekly, 3 monthly) and test restore at least monthly.

---

## 13) No-domain vs domain summary

- **Domain path (recommended):** DNS A record -> VPS IP, Nginx + Certbot TLS, serve app on `https://your-domain`.
- **No-domain path:** Nginx on IP over HTTP; usable for internal testing, less ideal for public production.

---

## 14) Notes you should know

- Security posture, authz, uploads, LLM risks, and OpenAPI exposure: **`docs/security_reference.md`**.
- `SKIP` in migrations is normal after first apply (tracked in `schema_migrations`).
- Billing foundation migrations currently include:
  - `0007_billing_and_earnings.sql` (billing/earnings tables and baseline).
  - `0008_billing_wallet_utc_reset.sql` (normalizes wallet trial reset behavior to UTC day boundaries for existing environments).
- Keep `python scripts/run_migrations.py` in every deploy so new schema changes (including billing) are applied safely in order.
- To fully reset DB data (not schema history), use `scripts/sql/reset_postgres_app_data.sql`.
- To truly re-run migrations from scratch, use a new empty DB (or wipe Postgres volume) then run migrations.
- **Option A** requires the Compose profile **`bundled-postgres`** (§4 / §8). **Option B** must **not** use that profile or the `postgres` service — one placement only.
- Do not expose Postgres/Redis publicly on VPS.
- Keep API behind Nginx and only expose 80/443.
- Always run migrations before validating new release behavior.

---

## 15) Quick command set (copy/paste)

### First install — Option A (Postgres container on this VPS)

```bash
cd /opt/expertease
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml --profile bundled-postgres up -d postgres redis api ingestion-worker
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml exec -T api python scripts/run_migrations.py
cd frontend && npm ci && npm run build
sudo nginx -t && sudo systemctl reload nginx
```

### First install — Option B (Postgres on another host only)

```bash
cd /opt/expertease
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml up -d redis api ingestion-worker
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml exec -T api python scripts/run_migrations.py
cd frontend && npm ci && npm run build
sudo nginx -t && sudo systemctl reload nginx
```

### Routine deploy — Option A

```bash
cd /opt/expertease
git pull --ff-only
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml --profile bundled-postgres up -d --build api ingestion-worker
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml exec -T api python scripts/run_migrations.py
cd frontend && npm ci && npm run build
sudo nginx -t && sudo systemctl reload nginx
```

### Routine deploy — Option B

```bash
cd /opt/expertease
git pull --ff-only
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml up -d --build api ingestion-worker
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml exec -T api python scripts/run_migrations.py
cd frontend && npm ci && npm run build
sudo nginx -t && sudo systemctl reload nginx
```

---

## 16) MVP / beta: is one VPS with **4 GB RAM** and **2 vCPU** enough?

**Yes, for a controlled MVP or private beta**, if Postgres is **not** on the same 4 GB box as the app stack (**Option B**, §3.6) and you keep optional heavy services off or minimal. **Option A** (Postgres container on the same VPS) can still work for a small beta, but RAM is shared with `api`, worker, and Redis—leave headroom.

Rough split on a **2 vCPU / 4 GB** app VPS when using **Option B** (Postgres elsewhere):

- **OS + Nginx:** small footprint.
- **Redis:** low RAM; AOF persistence is fine at beta scale.
- **`api` (FastAPI + uvicorn):** one worker process per container is typical; spikes during uploads and LLM calls—**2 vCPU** handles moderate concurrency; under heavy parallel ingestion + many concurrent LLM requests you will want more CPU or horizontal scaling.
- **`ingestion-worker`:** CPU-bound (parsing, OCR if enabled) and can contend with `api` on the same box—**watch load**; for OCR-heavy workloads consider a larger VPS or a separate worker machine later.
- **Neo4j + Qdrant** in `docker-compose.production.yml`: if you enable them for production paths, they add **substantial** RAM; on 4 GB you may **omit** those containers unless you truly need them, or run them on separate hosts.

**When 4 GB / 2 vCPU is tight:**

- Large concurrent user counts, big batch ingestion, always-on LLM synthesis, or running **Option A** Postgres **plus** Neo4j **plus** Qdrant **all** on the same 4 GB host.
- Memory pressure manifests as OOM kills, slow swaps, or Redis evictions—monitor with `docker stats` and host metrics.

**Practical recommendation for beta:**

- **2 vCPU / 4 GB app VPS** + **Postgres elsewhere** (Option B, e.g. managed DB with ~1–2 GB RAM to start) is a **reasonable and common** MVP layout.
- Add swap **only** as a short-term safety net (not a performance strategy).
- Plan an upgrade path (4 vCPU / 8 GB, or split worker) before a wide public launch or heavy OCR/embedding load.

