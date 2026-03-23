from expertease.api import ExperteaseService, IngestRequest, QueryRequest
from expertease.impl import IndexedKnowledgeBase, build_indexed_pipeline


def test_answer_from_plan_bundle_uses_hydrated_evidence_bundle() -> None:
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
    service.ingest(IngestRequest(documents=["Alpha systems improve reliability."], source="test"))
    req = QueryRequest(text="why reliability", user_id="u1")
    plan = service.plan(req).plan
    bundle = service.retrieve(req).bundle  # serialized dict form
    out = service.answer_from_plan_bundle(request=req, plan=plan, bundle=bundle).response
    assert "answer" in out
    assert out.get("action") in {"answer", "clarify", "defer", "escalate"}
