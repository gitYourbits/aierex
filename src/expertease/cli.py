from __future__ import annotations

import argparse
from pathlib import Path

from expertease.api import (
    ExperteaseService,
    FeedbackRequest,
    IngestRequest,
    QueryRequest,
    ValidationRequest,
)
from expertease.impl import (
    build_indexed_pipeline,
    IndexedKnowledgeBase,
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
    args = parser.parse_args()

    kb = IndexedKnowledgeBase()
    thread_index = InMemoryThreadIndex()
    trust_graph = InMemoryTrustGraph()
    pipeline = build_indexed_pipeline(
        kb=kb,
        thread_index=thread_index,
        trust_graph=trust_graph,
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
        answer = service.answer(QueryRequest(text=args.query))
        print(answer.response["answer"])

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

    if storage and args.save:
        storage.save_all()


if __name__ == "__main__":
    main()
