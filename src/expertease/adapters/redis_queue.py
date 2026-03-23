from __future__ import annotations

import json
from typing import Optional

import redis

from expertease.jobs import Job, JobQueue


class RedisJobQueue(JobQueue):
    """Redis-backed job queue with DLQ support."""

    def __init__(
        self,
        url: str,
        *,
        queue_key: str = "expertease:jobs:ingestion",
        dlq_key: str = "expertease:jobs:ingestion:dlq",
    ) -> None:
        self._url = url
        self._queue_key = queue_key
        self._dlq_key = dlq_key
        self._redis = redis.Redis.from_url(url, decode_responses=True)

    def enqueue(self, job: Job) -> None:
        payload = {
            "job_id": job.job_id,
            "payload": job.payload,
            "attempts": int(job.attempts),
            "last_error": job.last_error,
        }
        self._redis.rpush(self._queue_key, json.dumps(payload))

    def dequeue(self) -> Job | None:
        raw = self._redis.lpop(self._queue_key)
        if raw is None:
            return None
        obj = json.loads(raw)
        return Job(
            job_id=str(obj.get("job_id", "")),
            payload=dict(obj.get("payload") or {}),
            attempts=int(obj.get("attempts") or 0),
            last_error=obj.get("last_error"),
        )

    def size(self) -> int:
        return int(self._redis.llen(self._queue_key))

    def enqueue_dead_letter(self, job: Job) -> None:
        payload = {
            "job_id": job.job_id,
            "payload": job.payload,
            "attempts": int(job.attempts),
            "last_error": job.last_error,
        }
        self._redis.rpush(self._dlq_key, json.dumps(payload))

    def dead_letter_size(self) -> int:
        return int(self._redis.llen(self._dlq_key))

    def dequeue_dead_letter(self) -> Optional[Job]:
        raw = self._redis.lpop(self._dlq_key)
        if raw is None:
            return None
        obj = json.loads(raw)
        return Job(
            job_id=str(obj.get("job_id", "")),
            payload=dict(obj.get("payload") or {}),
            attempts=int(obj.get("attempts") or 0),
            last_error=obj.get("last_error"),
        )

    def ping(self) -> bool:
        try:
            return bool(self._redis.ping())
        except Exception:
            return False
