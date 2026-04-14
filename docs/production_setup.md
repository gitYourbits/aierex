# Production Setup (Current)

This page is intentionally concise and points to the current non-redundant runbooks.

## Source-of-truth docs

- Full VPS production deployment runbook: `docs/vps_production_deployment_guide.md`
- Local full run path: `docs/local_end_to_end_runbook.md`
- Deployment smoke validation: `docs/core_rag_deployment_smoke_checklist.md`
- Current core pipeline details: `docs/core_rag_current.md`
- Environment variable reference: `docs/env.md`
- Billing deployment mode (live enforcement vs beta simulation) is documented in `docs/vps_production_deployment_guide.md` (`EXPERTEASE_BILLING_ENFORCE_CHAT_CREDITS`).

## Fast path commands

```bash
docker compose -f docker-compose.production.yml --profile bundled-postgres up -d
python -m pip install -e .
python scripts/run_migrations.py
python -m uvicorn expertease.web_api:app --host 127.0.0.1 --port 8000
python -m expertease.workers.ingestion_worker --poll-interval-s 0.5
python scripts/smoke_production_core.py
```

