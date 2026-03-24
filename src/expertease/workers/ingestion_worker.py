from __future__ import annotations

import argparse
import logging
import os
import time

from expertease.adapters import RedisJobQueue
from expertease.adapters.postgres_core_store import PostgresCoreStore
from expertease.core_rag_stack import create_indexed_core_rag_stack
from expertease.job_handlers import IngestionJobHandler
from expertease.jobs import JobRunner

_log = logging.getLogger("expertease.workers.ingestion")


def run_worker(*, poll_interval_s: float = 0.5) -> None:
    redis_url = os.getenv("EXPERTEASE_REDIS_URL")
    postgres_dsn = os.getenv("EXPERTEASE_POSTGRES_DSN")
    if not redis_url:
        raise RuntimeError("EXPERTEASE_REDIS_URL is required for ingestion worker")
    if not postgres_dsn:
        raise RuntimeError("EXPERTEASE_POSTGRES_DSN is required for ingestion worker")

    queue = RedisJobQueue(
        redis_url,
        queue_key=os.getenv("EXPERTEASE_REDIS_JOBS_KEY", "expertease:jobs:ingestion"),
        dlq_key=os.getenv("EXPERTEASE_REDIS_JOBS_DLQ_KEY", "expertease:jobs:ingestion:dlq"),
    )
    store = PostgresCoreStore(postgres_dsn)
    stack = create_indexed_core_rag_stack()
    handler = IngestionJobHandler(stack.kb, core_store=store)
    runner = JobRunner(handler=handler, dead_letter_handler=queue.enqueue_dead_letter)

    _log.info("Ingestion worker started")
    while True:
        if queue.size() <= 0:
            time.sleep(poll_interval_s)
            continue
        runner.run(queue)
        # Mark dead-lettered jobs as failed in DB.
        for failed in runner.drain_failed():
            store.update_ingestion_job_status(
                job_id=failed.job_id,
                status="failed",
                attempts=failed.attempts,
                last_error=failed.last_error,
            )
            doc_id = str(failed.payload.get("doc_id") or "").strip()
            if doc_id:
                store.update_document_status(doc_id=doc_id, status="failed")


def main() -> int:
    parser = argparse.ArgumentParser(description="Run expertease ingestion worker")
    parser.add_argument("--poll-interval-s", type=float, default=0.5)
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO)
    run_worker(poll_interval_s=max(0.1, float(args.poll_interval_s)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
