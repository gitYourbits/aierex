# Aierex — AI Era Experience Browser

**Aierex** is an AI information and knowledge-experience platform built around a structured knowledge-execution core. Its goal is to make specialized human expertise easier to organize, discover, explore, and use through natural-language interaction.

Rather than treating an entire document collection as undifferentiated chatbot context, Aierex is designed to structure knowledge, plan queries, retrieve supporting evidence, and provide a foundation for traceable AI-generated responses. The repository currently contains a Python knowledge-engine package (`expertease`), a frontend application, API and integration contracts, a TypeScript SDK area, operational scripts, and tests.

> **Project status:** Aierex is under active development. This repository contains working CLI and service-layer examples alongside evolving application, API, SDK, and deployment components. The presence of production configuration and deployment checklists should not be interpreted as a claim that every component is production-hardened.

---

## Product direction

Aierex is intended to bridge the gap between valuable but difficult-to-access human expertise and scalable AI experiences.

The broader product direction is to let specialized knowledge become a structured, usable resource: people should be able to explore a subject, ask questions in their own words, and receive responses grounded in the relevant knowledge rather than generic model output. The system is being developed with modular knowledge components and tenant-aware integration paths so that it can support different knowledge domains and product experiences over time.

The current repository focuses on the underlying knowledge system and its application/integration foundations. Publisher workflows, commercial packaging, and broader platform experiences are documented as product direction and staged plans; they should not be assumed to be fully implemented merely because they appear in the documentation.

## Core design principles

- **Knowledge before chat:** organize and retrieve relevant knowledge instead of relying on a prompt over an unstructured document dump.
- **Evidence-oriented responses:** make retrieved evidence available to the response and service layers.
- **Deterministic-first execution:** keep planning and system operations structured, using language models where synthesis is needed rather than delegating every step to an unconstrained LLM.
- **Modular architecture:** separate knowledge-base, memory, query-planning, retrieval, analysis, policy/brain, and community-validation responsibilities.
- **Tenant awareness:** support tenant-scoped queries and metadata operations.
- **Feedback and validation:** provide mechanisms for feedback, atom validation, discussion threads, disputes, and reputation.
- **Integration readiness:** expose service/API-oriented interfaces and document API, webhook, dashboard, and SDK contracts.

## What is currently represented in the repository

The following capabilities are reflected in the current README examples, package metadata, scripts, and repository structure.

### Knowledge ingestion and querying

- CLI examples for ingesting text and querying the knowledge system.
- Tenant-scoped query execution.
- Tenant- and scope-filtered metadata inspection.
- A Python service layer with `IngestRequest` and `QueryRequest` objects.
- An indexed pipeline builder and `IndexedKnowledgeBase` implementation.

### Retrieval and evidence

- A retrieval/query pipeline exposed through the service layer.
- Structured evidence bundles returned as response metadata.
- Optional local embeddings using `all-MiniLM-L6-v2` when `sentence-transformers` is installed.
- Configuration points for embedding and storage adapters documented in `docs/env.md`.

### Snapshots and operational workflows

- Save/load snapshot examples for preserving and reusing local knowledge state.
- Queued ingestion examples, including a queue-and-retry workflow.
- Migration and production smoke-check scripts.
- Environment examples for local backend and production configuration.
- Production-oriented Docker configuration, including an OCR-specific Dockerfile and a production Compose file.

### Feedback, validation, and community workflows

- Satisfaction feedback associated with query cache keys.
- Accept/reject validation actions for knowledge atoms.
- Thread creation and status updates, including locked and contested states.
- Thread contesting, merging, and resolution commands.
- Reputation lookup.
- Response metadata for validation summaries, drift flags, and dispute summaries.

### Application and integration surface

- A `frontend/` application directory.
- A Python backend package under `src/expertease/`.
- A TypeScript SDK directory under `sdk/typescript/`.
- API, tenant, dashboard, webhook, and SDK documentation.
- A `tests/` directory.

The exact implementation and maturity of individual frontend screens, API routes, SDK methods, and storage adapters should be verified against their source modules and the relevant documentation before being treated as stable public contracts.

---

## High-level architecture

Aierex separates the knowledge lifecycle into distinct responsibilities:

