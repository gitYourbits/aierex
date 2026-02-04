from __future__ import annotations

import argparse
from pathlib import Path

from expertease.api import (
    ExperteaseService,
    FeedbackRequest,
    IngestRequest,
    QueryRequest,
    ThreadMergeRequest,
    ValidationRequest,
    ThreadUpdateRequest,
    ThreadRequest,
    ThreadResolveRequest,
)
from expertease.job_handlers import IngestionJobHandler
from expertease.jobs import Job, JobQueue, JobRunner
from expertease.impl import (
    build_indexed_pipeline,
    IndexedKnowledgeBase,
    InMemoryCommunityStore,
    InMemoryMetadataStore,
    InMemoryThreadIndex,
    InMemoryTrustGraph,
)
from expertease.storage import StorageManager


def main() -> None:
    parser = argparse.ArgumentParser(description="Expertease demo CLI")
    parser.add_argument("--ingest", nargs="*", help="Documents to ingest")
    parser.add_argument("--query", help="Query text")
    parser.add_argument("--snapshot", help="Directory for snapshot save/load")
    parser.add_argument("--load", action="store_true", help="Load snapshot before running")
    parser.add_argument("--save", action="store_true", help="Save snapshot after running")
    parser.add_argument("--feedback", help="Feedback cache key")
    parser.add_argument("--satisfaction", type=float, help="Feedback satisfaction 0-1")
    parser.add_argument("--correct", nargs="*", help="Correction atom ids")
    parser.add_argument("--validate", help="Atom id to validate")
    parser.add_argument("--accept", action="store_true", help="Accept validation")
    parser.add_argument("--reject", action="store_true", help="Reject validation")
    parser.add_argument("--user", help="User id for feedback/validation")
    parser.add_argument("--tenant", help="Tenant id for requests")
    parser.add_argument("--create-thread", help="Thread id to create")
    parser.add_argument("--thread-title", help="Thread title")
    parser.add_argument("--thread-atoms", nargs="*", help="Atom ids for thread")
    parser.add_argument("--thread-tags", nargs="*", help="Thread tags")
    parser.add_argument("--update-thread", help="Thread id to update")
    parser.add_argument("--thread-status", help="Thread status (open/locked/closed/contested)")
    parser.add_argument("--merge-threads", nargs=2, help="Merge source into target")
    parser.add_argument("--resolve-thread", help="Resolve thread id")
    parser.add_argument("--contest-thread", help="Mark thread as contested")
    parser.add_argument("--reputation", help="Show reputation for user id")
    parser.add_argument("--show-metadata", action="store_true", help="Print metadata store snapshot")
    parser.add_argument("--show-metadata-tenant", help="Filter metadata by tenant id")
    parser.add_argument(
        "--show-metadata-scope",
        choices=["documents", "atoms", "authors", "all"],
        default="all",
        help="Limit metadata output scope",
    )
    parser.add_argument("--enqueue-ingest", nargs="*", help="Queue ingestion docs as a job")
    parser.add_argument("--show-bundle", action="store_true", help="Print response metadata bundle")
    args = parser.parse_args()

    kb = IndexedKnowledgeBase()
    thread_index = InMemoryThreadIndex()
    trust_graph = InMemoryTrustGraph()
    community_store = InMemoryCommunityStore()
    metadata_store = InMemoryMetadataStore()
    pipeline = build_indexed_pipeline(
        kb=kb,
        thread_index=thread_index,
        trust_graph=trust_graph,
        community_store=community_store,
        metadata_store=metadata_store,
    )
    storage = None
    if args.snapshot:
        storage = StorageManager(
            base_path=Path(args.snapshot),
            atom_store=kb.atom_store,
            vector_index=kb.vector_index,
            graph_index=kb.graph_index,
            category_index=kb.category_index,
            temporal_index=kb.temporal_index,
            trust_scores=kb.trust_scores,
            thread_index=thread_index,
            trust_graph=trust_graph,
            community_store=community_store,
            metadata_store=metadata_store,
        )
        if args.load:
            storage.load_all()
    service = ExperteaseService(
        kb=kb,
        query_engine=pipeline.query_engine,
        retrieval_engine=pipeline.retrieval_engine,
        analysis_engine=pipeline.analysis_engine,
        brain=pipeline.brain,
        community=pipeline.community,
    )

    if args.ingest:
        service.ingest(IngestRequest(documents=args.ingest, source="cli"))
        print("Ingested documents.")

    if args.query:
        answer = service.answer(QueryRequest(text=args.query, tenant_id=args.tenant))
        print(answer.response["answer"])
        if args.show_bundle:
            print(answer.response.get("metadata", {}))

    if args.feedback:
        service.feedback_request(
            FeedbackRequest(
                cache_key=args.feedback,
                satisfaction=args.satisfaction,
                corrections=args.correct or [],
                follow_up=False,
            )
        )
        print("Feedback recorded.")

    if args.validate:
        accepted = True
        if args.reject:
            accepted = False
        if args.accept:
            accepted = True
        service.validate(
            ValidationRequest(
                atom_id=args.validate,
                accepted=accepted,
                user_id=args.user,
            )
        )
        print("Validation recorded.")

    if args.create_thread:
        if not args.thread_title or not args.thread_atoms:
            print("Thread creation requires --thread-title and --thread-atoms")
        else:
            service.create_thread(
                ThreadRequest(
                    thread_id=args.create_thread,
                    atom_ids=args.thread_atoms,
                    title=args.thread_title,
                    tags=args.thread_tags or [],
                )
            )
            print("Thread created.")

    if args.update_thread:
        service.update_thread(
            ThreadUpdateRequest(
                thread_id=args.update_thread,
                title=args.thread_title,
                status=args.thread_status,
                tags=args.thread_tags,
            )
        )
        print("Thread updated.")

    if args.merge_threads:
        service.merge_threads(
            ThreadMergeRequest(
                target_thread_id=args.merge_threads[0],
                source_thread_id=args.merge_threads[1],
            )
        )
        print("Threads merged.")

    if args.resolve_thread:
        service.resolve_thread(ThreadResolveRequest(thread_id=args.resolve_thread))
        print("Thread resolved.")

    if args.contest_thread:
        service.update_thread(
            ThreadUpdateRequest(thread_id=args.contest_thread, status="contested")
        )
        print("Thread marked contested.")

    if args.reputation:
        print(service.reputation(args.reputation))

    if args.show_metadata:
        print(metadata_store._documents)
        print(metadata_store._atoms)
        print(metadata_store._authors)

    if args.show_metadata_tenant:
        if args.show_metadata_scope in {"documents", "all"}:
            tenant_docs = {
                key: value
                for key, value in metadata_store._documents.items()
                if value.get("tenant_id") == args.show_metadata_tenant
            }
            print(tenant_docs)
        if args.show_metadata_scope in {"atoms", "all"}:
            tenant_atoms = {
                key: value
                for key, value in metadata_store._atoms.items()
                if value.get("tenant_id") == args.show_metadata_tenant
            }
            print(tenant_atoms)
        if args.show_metadata_scope in {"authors", "all"}:
            print(metadata_store._authors)

    if args.enqueue_ingest:
        queue = JobQueue()
        queue.enqueue(
            Job(
                job_id="ingest-1",
                payload={"documents": args.enqueue_ingest, "source": "cli", "tenant_id": args.tenant},
            )
        )
        runner = JobRunner(handler=IngestionJobHandler(kb))
        runner.run(queue)
        print("Ingestion job completed.")

    if storage and args.save:
        storage.save_all()


if __name__ == "__main__":
    main()
