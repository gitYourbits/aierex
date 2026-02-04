from __future__ import annotations

from expertease.jobs import Job, JobQueue


class RedisJobQueue(JobQueue):
    """Placeholder adapter for Redis-backed job queue."""

    def __init__(self, url: str) -> None:
        self._url = url
        raise NotImplementedError("RedisJobQueue requires a real implementation.")

    def enqueue(self, job: Job) -> None:
        raise NotImplementedError

    def dequeue(self) -> Job | None:
        raise NotImplementedError

    def size(self) -> int:
        raise NotImplementedError