```text
Knowledge sources
      │
      ▼
Ingestion and knowledge-base layer
      │
      ▼
Structured knowledge, metadata and memory
      │
      ▼
Query planning
      │
      ▼
Retrieval and evidence assembly
      │
      ▼
Analysis and policy/brain layer
      │
      ▼
Response synthesis
      │
      ▼
Feedback, atom validation and community review
```

This diagram represents the repository's architectural organization and design direction, not a guarantee that every stage is fully implemented or production-backed in every execution path. See the architecture notes under `docs/` for the detailed design.

## Repository structure

```text
.
├── docs/                         # Architecture, environment, API, SDK and deployment docs
├── frontend/                     # Browser application
├── scripts/                      # Demo, migration and operational scripts
├── sdk/
│   └── typescript/               # TypeScript SDK area
├── src/
│   └── expertease/               # Python knowledge-engine and service package
├── tests/                         # Automated tests
├── .env.local.backend.example    # Local backend environment template
├── .env.production.example       # Production environment template
├── Dockerfile.ocr                # OCR-oriented container definition
├── docker-compose.production.yml # Production Compose configuration
└── pyproject.toml                # Python package metadata and dependencies
```

The Python distribution is named `expertease`, while **Aierex** is the broader product and repository name.

---

## Getting started

### Requirements

- Python 3.10 or later.
- The Python dependencies declared in `pyproject.toml`.
- Optional: `sentence-transformers` for the documented local embedding model.

### Install the Python package

From the repository root:

```bash
python -m venv .venv
```

Activate the environment, then install the project:

```bash
# macOS / Linux
source .venv/bin/activate

# Windows PowerShell
.venv\Scripts\Activate.ps1

python -m pip install --upgrade pip
python -m pip install -e .
```

### Run a CLI ingestion and query example

```bash
python -m expertease.cli \
  --ingest "A must be tested. [author: Ada] 2024." \
  --query "Why must we test?"
```

The package also documents the module entry point:

```bash
python -m expertease \
  --ingest "A must be tested." \
  --query "Why must we test?"
```

### Tenant-scoped query

```bash
python -m expertease.cli --tenant t1 --query "What is testing?"
```

### Inspect tenant metadata

```bash
python -m expertease.cli \
  --show-metadata-tenant t1 \
  --show-metadata-scope documents
```

---

## CLI workflows

The following commands are documented in the repository's current README. Run them from the repository root in the configured Python environment.

### Snapshots

Load a snapshot and query it:

```bash
python -m expertease.cli --snapshot data --load --query "What is testing?"
```

Save a snapshot while ingesting text:

```bash
python -m expertease.cli \
  --snapshot data \
  --save \
  --ingest "Testing improves quality."
```

### Feedback and atom validation

Submit satisfaction feedback for a query cache key:

```bash
python -m expertease.cli \
  --feedback <cache_key> \
  --satisfaction 0.2 \
  --user u1
```

Accept or reject a knowledge atom:

```bash
python -m expertease.cli --validate atom-1 --accept --user u1
```

A helper script is also provided to print a cache key and atom IDs:

```bash
python scripts/demo_feedback.py
```

### Queued ingestion

Enqueue an ingestion job:

```bash
python -m expertease.cli --enqueue-ingest "Queued ingestion document."
```

The repository describes this workflow as queue-based ingestion with retry support. Configure the required adapters and environment variables before using it outside a local demonstration.

### Community threads and reputation

Create a discussion thread:

```bash
python -m expertease.cli \
  --create-thread t1 \
  --thread-title "Testing debate" \
  --thread-atoms atom-1
```

Update its status:

```bash
python -m expertease.cli --update-thread t1 --thread-status locked
python -m expertease.cli --update-thread t1 --thread-status contested
```

Contest, merge, resolve, or inspect reputation:

```bash
python -m expertease.cli --contest-thread t1
python -m expertease.cli --merge-threads t1 t2
python -m expertease.cli --resolve-thread t1
python -m expertease.cli --reputation u1
```

---

## Python service-layer example

The repository documents a service-oriented integration path through `ExperteaseService`:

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

service.ingest(
    IngestRequest(
        documents=["Testing improves quality."],
        source="demo",
        tenant_id="t1",
    )
)

