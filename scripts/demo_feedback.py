from expertease.api import ExperteaseService, IngestRequest, QueryRequest
from expertease.impl import build_indexed_pipeline, IndexedKnowledgeBase


def main() -> None:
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
    plan = service.plan(QueryRequest(text="Testing", user_id="u1")).plan
    atom_ids = list(kb.atom_store.list_ids())

    print("cache_key:", plan.cache_key)
    print("atom_ids:", atom_ids)


if __name__ == "__main__":
    main()
