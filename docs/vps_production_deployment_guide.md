# VPS Production Deployment Guide (Linux, End-to-End)

This is the full, production-grade deployment runbook for Xpert on a Linux VPS.

It covers:
- OS choice
- Docker + service layout
- Backend API + ingestion worker + Postgres + Redis
- Frontend static hosting
- Reverse proxy (Nginx), with and without domain
- TLS, firewall, health checks, backups, redeploy, rollback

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

- `postgres` (Docker volume: persistent data)
- `redis` (Docker volume: persistent queue state)
- `api` (`uvicorn expertease.web_api:app`)
- `ingestion-worker` (`python -m expertease.workers.ingestion_worker`)
- `nginx` on host:
  - serves frontend static files from `frontend/dist`
  - optional static docs
  - reverse-proxies `/api/*` to backend

Important production rule:
- Do **not** expose backend directly to internet. Bind backend to localhost only, and expose only `80/443` from Nginx.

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
- `EXPERTEASE_REQUIRE_AUTH=true`
- `EXPERTEASE_SEED_AUTH_DEMO=false`
- `EXPERTEASE_SEED_DEMO_DATA=false`
- `EXPERTEASE_STRICT_TRUST_READS=true`
- `EXPERTEASE_POSTGRES_DSN=postgresql://expertease:strong_password@postgres:5432/expertease`
- `EXPERTEASE_REDIS_URL=redis://redis:6379/0`
- Set real `OPENAI_API_KEY` only if LLM paths are desired
- Set state file path to persistent location, e.g. `/app/.runtime/expertease_state.json`
- Set trust sqlite path similarly, e.g. `/app/.runtime/expertease_trust.db`

Create runtime directory:

```bash
mkdir -p /opt/expertease/.runtime
```

---

## 4) Compose file for production networking

Use `docker-compose.production.yml` as base, and add an override so API is not publicly exposed.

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

Start core services:

```bash
cd /opt/expertease
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml up -d postgres redis api ingestion-worker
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

Create `/etc/systemd/system/expertease-stack.service`:

```ini
[Unit]
Description=Expertease Docker Compose Stack
After=docker.service
Requires=docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=/opt/expertease
ExecStart=/usr/bin/docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml up -d postgres redis api ingestion-worker
ExecStop=/usr/bin/docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml down
TimeoutStartSec=0

[Install]
WantedBy=multi-user.target
```

Enable:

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

---

## 10) Redeploy / update procedure

```bash
cd /opt/expertease
git fetch --all
git checkout main
git pull --ff-only

# Backend deps/image startup path
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml up -d --build api ingestion-worker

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

---

## 11) Rollback strategy

Code rollback:
```bash
cd /opt/expertease
git log --oneline -n 10
git checkout <known_good_commit>
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml up -d --build api ingestion-worker
cd /opt/expertease/frontend && npm ci && npm run build
sudo systemctl reload nginx
```

Data rollback:
- Restore Postgres from backup
- Restore `.runtime` files if needed
- Redis typically not source-of-truth for durable history, but back up if required by your ops policy

---

## 12) Backup policy (minimum production baseline)

Postgres daily backup:

```bash
docker exec expertease-postgres pg_dump -U expertease -d expertease | gzip > /opt/backups/expertease/expertease-$(date +%F).sql.gz
```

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

- `SKIP` in migrations is normal after first apply (tracked in `schema_migrations`).
- To fully reset DB data (not schema history), use `scripts/sql/reset_postgres_app_data.sql`.
- To truly re-run migrations from scratch, use a new empty DB (or wipe Postgres volume) then run migrations.
- Do not expose Postgres/Redis publicly on VPS.
- Keep API behind Nginx and only expose 80/443.
- Always run migrations before validating new release behavior.

---

## 15) Quick command set (copy/paste)

### First install
```bash
cd /opt/expertease
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml up -d postgres redis api ingestion-worker
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml exec -T api python scripts/run_migrations.py
cd frontend && npm ci && npm run build
sudo nginx -t && sudo systemctl reload nginx
```

### Routine deploy
```bash
cd /opt/expertease
git pull --ff-only
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml up -d --build api ingestion-worker
docker compose -f docker-compose.production.yml -f docker-compose.prod.override.yml exec -T api python scripts/run_migrations.py
cd frontend && npm ci && npm run build
sudo nginx -t && sudo systemctl reload nginx
```

