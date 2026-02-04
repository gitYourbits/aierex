from __future__ import annotations

from dataclasses import dataclass, field
import time
from typing import Callable, Deque, List, Optional
from collections import deque


@dataclass
class Job:
    job_id: str
    payload: dict
    attempts: int = 0
    last_error: Optional[str] = None


@dataclass
class JobQueue:
    _queue: Deque[Job] = field(default_factory=deque)

    def enqueue(self, job: Job) -> None:
        self._queue.append(job)

    def dequeue(self) -> Optional[Job]:
        if self._queue:
            return self._queue.popleft()
        return None

    def size(self) -> int:
        return len(self._queue)


@dataclass
class JobRunner:
    handler: Callable[[Job], None]
    max_attempts: int = 3
    retry_delay: float = 0.2
    _failed: List[Job] = field(default_factory=list)

    def run(self, queue: JobQueue) -> None:
        while queue.size() > 0:
            job = queue.dequeue()
            if not job:
                continue
            try:
                self.handler(job)
            except Exception as exc:  # pragma: no cover
                job.attempts += 1
                job.last_error = str(exc)
                if job.attempts < self.max_attempts:
                    time.sleep(self.retry_delay)
                    queue.enqueue(job)
                else:
                    self._failed.append(job)

    @property
    def failed(self) -> List[Job]:
        return list(self._failed)
