# Environment Variables

This project uses environment variables to configure adapters and embeddings.

## Adapters

- `EXPERTEASE_QDRANT_URL`: Qdrant HTTP URL.
- `EXPERTEASE_QDRANT_COLLECTION`: Qdrant collection name.
- `EXPERTEASE_NEO4J_URI`: Neo4j bolt URI.
- `EXPERTEASE_NEO4J_USER`: Neo4j username.
- `EXPERTEASE_NEO4J_PASSWORD`: Neo4j password.
- `EXPERTEASE_POSTGRES_DSN`: Postgres DSN for metadata store.
- `EXPERTEASE_SQLITE_PATH`: SQLite metadata DB path.
- `EXPERTEASE_REDIS_URL`: Redis URL for async ingestion queue.
- `EXPERTEASE_REDIS_JOBS_KEY`: Redis list key for ingestion queue.
- `EXPERTEASE_REDIS_JOBS_DLQ_KEY`: Redis list key for dead-letter queue.

## Embeddings

- `EXPERTEASE_OPENAI_API_KEY`: OpenAI API key (optional).
- `EXPERTEASE_OPENAI_EMBED_MODEL`: OpenAI embedding model name.
- `EXPERTEASE_LOCAL_EMBED_MODEL`: Local sentence-transformers model name.
- `EXPERTEASE_LOCAL_EMBED_DEFAULT`: Default local model name.

## Landing contact form (SMTP)

Used by `POST /api/public/contact`. When `EXPERTEASE_SMTP_HOST`, `EXPERTEASE_SMTP_USER`, and `EXPERTEASE_SMTP_PASSWORD` are set (and `EXPERTEASE_SMTP_FROM` is set or defaults to the SMTP user), submissions are sent as email to `EXPERTEASE_CONTACT_TO` (default `hello@aierex.com`). If SMTP is not configured or sending fails, the API still returns HTTP 200 with `{"ok": false, "message": "..."}` so the client can show a fallback.

- `EXPERTEASE_SMTP_HOST`: SMTP server hostname.
- `EXPERTEASE_SMTP_PORT`: Port (default `587`; use `465` with `EXPERTEASE_SMTP_USE_SSL=true` if your provider requires implicit TLS).
- `EXPERTEASE_SMTP_USER`: SMTP auth username (often the full mailbox address).
- `EXPERTEASE_SMTP_PASSWORD`: SMTP password or app password.
- `EXPERTEASE_SMTP_FROM`: Envelope/from address (defaults to `EXPERTEASE_SMTP_USER` when empty).
- `EXPERTEASE_CONTACT_TO`: Inbox that receives contact form messages (default `hello@aierex.com`).
- `EXPERTEASE_SMTP_USE_TLS`: Use STARTTLS after connect (default `true`).
- `EXPERTEASE_SMTP_USE_SSL`: Use SMTP_SSL instead of plain SMTP (default `false`).

## Public guide (unauth landing assistant)

- `EXPERTEASE_ENABLE_PUBLIC_GUIDE_LLM`: If `true` (or `1`/`yes`/`on`), the public guide uses the configured LLM to answer visitor questions; otherwise returns canned responses.
- `EXPERTEASE_PUBLIC_GUIDE_LLM_MODEL`: Model name for the public guide (e.g. `gpt-4.1-mini`). Falls back to `EXPERTEASE_OPENAI_MODEL` if unset.
- `EXPERTEASE_OPENAI_MODEL`: Default OpenAI model for synthesis and, when applicable, public guide.

## Notes

- If OpenAI values are not provided, the system falls back to local embeddings.
- If neither is set, the deterministic hash embedder is used for testing.
- In production pipeline wiring, vector/graph/metadata adapters must be explicitly configured; no in-memory index fallback is used.
- Tenant metadata strategy: service-level tenant guards stamp `tenant_id` into payload metadata, and the Postgres adapter mirrors it into a dedicated `tenant_id` column for indexing and audits.

## Citations and `citation_retrieval` metadata

- **No dedicated environment variables.** Per-turn `metadata.citation_retrieval` (chunks mapped to each `citation_id`) is always constructed on successful `/api/query/ask` core paths from the same evidence bundle as the answer.
- **Optional inline `[c-N]` markers** in the user-visible answer come from the same optional OpenAI synthesis step as before (`EXPERTEASE_ENABLE_LLM_SYNTHESIS` plus `OPENAI_API_KEY` / `EXPERTEASE_OPENAI_API_KEY` / `EXPERTEASE_OPENAI_MODEL`). When synthesis is off, the deterministic core answer is unchanged; citation transparency in the API payload still works.

## Core pipeline toggles

