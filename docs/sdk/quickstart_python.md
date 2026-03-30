# Python SDK Quickstart

The product is **Xpert**; the installable Python package remains **`expertease`** (import paths unchanged).

## Install

```bash
pip install -e .
```

## Basic flow

```python
from expertease.sdk import ExperteaseClient

client = ExperteaseClient(base_url="http://127.0.0.1:8000", api_key="sdk-writer")

kb = client.create_kb(name="My KB", description="Docs", domain="AI", tags=["ai"])
resp = client.ask("What are transformer models?", options={"scope_kb_ids": [kb["kb_id"]]})
print(resp["answer"])
```

## Production notes

- Use tenant-scoped API keys.
- Enforce retry/backoff at caller boundaries.
- Keep query options explicit (scope and tone).
