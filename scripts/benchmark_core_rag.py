from __future__ import annotations

import json
import statistics
import time
from pathlib import Path

from expertease.api import ExperteaseService, IngestRequest, QueryRequest
from expertease.impl import IndexedKnowledgeBase, build_indexed_pipeline


def _build_service() -> ExperteaseService:
    kb = IndexedKnowledgeBase()
    pipeline = build_indexed_pipeline(kb=kb)
    return ExperteaseService(
        kb=kb,
        query_engine=pipeline.query_engine,
        retrieval_engine=pipeline.retrieval_engine,
        analysis_engine=pipeline.analysis_engine,
        brain=pipeline.brain,
        community=pipeline.community,
    )


def main() -> int:
    service = _build_service()
    service.ingest(IngestRequest(documents=["Alpha architecture ensures reliability and accuracy."], source="bench"))
    service.ingest(IngestRequest(documents=["Beta finance report includes revenue figures."], source="bench"))
    queries = [
        "what does alpha architecture ensure",
        "summarize finance report",
        "compare architecture and finance documents",
    ]
    latencies = []
    for q in queries:
        start = time.perf_counter()
        _ = service.answer(QueryRequest(text=q)).response
        latencies.append((time.perf_counter() - start) * 1000.0)
    p50 = statistics.median(latencies)
    p95 = max(latencies)
    out = {"queries": len(queries), "p50_ms": round(p50, 2), "p95_ms": round(p95, 2), "latencies_ms": [round(v, 2) for v in latencies]}
    path = Path(".tmp/core_rag_benchmark.json")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(out, indent=2), encoding="utf-8")
    print(json.dumps(out))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
