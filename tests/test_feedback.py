from expertease.core.models import PlanFeedback, Query
from expertease.impl import IndexedKnowledgeBase, SimpleFeedbackRefiner
from expertease.impl import build_indexed_pipeline


def test_feedback_updates_trust_scores() -> None:
    kb = IndexedKnowledgeBase()
    pipeline = build_indexed_pipeline(kb=kb)
    query = Query(text="alpha", user_id="u1")
    plan = pipeline.query_engine.plan(query)
    kb.ingest(["alpha must be tested."])
    retrieval = pipeline.retrieval_engine.retrieve(plan)
    plan.plan_metadata["last_evidence_ids"] = [e.evidence_id for e in retrieval.bundle.evidence]

    refiner = SimpleFeedbackRefiner(kb=kb)
    feedback = PlanFeedback(cache_key=plan.cache_key, satisfaction=0.9, corrections=[])
    refiner.refine(plan, feedback)

    for atom_id in plan.plan_metadata["last_evidence_ids"]:
        assert kb.trust_scores.get(atom_id, 0.0) > 0.0
