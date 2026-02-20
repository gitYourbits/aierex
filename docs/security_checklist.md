# API Security Checklist

- Enforce tenant boundary checks on all write paths.
- Require API keys in hardened mode (`EXPERTEASE_REQUIRE_AUTH=true`).
- Enforce role checks (`reader`, `writer`, `admin`) for state-changing endpoints.
- Apply request throttling for read/write buckets.
- Emit audit and usage events for sensitive operations.
- Emit webhook events for validation/drift/thread-resolution lifecycle events.
- Keep CORS policy minimal in production deployments.
- Run regression tests before release:
  - `python -m unittest discover -s tests -p "test_*.py"`
  - `npm run test -- --run` (frontend)
  - `npm run build` (frontend)

