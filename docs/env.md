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

## Embeddings

- `EXPERTEASE_OPENAI_API_KEY`: OpenAI API key (optional).
- `EXPERTEASE_OPENAI_EMBED_MODEL`: OpenAI embedding model name.
- `EXPERTEASE_LOCAL_EMBED_MODEL`: Local sentence-transformers model name.
- `EXPERTEASE_LOCAL_EMBED_DEFAULT`: Default local model name.

## Notes

- If OpenAI values are not provided, the system falls back to local embeddings.
- If neither is set, the deterministic hash embedder is used for testing.
