# Post Option-B: Remaining Work Register

This file is the explicit, consolidated list of what remains after the Option-B refactor.
It is written to remove ambiguity and map directly to your detailed UX/architecture requirements.

## What Option-B completed

- Core reliability-first RAG path preserved and validated.
- Strict production behavior improved (seed/synthetic reductions, persistence hardening).
- Role split and namespaced UX (`/author/*`, `/reader/*`) implemented.
- Public landing + tenant explore paths added.
- Assistant-mode wiring + bounded synthesis + context assembly integrated.
- Personalization/feed foundations implemented.
- Admin removed from end-user navigation.
- Phase-2 company/startup API-as-a-service documentation set created.

## Remaining items (explicit)

## 1) Absolute “no synthetic/projection-like behavior” final cutover

- Replace any remaining projector-style trust/dashboard derivations with fully persisted domain tables/models as source-of-truth reads only.
- Add formal persistence schema/version policy for trust analytics rows over time (not only projection snapshots).
- Add explicit “strict production acceptance test” that fails on any synthetic fallback path.

## 2) Personalization depth (from practical to fully robust)

- Current personalization is practical scoring (usage + relevance + trust/freshness).
- Remaining:
  - richer interest graph evolution (topic transitions over time),
  - negative preference signals and decay windows,
  - explainable ranking trace endpoint for each feed item.

## 3) Assistant variants: deeper specialization

- Current assistant modes exist (`public-guide`, `reader-personal`, `author-ops`, `core-rag`).
- Remaining:
  - stronger per-mode system prompts/contracts,
  - mode-specific memory policy budgets,
  - mode-specific output schemas and evaluation gates.

## 4) Query quality and confidence calibration hardening

- Add benchmark pack for vague-but-relevant queries to reduce false low-confidence cases.
- Add confidence calibration report with threshold tuning per intent/tenant profile.
- Add stronger doc extraction quality checks for edge docx/pdf formats in real beta datasets.

## 5) Reader UX parity with “chatgpt-like” interaction details

- Chat list/room and thread linking are present.
- Remaining:
  - full conversation ergonomics polish (shortcut workflows, richer message controls),
  - improved temporary-chat experience from feed search interrogations.

## 6) Author analytics maturity

- KPI/trend indicators are live and persisted.
- Remaining:
  - richer charting and historical windows (weekly/monthly),
  - assignment/workflow-level operations for author-side issue handling if needed.

## 7) Trust/reputation explainability in-product

- Mechanics are documented in architecture.
- Remaining:
  - dedicated in-app “Why this trust score?” explainer surfaces,
  - traceable trust event timeline per author/KB.

## 8) Enterprise external integrations “fully active” test closure

Skipped tests are infra-dependent and still need explicit env-backed execution in your machine:
- `test_neo4j_integration_optional`
- `test_postgres_metadata_store_optional`
- `test_qdrant_integration_optional`

To close these as PASS (not skipped), run backend with all adapter env vars configured and services up.

## 9) Phase-2 API/SDK implementation (currently documented, not built)

Documented under:
- `docs/api/phase2_companies_startups_aas.md`
- `docs/api/endpoint_catalog.md`
- `docs/sdk/sdk_parity_matrix.md`

Remaining:
- actual SDK parity implementation for chats/threads/trust/feeds/workspaces,
- contract versioning and compatibility guarantees in code/runtime.

## 10) Final launch governance package

- Add one final sign-off artifact:
  - release checklist with pass/fail per requirement,
  - known limitations (if any),
  - rollback and incident runbook.

## Recommended next execution order

1. Full persisted-only trust/dashboard cutover.
2. External integration tests from skipped -> pass.
3. Confidence calibration + vague-query benchmark hardening.
4. Assistant-mode deep specialization and memory budgets.
5. Final launch governance package and sign-off.
