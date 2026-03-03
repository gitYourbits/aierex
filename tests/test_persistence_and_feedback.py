import tempfile
import unittest
from pathlib import Path
import os
from uuid import uuid4

from expertease.api import (
    ExperteaseService,
    FeedbackRequest,
    IngestRequest,
    QueryRequest,
    ThreadMergeRequest,
    ThreadRequest,
    ThreadResolveRequest,
    ThreadUpdateRequest,
    ValidationRequest,
)
from expertease.job_handlers import IngestionJobHandler
from expertease.jobs import Job, JobQueue, JobRunner
from expertease.config import AdapterConfig, load_adapter_config
from expertease.factory import build_graph_index, build_metadata_store, build_vector_index
from expertease.impl.simple import DeterministicQueryParser, PlanDrivenRetrieval
from expertease.core.community_models import Thread, ValidationRecord
from expertease.core.models import ActionType, KnowledgeEdge, Query, Response
from expertease.impl import (
    InMemoryCommunityStore,
    InMemoryMetadataStore,
    InMemoryThreadIndex,
    InMemoryTrustGraph,
    IndexedKnowledgeBase,
    build_indexed_pipeline,
)
from expertease.adapters import SqliteMetadataStore
from expertease.core.embedder import SimpleHashEmbedder
from expertease.serialization import serialize_bundle, serialize_response
from expertease.storage import StorageManager


class PersistenceAndFeedbackTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls._tmp_base = Path(__file__).resolve().parent / ".tmp"
        cls._tmp_base.mkdir(parents=True, exist_ok=True)

    def test_snapshot_persistence_and_validation(self) -> None:
        kb = IndexedKnowledgeBase()
        thread_index = InMemoryThreadIndex()
        trust_graph = InMemoryTrustGraph()
        community_store = InMemoryCommunityStore()
        pipeline = build_indexed_pipeline(
            kb=kb,
            thread_index=thread_index,
            trust_graph=trust_graph,
            community_store=community_store,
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
        community_store.create_thread(
            Thread(thread_id="thread-2", atom_ids=[atom_id], title="Testing thread")
        )

        with tempfile.TemporaryDirectory(dir=self._tmp_base) as tmpdir:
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
                community_store=community_store,
            )
            storage.save_all()
            kb.trust_scores[atom_id] = 0.8
            storage.load_all()
            self.assertIn(atom_id, kb.atom_store.list_ids())
            self.assertIn(atom_id, thread_index.threads_for([atom_id]))
            self.assertIn("thread-2", community_store.list_threads_for_atoms([atom_id])[atom_id])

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

    def test_validation_summary_in_response(self) -> None:
        kb = IndexedKnowledgeBase()
        community_store = InMemoryCommunityStore()
        pipeline = build_indexed_pipeline(kb=kb, community_store=community_store)
        service = ExperteaseService(
            kb=kb,
            query_engine=pipeline.query_engine,
            retrieval_engine=pipeline.retrieval_engine,
            analysis_engine=pipeline.analysis_engine,
            brain=pipeline.brain,
            community=pipeline.community,
        )

        service.ingest(IngestRequest(documents=["Testing improves quality."], source="test"))
        atom_id = next(iter(kb.atom_store.list_ids()))
        community_store.add_validation(
            ValidationRecord(
                record_id="v1",
                atom_id=atom_id,
                user_id="u1",
                accepted=True,
            )
        )
        response = service.answer(QueryRequest(text="Testing"))
        summary = response.response["metadata"].get("validation_summary", {})
        self.assertIsInstance(summary, dict)

    def test_bundle_serialization(self) -> None:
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
        bundle = service.retrieve(QueryRequest(text="Testing")).bundle
        payload = serialize_bundle(bundle)
        self.assertIn("evidence", payload)

    def test_thread_update_and_merge(self) -> None:
        kb = IndexedKnowledgeBase()
        community_store = InMemoryCommunityStore()
        pipeline = build_indexed_pipeline(kb=kb, community_store=community_store)
        service = ExperteaseService(
            kb=kb,
            query_engine=pipeline.query_engine,
            retrieval_engine=pipeline.retrieval_engine,
            analysis_engine=pipeline.analysis_engine,
            brain=pipeline.brain,
            community=pipeline.community,
        )

        service.create_thread(
            ThreadRequest(thread_id="t1", atom_ids=["a1"], title="One", tags=["alpha"])
        )
        service.create_thread(
            ThreadRequest(thread_id="t2", atom_ids=["a2"], title="Two", tags=["beta"])
        )
        service.update_thread(ThreadUpdateRequest(thread_id="t1", status="locked"))
        service.merge_threads(ThreadMergeRequest(target_thread_id="t1", source_thread_id="t2"))
        threads = community_store.list_threads_for_atoms(["a1", "a2"])
        self.assertIn("t1", threads.get("a2", []))
        thread = community_store.get_thread("t1")
        self.assertEqual(thread.status.value, "locked")

    def test_reputation_persistence(self) -> None:
        community_store = InMemoryCommunityStore()
        community_store.add_validation(
            ValidationRecord(record_id="v1", atom_id="a1", user_id="u1", accepted=True)
        )
        path = self._tmp_base / f"community-{uuid4().hex}.json"
        community_store.save(str(path))
        fresh_store = InMemoryCommunityStore()
        fresh_store.load(str(path))
        self.assertEqual(fresh_store.reputation_for("u1")["accepted"], 1)

    def test_thread_merge_persistence(self) -> None:
        community_store = InMemoryCommunityStore()
        community_store.create_thread(Thread(thread_id="t1", atom_ids=["a1"], title="One"))
        community_store.create_thread(Thread(thread_id="t2", atom_ids=["a2"], title="Two"))
        community_store.merge_threads("t1", "t2")
        path = self._tmp_base / f"community-merge-{uuid4().hex}.json"
        community_store.save(str(path))
        fresh_store = InMemoryCommunityStore()
        fresh_store.load(str(path))
        threads = fresh_store.list_threads_for_atoms(["a2"])
        self.assertIn("t1", threads.get("a2", []))

    def test_metadata_store_persistence(self) -> None:
        store = InMemoryMetadataStore()
        store.put_document("doc-1", {"source": "test", "atom_count": 2})
        store.put_atom("atom-1", {"text": "A", "kind": "claim"})
        store.put_author("ada", {"name": "Ada"})
        path = self._tmp_base / f"metadata-{uuid4().hex}.json"
        store.save(str(path))
        fresh = InMemoryMetadataStore()
        fresh.load(str(path))
        self.assertIn("doc-1", fresh.list_documents())
        self.assertIn("atom-1", fresh.list_atoms())
        self.assertIn("ada", fresh.list_authors())

    def test_sqlite_metadata_store(self) -> None:
        path = self._tmp_base / f"meta-{uuid4().hex}.db"
        store = SqliteMetadataStore(str(path))
        store.put_document("doc-1", {"source": "test"})
        self.assertEqual(store.get_document("doc-1")["source"], "test")

    def test_postgres_metadata_store_optional(self) -> None:
        import os

        dsn = os.getenv("EXPERTEASE_POSTGRES_DSN")
        if not dsn:
            self.skipTest("Postgres DSN not configured")
        try:
            from expertease.adapters import PostgresMetadataStore
        except ImportError:
            self.skipTest("psycopg2 not installed")
        store = PostgresMetadataStore(dsn)
        store.put_document("doc-1", {"source": "test"})
        self.assertEqual(store.get_document("doc-1")["source"], "test")

    def test_ingestion_writes_metadata(self) -> None:
        kb = IndexedKnowledgeBase()
        metadata_store = InMemoryMetadataStore()
        pipeline = build_indexed_pipeline(kb=kb, metadata_store=metadata_store)
        service = ExperteaseService(
            kb=kb,
            query_engine=pipeline.query_engine,
            retrieval_engine=pipeline.retrieval_engine,
            analysis_engine=pipeline.analysis_engine,
            brain=pipeline.brain,
            community=pipeline.community,
        )
        service.ingest(IngestRequest(documents=["Testing improves quality. [author: Ada]"], source="test"))
        self.assertTrue(metadata_store.list_documents())
        self.assertTrue(metadata_store.list_atoms())
        self.assertTrue(metadata_store.list_authors())

    def test_job_retry_behavior(self) -> None:
        kb = IndexedKnowledgeBase()
        handler = IngestionJobHandler(kb)
        queue = JobQueue()
        queue.enqueue(Job(job_id="j1", payload={"documents": []}))
        runner = JobRunner(handler=handler, max_attempts=2, retry_delay=0)
        runner.run(queue)
        self.assertEqual(len(runner.failed), 1)

    def test_job_ingestion_success(self) -> None:
        kb = IndexedKnowledgeBase()
        handler = IngestionJobHandler(kb)
        queue = JobQueue()
        queue.enqueue(Job(job_id="j1", payload={"documents": ["Testing works."]}))
        runner = JobRunner(handler=handler, max_attempts=2, retry_delay=0)
        runner.run(queue)
        self.assertTrue(kb.atom_store.list_ids())

    def test_job_tenant_metadata(self) -> None:
        kb = IndexedKnowledgeBase()
        kb.metadata_store = InMemoryMetadataStore()
        handler = IngestionJobHandler(kb)
        queue = JobQueue()
        queue.enqueue(
            Job(job_id="j1", payload={"documents": ["Tenant doc"], "tenant_id": "t1"})
        )
        runner = JobRunner(handler=handler, max_attempts=2, retry_delay=0)
        runner.run(queue)
        self.assertIn("job-j1", kb.metadata_store.list_documents())
        atom_id = next(iter(kb.atom_store.list_ids()))
        self.assertEqual(kb.metadata_store.get_atom(atom_id).get("tenant_id"), "t1")

    def test_tenant_scope_in_plan(self) -> None:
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
        plan = service.plan(QueryRequest(text="Testing", tenant_id="t1")).plan
        self.assertEqual(plan.scope.get("tenant"), "t1")

    def test_parser_constraints(self) -> None:
        parser = DeterministicQueryParser()
        plan = parser.parse(Query(text="Give a brief summary, strict"))
        self.assertTrue(plan.constraints.get("summary"))
        self.assertTrue(plan.constraints.get("strict"))
        plan = parser.parse(Query(text="Explain for beginner with opposing views"))
        self.assertTrue(plan.constraints.get("beginner_level"))
        self.assertTrue(plan.constraints.get("opposing_views"))
        plan = parser.parse(Query(text="Expert level deep dive"))
        self.assertTrue(plan.constraints.get("expert_level"))

    def test_parser_author_kb_scope(self) -> None:
        parser = DeterministicQueryParser()
        plan = parser.parse(Query(text="Explain [author: Ada] using [kb: ML101]"))
        self.assertIn("Ada", plan.scope.get("authors", []))
        self.assertIn("ML101", plan.scope.get("kbs", []))

    def test_parser_time_scope(self) -> None:
        parser = DeterministicQueryParser()
        plan = parser.parse(Query(text="Latest trends in 2023"))
        self.assertEqual(plan.scope.get("time", {}).get("year"), "2023")
        plan = parser.parse(Query(text="latest research"))
        self.assertTrue(plan.scope.get("time", {}).get("recent"))
        plan = parser.parse(Query(text="Trends 2020-2023"))
        self.assertEqual(plan.scope.get("time", {}).get("from"), "2020")
        self.assertEqual(plan.scope.get("time", {}).get("to"), "2023")

    def test_subconscious_metadata_hints_applied(self) -> None:
        parser = DeterministicQueryParser()
        plan = parser.parse(
            Query(
                text="Help me with rollout options",
                metadata={
                    "subconscious_hints": {
                        "intent_hint": "decision",
                        "depth_hint": "expert",
                        "constraints": {"strict": True},
                        "subconscious_summary": "risk_averse",
                    }
                },
            )
        )
        self.assertEqual(plan.intent.value, "decision")
        self.assertEqual(plan.depth.value, "expert")
        self.assertTrue(plan.constraints.get("strict"))
        self.assertEqual(plan.scope.get("subconscious_summary"), "risk_averse")

    def test_subconscious_rule_fallback_applied(self) -> None:
        parser = DeterministicQueryParser()
        plan = parser.parse(Query(text="I am not sure, give me board-ready advice"))
        self.assertEqual(plan.intent.value, "decision")
        self.assertTrue(plan.constraints.get("step_by_step"))
        self.assertTrue(plan.constraints.get("beginner_level"))
        self.assertTrue(plan.constraints.get("strict"))

    def test_parser_combined_scopes(self) -> None:
        parser = DeterministicQueryParser()
        plan = parser.parse(Query(text="latest [author: Ada] [kb: ML101]"))
        self.assertTrue(plan.scope.get("time", {}).get("recent"))
        self.assertIn("Ada", plan.scope.get("authors", []))
        self.assertIn("ML101", plan.scope.get("kbs", []))

    def test_dependency_graph_relation(self) -> None:
        parser = DeterministicQueryParser()
        plan = parser.parse(Query(text="Explain X and if Y then Z"))
        deps = plan.plan_metadata.get("dependencies", [])
        self.assertTrue(any("conditional:" in edge[1] for edge in deps))

    def test_novelty_filter_reduces_duplicates(self) -> None:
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
        service.ingest(IngestRequest(documents=["Repeat point. Repeat point."], source="test"))
        bundle = service.retrieve(QueryRequest(text="Repeat")).bundle
        contents = [item["content"] for item in bundle["evidence"]]
        self.assertEqual(len(contents), len(set(contents)))

    def test_supersession_prefers_newer(self) -> None:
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
                documents=[
                    "Policy statement in 2020. Policy statement in 2023."
                ],
                source="test",
            )
        )
        bundle = service.retrieve(QueryRequest(text="Policy statement")).bundle
        contents = [item["content"] for item in bundle["evidence"]]
        self.assertTrue(any("2023" in text for text in contents))

    def test_confidence_bounds(self) -> None:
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
        service.ingest(IngestRequest(documents=["One relevant statement."], source="test"))
        bundle = service.retrieve(QueryRequest(text="statement")).bundle
        self.assertGreaterEqual(bundle["confidence"], 0.0)
        self.assertLessEqual(bundle["confidence"], 1.0)

    def test_confidence_drops_with_conflict_penalty(self) -> None:
        scorer = PlanDrivenRetrieval._compute_confidence
        low_conf = scorer(
            evidence_count=3,
            contradiction_density=0.9,
            avg_trust=0.2,
            novelty_ratio=1.0,
            conflict_cluster_count=4,
        )
        high_conf = scorer(
            evidence_count=3,
            contradiction_density=0.1,
            avg_trust=0.2,
            novelty_ratio=1.0,
            conflict_cluster_count=0,
        )
        self.assertLess(low_conf, high_conf)

    def test_plan_cache_invalidation_on_ingest(self) -> None:
        kb = IndexedKnowledgeBase()
        pipeline = build_indexed_pipeline(kb=kb)
        engine = pipeline.query_engine
        plan = engine.plan(Query(text="Testing"))
        self.assertIsNotNone(engine.cache.get(plan.cache_key))
        kb.ingest(["New doc"], source="test")
        self.assertIsNone(engine.cache.get(plan.cache_key))

    def test_tenant_scoped_retrieval(self) -> None:
        kb = IndexedKnowledgeBase()
        metadata_store = InMemoryMetadataStore()
        kb.metadata_store = metadata_store
        pipeline = build_indexed_pipeline(kb=kb, metadata_store=metadata_store)
        service = ExperteaseService(
            kb=kb,
            query_engine=pipeline.query_engine,
            retrieval_engine=pipeline.retrieval_engine,
            analysis_engine=pipeline.analysis_engine,
            brain=pipeline.brain,
            community=pipeline.community,
        )
        service.ingest(IngestRequest(documents=["Doc A"], source="tenant:t1"))
        service.ingest(IngestRequest(documents=["Doc B"], source="tenant:t2"))
        result = service.retrieve(QueryRequest(text="Doc", tenant_id="t1")).bundle
        self.assertTrue(all(item["source"].find("tenant:t1") != -1 for item in result["evidence"]))

    def test_embedder_determinism(self) -> None:
        embedder = SimpleHashEmbedder(dim=4)
        self.assertEqual(embedder.embed("test"), embedder.embed("test"))

    def test_local_embedder_default_smoke(self) -> None:
        try:
            from expertease.adapters import LocalSentenceTransformerEmbedder
        except ImportError:
            self.skipTest("sentence-transformers not installed")
        try:
            embedder = LocalSentenceTransformerEmbedder("all-MiniLM-L6-v2")
        except ImportError:
            self.skipTest("sentence-transformers not installed")
        values = embedder.embed("test")
        self.assertTrue(values)

    def test_qdrant_smoke(self) -> None:
        try:
            from expertease.adapters import QdrantVectorIndex
        except ImportError:
            self.skipTest("qdrant-client not installed")
        try:
            index = QdrantVectorIndex("http://localhost:6333", "expertease_test")
        except Exception:
            # Valid in environments where Qdrant is not running.
            return
        self.assertIsNotNone(index)

    def test_qdrant_integration_optional(self) -> None:
        import os

        url = os.getenv("EXPERTEASE_QDRANT_URL")
        collection = os.getenv("EXPERTEASE_QDRANT_COLLECTION")
        if not url or not collection:
            self.skipTest("Qdrant env not configured")
        try:
            from expertease.adapters import QdrantVectorIndex
        except ImportError:
            self.skipTest("qdrant-client not installed")

        index = QdrantVectorIndex(url, collection)
        from expertease.core.models import KnowledgeAtom, Query

        atom = KnowledgeAtom(
            atom_id="q1",
            text="Testing improves quality.",
            kind="claim",
            source="qdrant",
            embedding=[0.1, 0.2, 0.3, 0.4],
            metadata={},
        )
        index.add([atom])
        query = Query(text="Testing", metadata={"embedding": [0.1, 0.2, 0.3, 0.4]})
        results = index.search(query, limit=1)
        self.assertTrue(results)

    def test_neo4j_integration_optional(self) -> None:
        import os

        uri = os.getenv("EXPERTEASE_NEO4J_URI")
        user = os.getenv("EXPERTEASE_NEO4J_USER")
        password = os.getenv("EXPERTEASE_NEO4J_PASSWORD")
        if not uri or not user or not password:
            self.skipTest("Neo4j env not configured")
        try:
            from expertease.adapters import Neo4jGraphIndex
        except ImportError:
            self.skipTest("neo4j not installed")
        index = Neo4jGraphIndex(uri, user, password)
        from expertease.core.models import KnowledgeEdge

        index.add_edges([KnowledgeEdge(source_id="a", target_id="b", relation="related")])
        neighbors = index.neighbors(["a"], hops=1)
        self.assertIn("b", neighbors)

    def test_tenant_guard(self) -> None:
        kb = IndexedKnowledgeBase()
        pipeline = build_indexed_pipeline(kb=kb)
        service = ExperteaseService(
            kb=kb,
            query_engine=pipeline.query_engine,
            retrieval_engine=pipeline.retrieval_engine,
            analysis_engine=pipeline.analysis_engine,
            brain=pipeline.brain,
            community=pipeline.community,
            allowed_tenants=["t1"],
        )
        with self.assertRaises(PermissionError):
            service.answer(QueryRequest(text="Testing", tenant_id="t2"))

    def test_tenant_guard_on_ingest(self) -> None:
        kb = IndexedKnowledgeBase()
        pipeline = build_indexed_pipeline(kb=kb)
        service = ExperteaseService(
            kb=kb,
            query_engine=pipeline.query_engine,
            retrieval_engine=pipeline.retrieval_engine,
            analysis_engine=pipeline.analysis_engine,
            brain=pipeline.brain,
            community=pipeline.community,
            allowed_tenants=["t1"],
        )
        with self.assertRaises(PermissionError):
            service.ingest(IngestRequest(documents=["Doc"], tenant_id="t2"))

    def test_config_loading(self) -> None:
        os.environ["EXPERTEASE_QDRANT_URL"] = "http://localhost:6333"
        config = load_adapter_config()
        self.assertEqual(config.qdrant_url, "http://localhost:6333")

    def test_production_vector_requires_adapter(self) -> None:
        with self.assertRaises(NotImplementedError):
            build_vector_index(AdapterConfig())

    def test_production_graph_requires_adapter(self) -> None:
        with self.assertRaises(NotImplementedError):
            build_graph_index(AdapterConfig())

    def test_production_metadata_requires_adapter(self) -> None:
        with self.assertRaises(NotImplementedError):
            build_metadata_store(AdapterConfig())

    def test_contested_thread_annotation(self) -> None:
        kb = IndexedKnowledgeBase()
        community_store = InMemoryCommunityStore()
        pipeline = build_indexed_pipeline(kb=kb, community_store=community_store)
        service = ExperteaseService(
            kb=kb,
            query_engine=pipeline.query_engine,
            retrieval_engine=pipeline.retrieval_engine,
            analysis_engine=pipeline.analysis_engine,
            brain=pipeline.brain,
            community=pipeline.community,
        )
        service.ingest(IngestRequest(documents=["Testing improves quality."], source="test"))
        atom_id = next(iter(kb.atom_store.list_ids()))
        service.create_thread(
            ThreadRequest(thread_id="t1", atom_ids=[atom_id], title="Debate")
        )
        service.update_thread(ThreadUpdateRequest(thread_id="t1", status="contested"))
        response = service.answer(QueryRequest(text="Testing"))
        contested = response.response["metadata"].get("contested_threads", [])
        self.assertIn("t1", contested)

    def test_thread_resolution(self) -> None:
        community_store = InMemoryCommunityStore()
        community_store.create_thread(Thread(thread_id="t1", atom_ids=["a1"], title="Debate"))
        community_store.update_thread("t1", status="contested")
        community_store.resolve_thread("t1")
        thread = community_store.get_thread("t1")
        self.assertEqual(thread.status.value, "closed")

    def test_resolved_thread_annotation(self) -> None:
        kb = IndexedKnowledgeBase()
        community_store = InMemoryCommunityStore()
        pipeline = build_indexed_pipeline(kb=kb, community_store=community_store)
        service = ExperteaseService(
            kb=kb,
            query_engine=pipeline.query_engine,
            retrieval_engine=pipeline.retrieval_engine,
            analysis_engine=pipeline.analysis_engine,
            brain=pipeline.brain,
            community=pipeline.community,
        )
        service.ingest(IngestRequest(documents=["Testing improves quality."], source="test"))
        atom_id = next(iter(kb.atom_store.list_ids()))
        service.create_thread(
            ThreadRequest(thread_id="t1", atom_ids=[atom_id], title="Debate")
        )
        service.update_thread(ThreadUpdateRequest(thread_id="t1", status="contested"))
        service.resolve_thread(ThreadResolveRequest(thread_id="t1"))
        response = service.answer(QueryRequest(text="Testing"))
        resolved = response.response["metadata"].get("resolved_threads", [])
        self.assertIn("t1", resolved)

    def test_dispute_summary(self) -> None:
        kb = IndexedKnowledgeBase()
        community_store = InMemoryCommunityStore()
        pipeline = build_indexed_pipeline(kb=kb, community_store=community_store)
        service = ExperteaseService(
            kb=kb,
            query_engine=pipeline.query_engine,
            retrieval_engine=pipeline.retrieval_engine,
            analysis_engine=pipeline.analysis_engine,
            brain=pipeline.brain,
            community=pipeline.community,
        )
        service.ingest(IngestRequest(documents=["Testing improves quality."], source="test"))
        atom_id = next(iter(kb.atom_store.list_ids()))
        service.create_thread(ThreadRequest(thread_id="t1", atom_ids=[atom_id], title="Debate"))
        service.update_thread(ThreadUpdateRequest(thread_id="t1", status="contested"))
        response = service.answer(QueryRequest(text="Testing"))
        summary = response.response["metadata"].get("dispute_summary", {})
        self.assertEqual(summary.get("contested_count"), 1)

    def test_summary_constraint_output(self) -> None:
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
        service.ingest(IngestRequest(documents=["A. B. C."], source="test"))
        plan = pipeline.query_engine.plan(Query(text="summary of testing"))
        plan.constraints["summary"] = True
        response = pipeline.analysis_engine.evaluate(plan, pipeline.retrieval_engine.retrieve(plan))
        self.assertNotIn("B", response.answer)

    def test_opposing_views_output(self) -> None:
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
                documents=[
                    "Testing is effective for reliability.",
                    "Testing can slow delivery when overused.",
                ],
                source="test",
            )
        )
        plan = pipeline.query_engine.plan(Query(text="opposing views on testing"))
        plan.constraints["opposing_views"] = True
        response = pipeline.analysis_engine.evaluate(plan, pipeline.retrieval_engine.retrieve(plan))
        self.assertIn("Conflicting viewpoints", response.answer)

    def test_retrieval_benchmark_quality_gate(self) -> None:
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
                documents=[
                    "Testing improves reliability through quick feedback loops.",
                    "Excessive testing can slow product delivery in some teams.",
                    "Risk-based testing balances speed and quality outcomes.",
                ],
                source="benchmark",
            )
        )

        checks = [
            ("summary of testing", "Answer based on", {}),
            ("opposing views on testing", "Conflicting viewpoints", {"opposing_views": True}),
            ("step by step testing", "Step-by-step", {"step_by_step": True}),
        ]
        passed = 0
        for query_text, expected_snippet, constraints in checks:
            plan = pipeline.query_engine.plan(Query(text=query_text))
            plan.constraints.update(constraints)
            response = pipeline.analysis_engine.evaluate(plan, pipeline.retrieval_engine.retrieve(plan))
            if expected_snippet in response.answer:
                passed += 1
        pass_rate = passed / len(checks)
        self.assertGreaterEqual(pass_rate, 0.66)

    def test_hybrid_ranking_prefers_trust_when_scores_tie(self) -> None:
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
                documents=[
                    "Testing strategy alpha for release readiness.",
                    "Testing strategy beta for release readiness.",
                ],
                source="ranking-test",
            )
        )
        atom_ids = kb.atom_store.list_ids()
        self.assertGreaterEqual(len(atom_ids), 2)
        alpha_ids = [atom_id for atom_id in atom_ids if "alpha" in (kb.atom_store.get(atom_id).text.lower() if kb.atom_store.get(atom_id) else "")]
        beta_ids = [atom_id for atom_id in atom_ids if "beta" in (kb.atom_store.get(atom_id).text.lower() if kb.atom_store.get(atom_id) else "")]
        self.assertTrue(alpha_ids and beta_ids)
        for atom_id in alpha_ids:
            kb.trust_scores[atom_id] = -0.1
        for atom_id in beta_ids:
            kb.trust_scores[atom_id] = 0.8

        bundle = service.retrieve(QueryRequest(text="testing strategy")).bundle
        ranked_ids = [item["id"] for item in bundle["evidence"]]
        self.assertTrue(any(atom_id in ranked_ids[:1] for atom_id in beta_ids))

    def test_conflict_cluster_metadata(self) -> None:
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
        service.ingest(IngestRequest(documents=["A. Not A."], source="test"))
        result = service.retrieve(QueryRequest(text="A"))
        clusters = result.bundle.get("metadata", {}).get("conflict_clusters", [])
        self.assertIsInstance(clusters, list)

    def test_beginner_expert_prefix(self) -> None:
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
                documents=[
                    "Testing improves quality through faster feedback.",
                    "Advanced testing strategies optimize reliability at scale.",
                ],
                source="test",
            )
        )
        plan = pipeline.query_engine.plan(Query(text="testing"))
        plan.constraints["beginner_level"] = True
        response = pipeline.analysis_engine.evaluate(plan, pipeline.retrieval_engine.retrieve(plan))
        self.assertTrue(response.answer.startswith("Beginner-friendly:"))
        plan.constraints.clear()
        plan.constraints["expert_level"] = True
        response = pipeline.analysis_engine.evaluate(plan, pipeline.retrieval_engine.retrieve(plan))
        self.assertTrue(response.answer.startswith("Expert-level detail:"))

    def test_step_by_step_format(self) -> None:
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
        service.ingest(IngestRequest(documents=["Step one. Step two."], source="test"))
        plan = pipeline.query_engine.plan(Query(text="step by step"))
        plan.constraints["step_by_step"] = True
        response = pipeline.analysis_engine.evaluate(plan, pipeline.retrieval_engine.retrieve(plan))
        self.assertIn("Step-by-step", response.answer)

    def test_drift_flag(self) -> None:
        kb = IndexedKnowledgeBase()
        community_store = InMemoryCommunityStore()
        pipeline = build_indexed_pipeline(kb=kb, community_store=community_store)
        service = ExperteaseService(
            kb=kb,
            query_engine=pipeline.query_engine,
            retrieval_engine=pipeline.retrieval_engine,
            analysis_engine=pipeline.analysis_engine,
            brain=pipeline.brain,
            community=pipeline.community,
        )
        service.ingest(IngestRequest(documents=["Testing improves quality."], source="test"))
        atom_id = next(iter(kb.atom_store.list_ids()))
        service.create_thread(ThreadRequest(thread_id="t1", atom_ids=[atom_id], title="Debate 1"))
        service.create_thread(ThreadRequest(thread_id="t2", atom_ids=[atom_id], title="Debate 2"))
        service.update_thread(ThreadUpdateRequest(thread_id="t1", status="contested"))
        service.update_thread(ThreadUpdateRequest(thread_id="t2", status="contested"))
        response = service.answer(QueryRequest(text="Testing"))
        self.assertTrue(response.response["metadata"].get("drift_flag", False))

    def test_drift_invalidation(self) -> None:
        kb = IndexedKnowledgeBase()
        community_store = InMemoryCommunityStore()
        pipeline = build_indexed_pipeline(kb=kb, community_store=community_store)
        engine = pipeline.query_engine
        plan = engine.plan(Query(text="Testing"))
        self.assertIsNotNone(engine.cache.get(plan.cache_key))
        service = ExperteaseService(
            kb=kb,
            query_engine=pipeline.query_engine,
            retrieval_engine=pipeline.retrieval_engine,
            analysis_engine=pipeline.analysis_engine,
            brain=pipeline.brain,
            community=pipeline.community,
        )
        service.ingest(IngestRequest(documents=["Testing improves quality."], source="test"))
        atom_id = next(iter(kb.atom_store.list_ids()))
        service.create_thread(ThreadRequest(thread_id="t1", atom_ids=[atom_id], title="Debate 1"))
        service.create_thread(ThreadRequest(thread_id="t2", atom_ids=[atom_id], title="Debate 2"))
        service.update_thread(ThreadUpdateRequest(thread_id="t1", status="contested"))
        service.update_thread(ThreadUpdateRequest(thread_id="t2", status="contested"))
        _ = service.answer(QueryRequest(text="Testing"))
        self.assertIsNone(engine.cache.get(plan.cache_key))

    def test_weighted_validation_updates(self) -> None:
        kb = IndexedKnowledgeBase()
        community_store = InMemoryCommunityStore()
        trust_graph = InMemoryTrustGraph()
        pipeline = build_indexed_pipeline(
            kb=kb,
            community_store=community_store,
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
        service.ingest(IngestRequest(documents=["Testing improves quality."], source="test"))
        atom_id = next(iter(kb.atom_store.list_ids()))
        community_store.add_validation(
            ValidationRecord(record_id="v1", atom_id=atom_id, user_id="u1", accepted=True)
        )
        community_store.add_validation(
            ValidationRecord(record_id="v2", atom_id=atom_id, user_id="u1", accepted=False)
        )
        community_store.add_validation(
            ValidationRecord(record_id="v3", atom_id=atom_id, user_id="u1", accepted=True)
        )
        service.validate(ValidationRequest(atom_id=atom_id, accepted=True, user_id="u1"))
        expected_weight = 0.5 + (2 / 3)
        self.assertAlmostEqual(
            trust_graph.get_trust("u1", atom_id), 0.2 * expected_weight, places=3
        )

    def test_reputation_weighted_trust(self) -> None:
        kb = IndexedKnowledgeBase()
        community_store = InMemoryCommunityStore()
        trust_graph = InMemoryTrustGraph()
        pipeline = build_indexed_pipeline(
            kb=kb,
            community_store=community_store,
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
        service.ingest(IngestRequest(documents=["Testing improves quality."], source="test"))
        atom_id = next(iter(kb.atom_store.list_ids()))
        community_store.add_validation(
            ValidationRecord(record_id="v1", atom_id=atom_id, user_id="u1", accepted=True)
        )
        community_store.add_validation(
            ValidationRecord(record_id="v2", atom_id=atom_id, user_id="u1", accepted=True)
        )
        community_store.add_validation(
            ValidationRecord(record_id="v3", atom_id=atom_id, user_id="u1", accepted=False)
        )

        plan = service.plan(QueryRequest(text="Testing", user_id="u1")).plan
        _ = service.answer(QueryRequest(text="Testing", user_id="u1"))
        service.feedback_request(
            FeedbackRequest(cache_key=plan.cache_key, satisfaction=0.8, corrections=[])
        )
        expected_weight = 0.5 + (2 / 3)
        expected = 0.1 * expected_weight
        self.assertAlmostEqual(trust_graph.get_trust("u1", atom_id), expected, places=3)

    def test_tenant_policy_profile_applied(self) -> None:
        kb = IndexedKnowledgeBase()
        pipeline = build_indexed_pipeline(
            kb=kb,
            tenant_policy_overrides={"t1": {"lookup.min_evidence": 3}},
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
            IngestRequest(
                documents=["Testing improves reliability.", "Automated tests catch regressions."],
                source="test",
                tenant_id="t1",
            )
        )
        tenant_response = service.answer(QueryRequest(text="testing", tenant_id="t1"))
        self.assertEqual(tenant_response.response["action"], "clarify")

    def test_brain_tone_adaptation(self) -> None:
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
        service.ingest(IngestRequest(documents=["Use clear language."], source="test"))
        response = service.answer(QueryRequest(text="beginner explanation of testing"))
        self.assertEqual(response.response["metadata"].get("tone"), "beginner")
        self.assertIn(response.response["metadata"].get("depth_style"), {"concise", "balanced"})
        self.assertIn(response.response["metadata"].get("assertiveness"), {"low", "medium", "high"})

    def test_human_in_loop_recommendations(self) -> None:
        kb = IndexedKnowledgeBase()
        community_store = InMemoryCommunityStore()
        pipeline = build_indexed_pipeline(kb=kb, community_store=community_store)
        service = ExperteaseService(
            kb=kb,
            query_engine=pipeline.query_engine,
            retrieval_engine=pipeline.retrieval_engine,
            analysis_engine=pipeline.analysis_engine,
            brain=pipeline.brain,
            community=pipeline.community,
        )
        service.ingest(
            IngestRequest(documents=["Testing improves quality. [author: Ada]"], source="test")
        )
        atom_id = next(iter(kb.atom_store.list_ids()))
        service.create_thread(
            ThreadRequest(thread_id="t1", atom_ids=[atom_id], title="Testing discussion")
        )
        response = service.answer(QueryRequest(text="testing"))
        hil = response.response["metadata"].get("human_in_loop", {})
        self.assertIn("threads", hil)
        self.assertIn("t1", hil["threads"])

    def test_tenant_behavior_profile_applied(self) -> None:
        pipeline = build_indexed_pipeline(
            tenant_behavior_overrides={
                "t1": {"caution_threshold": 0.2, "assertive_threshold": 0.5}
            }
        )
        adapted = pipeline.brain.adapt(
            Query(text="testing"),
            Response(
                action=ActionType.ANSWER,
                answer="Testing helps quality.",
                confidence=0.3,
                citations=[],
                metadata={"tenant": "t1", "constraints": {}, "depth": "shallow"},
            ),
        )
        self.assertEqual(adapted.metadata.get("assertiveness"), "medium")
        self.assertFalse(adapted.answer.startswith("Caution:"))

    def test_policy_predictability_is_deterministic(self) -> None:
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
                documents=[
                    "Testing reduces regressions by validating expected behavior.",
                    "Automated tests improve release confidence.",
                ],
                source="policy-determinism",
            )
        )
        first = service.answer(QueryRequest(text="testing summary")).response
        second = service.answer(QueryRequest(text="testing summary")).response
        self.assertEqual(first["action"], second["action"])
        self.assertEqual(first["metadata"].get("reason"), second["metadata"].get("reason"))

    def test_escalation_trigger_high_contradiction(self) -> None:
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
                documents=[
                    "Testing always speeds delivery.",
                    "Testing often slows delivery.",
                ],
                source="policy-escalation",
            )
        )
        atom_ids = kb.atom_store.list_ids()
        if len(atom_ids) >= 2:
            kb.graph_index.add_edges(
                [
                    KnowledgeEdge(source_id=atom_ids[0], target_id=atom_ids[1], relation="contradicts"),
                    KnowledgeEdge(source_id=atom_ids[1], target_id=atom_ids[0], relation="contradicts"),
                    KnowledgeEdge(source_id=atom_ids[0], target_id=atom_ids[1], relation="conflicts"),
                ]
            )
        response = service.answer(QueryRequest(text="testing")).response
        self.assertEqual(response["action"], "clarify")
        self.assertEqual(response["metadata"].get("reason"), "high_contradiction")


if __name__ == "__main__":
    unittest.main()
