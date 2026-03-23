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

## Public guide (unauth landing assistant)

- `EXPERTEASE_ENABLE_PUBLIC_GUIDE_LLM`: If `true` (or `1`/`yes`/`on`), the public guide uses the configured LLM to answer visitor questions; otherwise returns canned responses.
- `EXPERTEASE_PUBLIC_GUIDE_LLM_MODEL`: Model name for the public guide (e.g. `gpt-4.1-mini`). Falls back to `EXPERTEASE_OPENAI_MODEL` if unset.
- `EXPERTEASE_OPENAI_MODEL`: Default OpenAI model for synthesis and, when applicable, public guide.

## Notes

- If OpenAI values are not provided, the system falls back to local embeddings.
- If neither is set, the deterministic hash embedder is used for testing.
- In production pipeline wiring, vector/graph/metadata adapters must be explicitly configured; no in-memory index fallback is used.
- Tenant metadata strategy: service-level tenant guards stamp `tenant_id` into payload metadata, and the Postgres adapter mirrors it into a dedicated `tenant_id` column for indexing and audits.

## Core pipeline toggles

- `EXPERTEASE_ASYNC_INGESTION_ENABLED`: Enable async queue-backed ingestion path.
- `EXPERTEASE_QUERY_ROUTER_SPECIAL_FLOWS_ENABLED`: Enable deterministic special query workflows (list docs, full-doc summarize/rewrite, compare).
- `EXPERTEASE_OCR_ENABLED`: Enable OCR fallback for scanned/image docs.
- `EXPERTEASE_OCR_PROVIDER`: OCR provider (`local_ocr`, `paddle`, `http`, or `none`).
- `EXPERTEASE_OCR_ENDPOINT`: Endpoint for HTTP OCR provider.
- `EXPERTEASE_OCR_API_KEY`: API key for HTTP OCR provider.

## Enterprise/API hardening

- `EXPERTEASE_REQUIRE_AUTH`: If `true`, API key auth is required for protected endpoints.
  - **Strict vs public browsing:** When this is `false` (typical local/dev), the product may still allow unauthenticated access to selected public surfaces (e.g. public KB catalog/detail) per app configuration. When `true`, clients must authenticate (session or valid API key) for protected APIs; tune this for your deployment policy.
- `EXPERTEASE_API_KEYS`: Comma-separated API keys in `key:tenant:role` format (role: `reader|writer|admin`).
- `EXPERTEASE_RATE_LIMIT_PER_MIN`: Per-bucket request limit in one-minute windows.
- `EXPERTEASE_SEED_AUTH_DEMO`: If `false`, no demo users/tenants are pre-seeded at startup.
- `EXPERTEASE_SEED_DEMO_DATA`: If `false`, no demo KB/doc/thread data is pre-seeded at startup.
- `EXPERTEASE_STRICT_TRUST_READS`: If `true`, trust/dispute/drift endpoints do not synthesize fallback rows.
- `EXPERTEASE_TRUST_DB_PATH`: SQLite file path for persisted trust/admin read models and event log.