response = service.answer(QueryRequest(text="Why testing?"))
print(response.response["answer"])
```

### Response metadata

The documented response metadata includes:

- `bundle` — the structured evidence bundle.
- `validation_summary` — accepted/rejected counts per knowledge atom.
- `drift_flag` — indicates when contested threads exceed a configured threshold.
- `dispute_summary` — counts of contested and resolved threads.

The exact response schema and stability guarantees are defined by the implementation and API documentation.

---

## Embeddings and configuration

### Local embeddings

The current README documents `all-MiniLM-L6-v2` as the default local embedding model when `sentence-transformers` is installed.

To select the model explicitly:

```bash
# macOS / Linux
export EXPERTEASE_LOCAL_EMBED_MODEL=all-MiniLM-L6-v2

# Windows PowerShell
$env:EXPERTEASE_LOCAL_EMBED_MODEL = "all-MiniLM-L6-v2"
```

### Environment files and variables

Use the example environment files as templates:

- `.env.local.backend.example`
- `.env.production.example`

The adapter and embedding configuration reference is `docs/env.md`. Do not commit API keys, database credentials, or other secrets to the repository. Populate local or deployment-specific environment variables through your own secure environment configuration.

---

## Deployment and operations

The repository includes production-oriented assets and checks:

- `docker-compose.production.yml` — production Compose configuration.
- `Dockerfile.ocr` — OCR-specific container definition.
- `scripts/run_migrations.py` — migration runner.
- `scripts/smoke_production_core.py` — production-core smoke check.
- `docs/core_rag_deployment_smoke_checklist.md` — deployment smoke checklist.

Run the documented migration and smoke-check scripts from the repository root after configuring the required environment and services:

```bash
python scripts/run_migrations.py
python scripts/smoke_production_core.py
```

These assets provide a starting point for deployment and validation. Review the environment guide and smoke checklist for required services, adapter configuration, and deployment-specific prerequisites before running them.

---

## Documentation map

The `docs/` directory contains the detailed architecture and integration references. Key documents currently referenced by the project include:

### Architecture and operations

- `docs/README.md` — documentation index.
- `docs/env.md` — environment variables, adapters, and embedding configuration.
- `docs/core_rag_deployment_smoke_checklist.md` — deployment validation checklist.

### API and product integration

- `docs/api/endpoint_catalog.md` — API endpoint catalog.
- `docs/api/companies_tenant_contract.md` — company and tenant contract.
- `docs/api/phase2_companies_startups_aas.md` — Phase 2 companies/startups AaaS plan.
- `docs/api/dashboard_contracts.md` — dashboard contracts.
- `docs/api/webhook_contracts.md` — webhook contracts.

### SDKs

- `docs/sdk/sdk_parity_matrix.md` — SDK parity matrix.
- `docs/sdk/quickstart_python.md` — Python SDK quickstart.
- `docs/sdk/quickstart_typescript.md` — TypeScript SDK quickstart.
- `sdk/typescript/` — TypeScript SDK implementation area.

For the latest details, consult the relevant document and source module. A documented contract or planned phase is not necessarily proof that every associated endpoint or workflow is already implemented.

---

## Development status and roadmap

Aierex is being developed incrementally. Current repository examples cover ingestion/query flows, tenant-aware operations, evidence metadata, feedback and validation, thread workflows, snapshots, and service-layer integration. The broader roadmap includes further work in areas such as:

- Deepening semantic ingestion and knowledge distillation.
- Expanding structured query planning and cache behaviour.
- Advancing retrieval orchestration across graph, vector, and memory signals.
- Replacing or augmenting in-memory adapters with production-grade indices and persistent stores.
- Continuing frontend, API, and SDK integration work against the documented contracts.
- Hardening deployment, observability, tenant isolation, and operational reliability for broader use.

These are development priorities, not claims that every item is complete today. See the architecture notes, API plans, and SDK documentation for the current implementation boundaries.

---

## Contributing and project use

Aierex is evolving as a modular system. When extending it, preserve clear boundaries between ingestion, knowledge storage, query planning, retrieval, analysis/policy, synthesis, and validation. Prefer explicit contracts and tests for changes that affect service interfaces, tenant isolation, evidence metadata, or persisted data.

Before deploying changes, review the relevant environment and production smoke-check documentation. Never commit secrets or real user data.

---

## Naming

- **Aierex** — the product and repository name; short for **AI Era Experience Browser**.
- **Expertease** — the Python package/module name used by the current backend and CLI (`python -m expertease`).

The names refer to different layers of the same project: Aierex is the broader product, while `expertease` is the current Python implementation package.
