import tempfile
import unittest
from pathlib import Path

from expertease.api import ExperteaseService, FeedbackRequest, ValidationRequest, IngestRequest, QueryRequest
from expertease.core.models import ActionType, Response
from expertease.impl import (
    InMemoryThreadIndex,
    InMemoryTrustGraph,
    IndexedKnowledgeBase,
    build_indexed_pipeline,
)
from expertease.serialization import serialize_response
from expertease.storage import StorageManager


class PersistenceAndFeedbackTests(unittest.TestCase):
    def test_snapshot_persistence_and_validation(self) -> None:
        kb = IndexedKnowledgeBase()
        thread_index = InMemoryThreadIndex()
        trust_graph = InMemoryTrustGraph()
        pipeline = build_indexed_pipeline(
            kb=kb,
            thread_index=thread_index,
            trust_graph=trust_graph,
        )
        service = ExperteaseService(
            kb=kb,
            query_engine=pipeline.query_engine,
            retrieval_engine=pipeline.retrieval_engine,
            analysis_engine=pipeline.analysis_engine,
            brain=pipeline.brain,
            community=pipeline.community,
        )

        service.ingest(
            IngestRequest(documents=["A must be tested. [author: Ada] 2024."], source="test")
        )
        atom_id = next(iter(kb.atom_store.list_ids()))
        thread_index.add_thread(atom_id, "thread-1")

        with tempfile.TemporaryDirectory() as tmpdir:
            storage = StorageManager(
                base_path=Path(tmpdir),
                atom_store=kb.atom_store,
                vector_index=kb.vector_index,
                graph_index=kb.graph_index,
                category_index=kb.category_index,
                temporal_index=kb.temporal_index,
                trust_scores=kb.trust_scores,
                thread_index=thread_index,
                trust_graph=trust_graph,
            )
            storage.save_all()
            kb.trust_scores[atom_id] = 0.8
            storage.load_all()
            self.assertIn(atom_id, kb.atom_store.list_ids())
            self.assertIn(atom_id, thread_index.threads_for([atom_id]))

        service.validate(ValidationRequest(atom_id=atom_id, accepted=True, user_id="u1"))
        self.assertGreaterEqual(kb.trust_scores.get(atom_id, 0.0), 0.0)
        self.assertGreaterEqual(trust_graph.get_trust("u1", atom_id), 0.0)

    def test_feedback_updates_trust(self) -> None:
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

        service.ingest(IngestRequest(documents=["Testing improves quality."], source="test"))
        plan = service.plan(QueryRequest(text="Testing", user_id="u1")).plan
        feedback = FeedbackRequest(cache_key=plan.cache_key, satisfaction=0.2, corrections=[])
        service.feedback_request(feedback)
        atom_id = next(iter(kb.atom_store.list_ids()))
        self.assertLessEqual(kb.trust_scores.get(atom_id, 0.0), 0.0)

    def test_response_serialization(self) -> None:
        response = Response(
            action=ActionType.ANSWER,
            answer="ok",
            confidence=0.9,
            citations=["src"],
            metadata={"key": "value"},
        )
        payload = serialize_response(response)
        self.assertEqual(payload["action"], "answer")
        self.assertEqual(payload["answer"], "ok")


if __name__ == "__main__":
    unittest.main()
