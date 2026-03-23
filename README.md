# Expertease

Expertease is a modular knowledge-executing system that turns expert knowledge
into a structured substrate, plans queries deterministically, and retrieves
high-density evidence for reliable synthesis.

## Project goals

- Modular architecture for KB, memory, query planning, retrieval, analysis,
  brain/policy, and community validation.
- Deterministic-first pipelines with LLMs used only for synthesis.
- API-ready components to support external integrations.

## Repository layout

- `docs/` architecture and design notes — see **`docs/README.md`** for a modular index.
- `src/expertease/` core interfaces and pipeline scaffolding.

## Next steps

- Implement ingestion pipeline (semantic distillation, indices, KB memory).
- Build structured query planning + cache.
- Add retrieval orchestration (graph + vector + memory biasing).
- Replace in-memory adapters with production indices and stores.

## Quick usage

CLI demo:

```
python -m expertease.cli --ingest "A must be tested. [author: Ada] 2024." --query "why must we test"
```

You can also run:

```
python -m expertease --ingest "A must be tested." --query "why must we test"
```

Tenant-scoped query:

```
python -m expertease.cli --tenant t1 --query "what is testing"
```

Tenant metadata filter:

```
python -m expertease.cli --show-metadata-tenant t1 --show-metadata-scope documents
```

Local embeddings (default):

By default, the system uses `all-MiniLM-L6-v2` if `sentence-transformers` is installed.
Override with:

```
set EXPERTEASE_LOCAL_EMBED_MODEL=all-MiniLM-L6-v2
```

Environment configuration:

- See `docs/env.md` for adapter and embedder env vars.
- Production smoke checklist: `docs/core_rag_deployment_smoke_checklist.md`

With snapshots:

```
python -m expertease.cli --snapshot data --load --query "what is testing"
python -m expertease.cli --snapshot data --save --ingest "Testing improves quality."
```

Feedback and validation:

```
python -m expertease.cli --feedback <cache_key> --satisfaction 0.2 --user u1
python -m expertease.cli --validate atom-1 --accept --user u1
```

Ingestion job (queue + retry):

```
python -m expertease.cli --enqueue-ingest "Queued ingestion doc."
```

Helper script (prints cache key + atom ids):

```
python scripts/demo_feedback.py
```

Production migration + smoke:

```
python scripts/run_migrations.py
python scripts/smoke_production_core.py
```

Thread management and reputation:

```
python -m expertease.cli --create-thread t1 --thread-title "Testing debate" --thread-atoms atom-1
python -m expertease.cli --update-thread t1 --thread-status locked
python -m expertease.cli --update-thread t1 --thread-status contested
python -m expertease.cli --contest-thread t1
python -m expertease.cli --merge-threads t1 t2
python -m expertease.cli --resolve-thread t1
python -m expertease.cli --reputation u1
```

Service layer (API-style):

```python
from expertease.api import ExperteaseService, IngestRequest, QueryRequest
from expertease.impl import build_indexed_pipeline, IndexedKnowledgeBase

kb = IndexedKnowledgeBase()
pipeline = build_indexed_pipeline(kb=kb)
service = ExperteaseService(
    kb=kb,
    query_engine=pipeline.query_engine,
    retrieval_engine=pipeline.retrieval_engine,
    analysis_engine=pipeline.analysis_engine,
    brain=pipeline.brain,
    community=pipeline.community,
)

service.ingest(IngestRequest(documents=["Testing improves quality."], source="demo", tenant_id="t1"))
response = service.answer(QueryRequest(text="Why testing?"))
print(response.response["answer"])
```

Response metadata includes:
- `bundle`: structured evidence bundle
- `validation_summary`: accepted/rejected counts per atom
- `drift_flag`: true when contested threads exceed a threshold
- `dispute_summary`: counts of contested/resolved threads

## Productized docs (Phase 1/2)

- API endpoint catalog: `docs/api/endpoint_catalog.md`
- Companies/tenant contract: `docs/api/companies_tenant_contract.md`
- Phase 2 AaaS plan: `docs/api/phase2_companies_startups_aas.md`
- Dashboard contracts: `docs/api/dashboard_contracts.md`
- Webhook contracts: `docs/api/webhook_contracts.md`
- SDK parity: `docs/sdk/sdk_parity_matrix.md`
- SDK quickstarts: `docs/sdk/quickstart_python.md`, `docs/sdk/quickstart_typescript.md`