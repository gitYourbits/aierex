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

- `docs/` architecture and design notes.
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

service.ingest(IngestRequest(documents=["Testing improves quality."], source="demo"))
response = service.answer(QueryRequest(text="Why testing?"))
print(response.response["answer"])
```