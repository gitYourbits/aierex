# Documentation index

Modular docs aligned with the current product UX and backend. Start here, then open the topic you need.

## Authenticated UX & navigation

| Doc | Purpose |
|-----|---------|
| [`authenticated_ux_unified.md`](./authenticated_ux_unified.md) | Unified shell, route map, layout, home feed, legacy redirects |
| [`discussion_surfaces.md`](./discussion_surfaces.md) | Threads vs community feed, thread detail, idea posts, `@xpert` |
| [`assistants.md`](./assistants.md) | Platform assistant (TopBar), KB-scoped assistant, public guide |
| [`notifications.md`](./notifications.md) | In-app notifications, bell, `/notifications` |
| [`categories.md`](./categories.md) | Trending categories, sidebar & home filters |
| [`trust_reputation.md`](./trust_reputation.md) | Trust scores, reputation display, author stats |

## Architecture & data

| Doc | Purpose |
|-----|---------|
| [`architecture.md`](./architecture.md) | System shape, modules, pipelines |
| [`core_rag_current.md`](./core_rag_current.md) | Current core KB-doc pipeline (ingestion -> retrieval -> response) |
| [`pageindex_core_rag_integration.md`](./pageindex_core_rag_integration.md) | PageIndex / RAG integration notes |

## API & SDK

| Path | Purpose |
|------|---------|
| [`api/`](./api/) | HTTP contracts (e.g. Phase 2 enterprise) |
| [`sdk/`](./sdk/) | Client SDK notes |

## Operations & launch

| Doc | Purpose |
|-----|---------|
| [`admin_user_cli.md`](./admin_user_cli.md) | Create or promote **admin** users via `scripts/create_admin_user.py` (JSON state file); includes **Postgres production** notes |
| [`public_discovery_and_feeds.md`](./public_discovery_and_feeds.md) | Landing vs Home discovery, why not every publisher appears in lists |
| [`billing_reader_guide.md`](./billing_reader_guide.md) | Reader billing UX: plans, credits, usage/monitoring |
| [`publisher_earnings_guide.md`](./publisher_earnings_guide.md) | Publisher finance UX: earnings + bank account |
| [`revenue_model_internal_notes.md`](./revenue_model_internal_notes.md) | Internal/operator notes for billing ledger and reconciliation |
| [`internal_algorithms_and_monetization.md`](./internal_algorithms_and_monetization.md) | **Team-only:** trust/reputation formulas, credit metering, publisher settlement, env params (complements UI-safe copy) |
| [`about.md`](./about.md) | Internal product vocabulary & roadmap notes (**not** the public `/about` page) |
| [`env.md`](./env.md) | Environment variables |
| [`env_billing_metering.md`](./env_billing_metering.md) | Billing metering: model prices, USD/credit anchor, preflight caps, payout env (detail) |
| [`vps_production_deployment_guide.md`](./vps_production_deployment_guide.md) | Full VPS production deployment (Linux, Nginx, domain/no-domain, redeploy/rollback/backups) |
| [`production_setup.md`](./production_setup.md) | Production wiring |
| [`local_end_to_end_runbook.md`](./local_end_to_end_runbook.md) | Local API+worker+DB end-to-end run instructions |
| [`security_checklist.md`](./security_checklist.md) | Security review items |
| [`launch_checklist.md`](./launch_checklist.md) | Go-live checklist |
| [`production_fallbacks_and_limitations.md`](./production_fallbacks_and_limitations.md) | Fallback vs resilience vs stubs; strict-prod checklist |
| [`core_rag_deployment_smoke_checklist.md`](./core_rag_deployment_smoke_checklist.md) | Deterministic deployment smoke checklist |

## Other

| Doc | Purpose |
|-----|---------|
| [`backlog.md`](./backlog.md) | Unprioritized ideas & optional cleanup (not committed scope) |
| [`ui.md`](./ui.md) | Pointer to UX docs (historical Lovable checklist removed) |
| [`why_expertease_is_best_of_its_kind.md`](./why_expertease_is_best_of_its_kind.md) | Product positioning |

Frontend-specific setup: see `frontend/README.md`.