- `EXPERTEASE_MEMORY_AGENTIC_CORE_ENABLED`: When `true` (default in examples), enables **writes** to Postgres agentic memory: appending each successful core turn to the per-chat rolling chunk, cross-chat reference detection, `rebuild_cross_chat_memory`, and the `memory_only_rethink` short-circuit. When `false`, those paths are off; **reading** an existing per-chat chunk from Postgres for synthesis can still occur if data was written earlier. For a full memory experience in production, keep this `true` when using Postgres core store.
- `EXPERTEASE_PLATFORM_ASSISTANT_MEMORY_ENABLED`: When `true` (default), persists a **separate** rolling memory for the **authenticated platform assistant** per `(tenant_id, user_id)` in `core_platform_assistant_memory`. Independent of KB chat memory and cross-chat memory. Set `false` to disable reads/writes.
- `EXPERTEASE_ASYNC_INGESTION_ENABLED`: Enable async queue-backed ingestion path.
- `EXPERTEASE_QUERY_ROUTER_SPECIAL_FLOWS_ENABLED`: Enable deterministic special query workflows (list docs, full-doc summarize/rewrite, compare).
- `EXPERTEASE_ENABLE_QUERY_REFINEMENT`: Stateless LLM query rewrite per ask (core-rag), using the previous user/assistant turn + retriever instructions. Not persisted. **Default:** enabled when `OPENAI_API_KEY` or `EXPERTEASE_OPENAI_API_KEY` is set; set to `false` to disable. Set to `true` to force the call path (still requires a key for the actual API).
- `EXPERTEASE_PAGEINDEX_SPAN_MAX_CHARS`: Max characters per PageIndex `span_text` evidence injected into the hybrid retriever (default `12000`, clamped in code).
- `EXPERTEASE_OCR_ENABLED`: Enable OCR fallback for scanned/image docs.
- `EXPERTEASE_OCR_PROVIDER`: OCR provider (`local_ocr`, `paddle`, `http`, or `none`).
- `EXPERTEASE_OCR_ENDPOINT`: Endpoint for HTTP OCR provider.
- `EXPERTEASE_OCR_API_KEY`: API key for HTTP OCR provider.

## API documentation surface (OpenAPI / Swagger)

- `EXPERTEASE_EXPOSE_OPENAPI`: If `true` (default when **unset**), FastAPI serves `/docs`, `/redoc`, and `/openapi.json`. Set to `false` for production and any host reachable from untrusted networks to avoid publishing the full route and schema catalog (reduces reconnaissance aid for authorization probing). Local developers may leave unset or set `true`.

## Billing and earnings

**Metering, model price JSON, preflight caps, USD/credit anchor, and trust vs view payout toggles** are documented in detail in [`env_billing_metering.md`](./env_billing_metering.md). The list below stays as a quick index for all billing-related names.

- `EXPERTEASE_BILLING_ENFORCE_CHAT_CREDITS`: Enable credit enforcement on paid chat requests. Default `false` for safe rollout.
- `EXPERTEASE_BILLING_CREDITS_PER_USD`: Base conversion (default `20` credits per USD).
- `EXPERTEASE_BILLING_TOKENS_PER_CREDIT`: Token bucket size for 1 credit before ceiling rounding (default `1200`).
- `EXPERTEASE_BILLING_INFO_TRIAL_DAILY_CREDITS`: Daily trial credits for `information` desks (default `15`).
- `EXPERTEASE_BILLING_TAX_RATE_MAP`: Region tax map, e.g. `IN:18,GLOBAL:0`.
- `EXPERTEASE_BILLING_GATEWAY_RATE_PCT`: Percentage fee placeholder for payment processor (default `2.5`).
- `EXPERTEASE_BILLING_GATEWAY_FIXED_USD`: Fixed fee placeholder in USD (default `0.3`).
- `EXPERTEASE_BILLING_PUBLISHER_VIEWS_START`: Unique-view threshold where publisher payout rate starts (default `100`).
- `EXPERTEASE_BILLING_PUBLISHER_VIEWS_STEP`: Additional unique views needed for each +1% payout step (default `100`), capped in code at 30%.

## Enterprise/API hardening

- `EXPERTEASE_REQUIRE_AUTH`: If `true`, API key auth is required for protected endpoints.
  - **Strict vs public browsing:** When this is `false` (typical local/dev), the product may still allow unauthenticated access to selected public surfaces (e.g. public KB catalog/detail) per app configuration. When `true`, clients must authenticate (session or valid API key) for protected APIs; tune this for your deployment policy.
- `EXPERTEASE_API_KEYS`: Comma-separated API keys in `key:tenant:role` format (role: `reader|writer|admin`).
- `EXPERTEASE_RATE_LIMIT_PER_MIN`: Per-bucket request limit in one-minute windows.
- `EXPERTEASE_SEED_AUTH_DEMO`: If `false`, no demo users/tenants are pre-seeded at startup.
- `EXPERTEASE_SEED_DEMO_DATA`: If `false`, no demo KB/doc/thread data is pre-seeded at startup.
- `EXPERTEASE_STRICT_TRUST_READS`: If `true`, trust/dispute/drift endpoints do not synthesize fallback rows.
- `EXPERTEASE_TRUST_DB_PATH`: SQLite file path for persisted trust/admin read models and event log.
